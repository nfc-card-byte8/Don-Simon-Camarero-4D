// Implementaciones reales de los puertos de payments.ts: Supabase (service role) y Stripe.

import Stripe from "npm:stripe@23.3.0";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.120.0";
import {
  type OrderForPayment,
  PI_SOURCE,
  type PaymentIntentLike,
  type PaymentsDb,
  type PaymentsStripe,
  type StripePaymentRow,
} from "./payments.ts";

export function requireEnv(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Falta la variable de entorno ${name}`);
  return v;
}

/**
 * Cliente con privilegios de servicio. Supabase inyecta SUPABASE_SECRET_KEYS
 * (claves nuevas sb_secret_...) y, en proyectos antiguos, SUPABASE_SERVICE_ROLE_KEY.
 */
export function serviceClient(): SupabaseClient {
  let key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const secretKeys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (secretKeys) {
    try {
      key = JSON.parse(secretKeys).default ?? key;
    } catch { /* formato inesperado: usamos SUPABASE_SERVICE_ROLE_KEY */ }
  }
  if (!key) throw new Error("Falta SUPABASE_SECRET_KEYS / SUPABASE_SERVICE_ROLE_KEY");
  return createClient(requireEnv("SUPABASE_URL"), key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function stripeClient(): Stripe {
  return new Stripe(requireEnv("STRIPE_SECRET_KEY"), {
    httpClient: Stripe.createFetchHttpClient(),
    maxNetworkRetries: 2,
  });
}

export class SupabasePaymentsDb implements PaymentsDb {
  constructor(private sb: SupabaseClient) {}

  async getOrder(orderId: string, tableToken: string): Promise<OrderForPayment | null> {
    const { data, error } = await this.sb.rpc("get_order_status", {
      p_order_id: orderId,
      p_table_token: tableToken,
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    return row ?? null;
  }

  async listStripePayments(orderId: string): Promise<StripePaymentRow[]> {
    const { data, error } = await this.sb
      .from("payments")
      .select("provider_ref, status")
      .eq("order_id", orderId)
      .eq("provider", "stripe")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []) as StripePaymentRow[];
  }

  async registerCardPayment(orderId: string, paymentIntentId: string): Promise<number> {
    const { data, error } = await this.sb.rpc("register_card_payment", {
      p_order_id: orderId,
      p_provider_ref: paymentIntentId,
    });
    if (error) throw error;
    return data as number;
  }

  async confirmCardPayment(paymentIntentId: string, amountCents: number, raw: Record<string, unknown>) {
    const { error } = await this.sb.rpc("confirm_card_payment", {
      p_provider_ref: paymentIntentId,
      p_amount_cents: amountCents,
      p_raw: raw,
    });
    if (error) throw error;
  }

  async failCardPayment(paymentIntentId: string, raw: Record<string, unknown>) {
    const { error } = await this.sb.rpc("fail_card_payment", {
      p_provider_ref: paymentIntentId,
      p_raw: raw,
    });
    if (error) throw error;
  }

  async markRefunded(paymentIntentId: string, raw: Record<string, unknown>) {
    const { error } = await this.sb
      .from("payments")
      .update({ status: "refunded", raw })
      .eq("provider_ref", paymentIntentId)
      .neq("status", "succeeded");
    if (error) throw error;
  }
}

export class StripePayments implements PaymentsStripe {
  constructor(private stripe: Stripe) {}

  async createPaymentIntent(p: { amount: number; currency: string; orderId: string; idempotencyKey: string }) {
    const pi = await this.stripe.paymentIntents.create(
      {
        amount: p.amount,
        currency: p.currency,
        // Sólo "card": incluye Google Pay y Apple Pay (son carteras de tarjeta)
        // y evita que se activen otros métodos (Klarna, Bizum...) con otras comisiones.
        allowed_payment_method_types: ["card"],
        description: `Pedido ${p.orderId.slice(0, 8)}`,
        metadata: { source: PI_SOURCE, order_id: p.orderId },
      },
      { idempotencyKey: p.idempotencyKey },
    );
    return pi as unknown as PaymentIntentLike;
  }

  async retrievePaymentIntent(id: string) {
    return (await this.stripe.paymentIntents.retrieve(id)) as unknown as PaymentIntentLike;
  }

  async cancelPaymentIntent(id: string) {
    await this.stripe.paymentIntents.cancel(id);
  }

  async refundPaymentIntent(id: string, reason: string) {
    await this.stripe.refunds.create(
      { payment_intent: id, metadata: { source: PI_SOURCE, reason } },
      { idempotencyKey: `refund-${id}` },
    );
  }
}

export const consoleLogger = {
  info: (msg: string, extra?: Record<string, unknown>) => console.log(JSON.stringify({ level: "info", msg, ...extra })),
  error: (msg: string, extra?: Record<string, unknown>) =>
    console.error(JSON.stringify({ level: "error", msg, ...extra })),
};
