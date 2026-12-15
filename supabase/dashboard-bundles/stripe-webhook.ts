// @ts-nocheck
// GENERADO por scripts/bundle-functions.sh a partir de supabase/functions/stripe-webhook/ — no editar a mano.
// Pegar entero en el editor de Supabase como función "stripe-webhook" (Verify JWT desactivado).
// supabase/functions/stripe-webhook/index.ts
import Stripe2 from "npm:stripe@23.3.0";

// supabase/functions/_shared/http.ts
var corsHeaders = {
  "Access-Control-Allow-Origin": Deno.env.get("ALLOWED_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...extraHeaders
    }
  });
}
function dbErrorCode(err) {
  const msg = err?.message ?? String(err);
  return msg.split(":")[0].trim();
}

// supabase/functions/_shared/payments.ts
var PI_SOURCE = "don-simon-camarero";
function auditPayload(event) {
  const pi = event.data.object;
  return {
    event_id: event.id,
    event_type: event.type,
    livemode: event.livemode ?? pi.livemode ?? null,
    payment_intent: pi.id,
    status: pi.status,
    amount: pi.amount,
    amount_received: pi.amount_received ?? null,
    currency: pi.currency,
    latest_charge: typeof pi.latest_charge === "string" ? pi.latest_charge : null,
    last_payment_error: pi.last_payment_error ? {
      code: pi.last_payment_error.code ?? null,
      decline_code: pi.last_payment_error.decline_code ?? null,
      message: pi.last_payment_error.message ?? null
    } : null
  };
}
var REFUND_CODES = /* @__PURE__ */ new Set([
  "ORDER_CANCELLED",
  "AMOUNT_MISMATCH",
  "ORDER_NOT_PAYABLE"
]);
async function handleStripeEvent(db2, stripe2, event, log) {
  if (!event.type.startsWith("payment_intent.")) return "ignored";
  const pi = event.data.object;
  if (pi.metadata?.source !== PI_SOURCE || !pi.metadata?.order_id) return "ignored";
  const raw = auditPayload(event);
  switch (event.type) {
    case "payment_intent.succeeded": {
      const amount = pi.amount_received ?? pi.amount;
      try {
        await confirmWithRecovery(db2, pi, amount, raw);
        log.info("pago confirmado", {
          order_id: pi.metadata.order_id,
          pi: pi.id
        });
        return "confirmed";
      } catch (err) {
        const code = dbErrorCode(err);
        if (!REFUND_CODES.has(code)) throw err;
        const rows = await db2.listStripePayments(pi.metadata.order_id);
        if (rows.some((r) => r.provider_ref === pi.id && r.status === "succeeded")) {
          log.info("webhook repetido de un pago ya aceptado", {
            code,
            pi: pi.id
          });
          return "ignored";
        }
        log.error("pago no aceptable, se reembolsa", {
          code,
          order_id: pi.metadata.order_id,
          pi: pi.id
        });
        await stripe2.refundPaymentIntent(pi.id, code);
        await db2.markRefunded(pi.id, {
          ...raw,
          refund_reason: code
        });
        return "refunded";
      }
    }
    case "payment_intent.payment_failed":
    case "payment_intent.canceled":
      await db2.failCardPayment(pi.id, raw);
      return "failed";
    default:
      return "ignored";
  }
}
async function confirmWithRecovery(db2, pi, amount, raw) {
  try {
    await db2.confirmCardPayment(pi.id, amount, raw);
  } catch (err) {
    if (dbErrorCode(err) !== "PAYMENT_NOT_FOUND") throw err;
    await db2.registerCardPayment(pi.metadata.order_id, pi.id);
    await db2.confirmCardPayment(pi.id, amount, raw);
  }
}

