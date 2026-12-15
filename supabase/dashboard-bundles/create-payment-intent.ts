// @ts-nocheck
// GENERADO por scripts/bundle-functions.sh a partir de supabase/functions/create-payment-intent/ — no editar a mano.
// Pegar entero en el editor de Supabase como función "create-payment-intent" (Verify JWT desactivado).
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
var ApiError = class extends Error {
  status;
  code;
  constructor(status, code) {
    super(code), this.status = status, this.code = code;
  }
};
function dbErrorCode(err) {
  const msg = err?.message ?? String(err);
  return msg.split(":")[0].trim();
}

// supabase/functions/_shared/payments.ts
var PI_SOURCE = "don-simon-camarero";
var STRIPE_MIN_EUR_CENTS = 50;
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var REUSABLE_PI_STATUSES = /* @__PURE__ */ new Set([
  "requires_payment_method",
  "requires_confirmation",
  "requires_action",
  "processing"
]);
async function handleCreatePaymentIntent(db2, stripe2, body, currency2 = "eur") {
  const { order_id, table_token } = body ?? {};
  if (typeof order_id !== "string" || !UUID_RE.test(order_id) || typeof table_token !== "string" || table_token.length < 8 || table_token.length > 200) {
    throw new ApiError(400, "INVALID_REQUEST");
  }
  const order = await db2.getOrder(order_id, table_token);
  if (!order) throw new ApiError(404, "ORDER_NOT_FOUND");
  if (order.payment_method !== "card") throw new ApiError(409, "ORDER_NOT_PAYABLE");
  if (order.status === "cancelled") throw new ApiError(409, "ORDER_CANCELLED");
  if (order.status !== "pending") throw new ApiError(409, "ORDER_ALREADY_PAID");
  if (order.total_cents < STRIPE_MIN_EUR_CENTS) throw new ApiError(409, "AMOUNT_TOO_SMALL");
  const previous = await db2.listStripePayments(order_id);
  for (const p of previous) {
    if (p.status === "succeeded") throw new ApiError(409, "ORDER_ALREADY_PAID");
    if (p.status === "refunded") continue;
    const pi2 = await stripe2.retrievePaymentIntent(p.provider_ref);
    if (pi2.status === "succeeded") {
      throw new ApiError(409, "ORDER_ALREADY_PAID");
    }
    if (REUSABLE_PI_STATUSES.has(pi2.status) && pi2.amount === order.total_cents && pi2.client_secret) {
      return {
        client_secret: pi2.client_secret,
        amount_cents: pi2.amount,
        currency: pi2.currency,
        payment_intent_id: pi2.id
      };
    }
  }
  const pi = await stripe2.createPaymentIntent({
    amount: order.total_cents,
    currency: currency2,
    orderId: order_id,
    idempotencyKey: `pi-${order_id}-${previous.length}`
  });
  try {
    const amount = await db2.registerCardPayment(order_id, pi.id);
    if (amount !== pi.amount) throw new Error("AMOUNT_MISMATCH");
  } catch (err) {
    await stripe2.cancelPaymentIntent(pi.id).catch(() => {
    });
    const code = dbErrorCode(err);
    if (code === "ORDER_NOT_PAYABLE") throw new ApiError(409, "ORDER_NOT_PAYABLE");
    throw err;
  }
  if (!pi.client_secret) throw new Error("Stripe no devolvi\xF3 client_secret");
  return {
    client_secret: pi.client_secret,
    amount_cents: pi.amount,
    currency: pi.currency,
    payment_intent_id: pi.id
  };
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

// supabase/functions/create-payment-intent/index.ts
var db = new SupabasePaymentsDb(serviceClient());
var stripe = new StripePayments(stripeClient());
var currency = (Deno.env.get("STRIPE_CURRENCY") ?? "eur").toLowerCase();
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", {
    headers: corsHeaders
  });
  if (req.method !== "POST") return json({
    error: "METHOD_NOT_ALLOWED"
  }, 405, corsHeaders);
  let body;
  try {
    body = await req.json();
  } catch {
    return json({
      error: "INVALID_REQUEST"
    }, 400, corsHeaders);
  }
  try {
    const result = await handleCreatePaymentIntent(db, stripe, body, currency);
    return json(result, 200, corsHeaders);
  } catch (err) {
    if (err instanceof ApiError) return json({
      error: err.code
    }, err.status, corsHeaders);
    consoleLogger.error("create-payment-intent fall\xF3", {
      error: String(err?.message ?? err)
    });
    return json({
      error: "INTERNAL_ERROR"
    }, 500, corsHeaders);
  }
});