// supabase/functions/_shared/adapters.ts
import Stripe from "npm:stripe@23.3.0";
import { createClient } from "npm:@supabase/supabase-js@2.120.0";
function requireEnv(name) {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Falta la variable de entorno ${name}`);
  return v;
}
function serviceClient() {
  let key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const secretKeys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (secretKeys) {
    try {
      key = JSON.parse(secretKeys).default ?? key;
    } catch {
    }
  }
  if (!key) throw new Error("Falta SUPABASE_SECRET_KEYS / SUPABASE_SERVICE_ROLE_KEY");
  return createClient(requireEnv("SUPABASE_URL"), key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  });
}
function stripeClient() {
  return new Stripe(requireEnv("STRIPE_SECRET_KEY"), {
    httpClient: Stripe.createFetchHttpClient(),
    maxNetworkRetries: 2
  });
}
var SupabasePaymentsDb = class {
  sb;
  constructor(sb) {
    this.sb = sb;
  }
  async getOrder(orderId, tableToken) {
    const { data, error } = await this.sb.rpc("get_order_status", {
      p_order_id: orderId,
      p_table_token: tableToken
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    return row ?? null;
  }
  async listStripePayments(orderId) {
    const { data, error } = await this.sb.from("payments").select("provider_ref, status").eq("order_id", orderId).eq("provider", "stripe").order("created_at", {
      ascending: false
    });
    if (error) throw error;
    return data ?? [];
  }
  async registerCardPayment(orderId, paymentIntentId) {
    const { data, error } = await this.sb.rpc("register_card_payment", {
      p_order_id: orderId,
      p_provider_ref: paymentIntentId
    });
    if (error) throw error;
    return data;
  }
  async confirmCardPayment(paymentIntentId, amountCents, raw) {
    const { error } = await this.sb.rpc("confirm_card_payment", {
      p_provider_ref: paymentIntentId,
      p_amount_cents: amountCents,
      p_raw: raw
    });
    if (error) throw error;
  }
  async failCardPayment(paymentIntentId, raw) {
    const { error } = await this.sb.rpc("fail_card_payment", {
      p_provider_ref: paymentIntentId,
      p_raw: raw
    });
    if (error) throw error;
  }
  async markRefunded(paymentIntentId, raw) {
    const { error } = await this.sb.from("payments").update({
      status: "refunded",
      raw
    }).eq("provider_ref", paymentIntentId).neq("status", "succeeded");
    if (error) throw error;
  }
};
var StripePayments = class {
  stripe;
  constructor(stripe2) {
    this.stripe = stripe2;
  }
  async createPaymentIntent(p) {
    const pi = await this.stripe.paymentIntents.create({
      amount: p.amount,
      currency: p.currency,
      // Sólo "card": incluye Google Pay y Apple Pay (son carteras de tarjeta)
      // y evita que se activen otros métodos (Klarna, Bizum...) con otras comisiones.
      allowed_payment_method_types: [
        "card"
      ],
      description: `Pedido ${p.orderId.slice(0, 8)}`,
      metadata: {
        source: PI_SOURCE,
        order_id: p.orderId
      }
    }, {
      idempotencyKey: p.idempotencyKey
    });
    return pi;
  }
  async retrievePaymentIntent(id) {
    return await this.stripe.paymentIntents.retrieve(id);
  }
  async cancelPaymentIntent(id) {
    await this.stripe.paymentIntents.cancel(id);
  }
  async refundPaymentIntent(id, reason) {
    await this.stripe.refunds.create({
      payment_intent: id,
      metadata: {
        source: PI_SOURCE,
        reason
      }
    }, {
      idempotencyKey: `refund-${id}`
    });
  }
};
var consoleLogger = {
  info: (msg, extra) => console.log(JSON.stringify({
    level: "info",
    msg,
    ...extra
  })),
  error: (msg, extra) => console.error(JSON.stringify({
    level: "error",
    msg,
    ...extra
  }))
};

// supabase/functions/stripe-webhook/index.ts
var stripeSdk = stripeClient();
var db = new SupabasePaymentsDb(serviceClient());
var stripe = new StripePayments(stripeSdk);
var webhookSecret = requireEnv("STRIPE_WEBHOOK_SECRET");
var cryptoProvider = Stripe2.createSubtleCryptoProvider();
Deno.serve(async (req) => {
  if (req.method !== "POST") return json({
    error: "METHOD_NOT_ALLOWED"
  }, 405);
  const signature = req.headers.get("Stripe-Signature");
  if (!signature) return json({
    error: "MISSING_SIGNATURE"
  }, 400);
  const payload = await req.text();
  let event;
  try {
    event = await stripeSdk.webhooks.constructEventAsync(payload, signature, webhookSecret, void 0, cryptoProvider);
  } catch {
    return json({
      error: "INVALID_SIGNATURE"
    }, 400);
  }
  try {
    const outcome = await handleStripeEvent(db, stripe, event, consoleLogger);
    return json({
      received: true,
      outcome
    });
  } catch (err) {
    consoleLogger.error("stripe-webhook fall\xF3", {
      event: event.id,
      error: String(err?.message ?? err)
    });
    return json({
      error: "INTERNAL_ERROR"
    }, 500);
  }
});
