// Lógica de pagos con tarjeta (Stripe) separada de Deno.serve, Supabase y Stripe
// para poder probarla con dobles en supabase/functions/tests/.
//
// Flujo:
//   1. El comensal crea el pedido con la RPC create_order(p_payment_method='card').
//   2. El móvil llama a create-payment-intent {order_id, table_token}
//      -> handleCreatePaymentIntent: crea (o reutiliza) el PaymentIntent y lo
//         registra con register_card_payment. Devuelve client_secret.
//   3. El móvil confirma el pago con Stripe.js (Google Pay / Apple Pay / tarjeta).
//   4. Stripe llama a stripe-webhook -> handleStripeEvent:
//         payment_intent.succeeded      -> confirm_card_payment (serie + impresión)
//         payment_intent.payment_failed -> fail_card_payment (el pedido sigue pending)
//         payment_intent.canceled       -> fail_card_payment
//      Si el pedido ya no se puede confirmar (anulado por caducidad, importe
//      distinto...), se reembolsa automáticamente.

import { ApiError, dbErrorCode } from "./http.ts";

// Marca para distinguir nuestros PaymentIntents si la cuenta de Stripe se usa para otras cosas.
export const PI_SOURCE = "don-simon-camarero";
// Stripe no permite cobrar menos de 0,50 € en EUR.
export const STRIPE_MIN_EUR_CENTS = 50;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------------
// Puertos (interfaces) — implementaciones reales en supabase.ts / stripe.ts
// ---------------------------------------------------------------------------
export interface OrderForPayment {
  order_id: string;
  status: "pending" | "confirmed" | "ready" | "served" | "cancelled";
  payment_method: "cash" | "card";
  total_cents: number;
}

export interface StripePaymentRow {
  provider_ref: string;
  status: "pending" | "succeeded" | "failed" | "refunded";
}

export interface PaymentsDb {
  /** get_order_status(order_id, table_token); null si el id y el token no casan. */
  getOrder(orderId: string, tableToken: string): Promise<OrderForPayment | null>;
  /** Pagos de Stripe de un pedido, el más reciente primero. */
  listStripePayments(orderId: string): Promise<StripePaymentRow[]>;
  /** RPC register_card_payment. Devuelve el importe a cobrar. */
  registerCardPayment(orderId: string, paymentIntentId: string): Promise<number>;
  /** RPC confirm_card_payment. */
  confirmCardPayment(paymentIntentId: string, amountCents: number, raw: Record<string, unknown>): Promise<void>;
  /** RPC fail_card_payment. */
  failCardPayment(paymentIntentId: string, raw: Record<string, unknown>): Promise<void>;
  /** Marca el pago como reembolsado (payments.status = 'refunded'). */
  markRefunded(paymentIntentId: string, raw: Record<string, unknown>): Promise<void>;
}

export interface PaymentIntentLike {
  id: string;
  object?: string;
  amount: number;
  amount_received?: number;
  currency: string;
  status: string;
  client_secret?: string | null;
  metadata?: Record<string, string>;
  latest_charge?: unknown;
  livemode?: boolean;
  last_payment_error?: { code?: string; decline_code?: string; message?: string } | null;
}

export interface PaymentsStripe {
  createPaymentIntent(params: {
    amount: number;
    currency: string;
    orderId: string;
    idempotencyKey: string;
  }): Promise<PaymentIntentLike>;
  retrievePaymentIntent(id: string): Promise<PaymentIntentLike>;
  cancelPaymentIntent(id: string): Promise<void>;
  refundPaymentIntent(id: string, reason: string): Promise<void>;
}

export interface Logger {
  info(msg: string, extra?: Record<string, unknown>): void;
  error(msg: string, extra?: Record<string, unknown>): void;
}

// ---------------------------------------------------------------------------
// 1. create-payment-intent
// ---------------------------------------------------------------------------
export interface CreatePaymentIntentResult {
  client_secret: string;
  amount_cents: number;
  currency: string;
  payment_intent_id: string;
}

// Estados de un PaymentIntent que todavía se pueden pagar desde el móvil.
const REUSABLE_PI_STATUSES = new Set([
  "requires_payment_method",
  "requires_confirmation",
  "requires_action",
  "processing",
]);

export async function handleCreatePaymentIntent(
  db: PaymentsDb,
  stripe: PaymentsStripe,
  body: unknown,
  currency = "eur",
): Promise<CreatePaymentIntentResult> {
  const { order_id, table_token } = (body ?? {}) as Record<string, unknown>;
  if (typeof order_id !== "string" || !UUID_RE.test(order_id) ||
      typeof table_token !== "string" || table_token.length < 8 || table_token.length > 200) {
    throw new ApiError(400, "INVALID_REQUEST");
  }

  const order = await db.getOrder(order_id, table_token);
  if (!order) throw new ApiError(404, "ORDER_NOT_FOUND");
  if (order.payment_method !== "card") throw new ApiError(409, "ORDER_NOT_PAYABLE");
  if (order.status === "cancelled") throw new ApiError(409, "ORDER_CANCELLED");
  if (order.status !== "pending") throw new ApiError(409, "ORDER_ALREADY_PAID");
  if (order.total_cents < STRIPE_MIN_EUR_CENTS) throw new ApiError(409, "AMOUNT_TOO_SMALL");

  // ¿Ya hay un PaymentIntent para este pedido? (el comensal recargó la página)
  const previous = await db.listStripePayments(order_id);
  for (const p of previous) {
    if (p.status === "succeeded") throw new ApiError(409, "ORDER_ALREADY_PAID");
    if (p.status === "refunded") continue;
    const pi = await stripe.retrievePaymentIntent(p.provider_ref);
    if (pi.status === "succeeded") {
      // Pagado, pero el webhook aún no ha llegado: el móvil debe sondear el estado.
      throw new ApiError(409, "ORDER_ALREADY_PAID");
    }
    if (REUSABLE_PI_STATUSES.has(pi.status) && pi.amount === order.total_cents && pi.client_secret) {
      return {
        client_secret: pi.client_secret,
        amount_cents: pi.amount,
        currency: pi.currency,
        payment_intent_id: pi.id,
      };
    }
  }

  // Nuevo PaymentIntent. La clave de idempotencia evita duplicados si llegan
  // dos peticiones a la vez (doble toque en "Pagar").
  const pi = await stripe.createPaymentIntent({
    amount: order.total_cents,
    currency,
    orderId: order_id,
    idempotencyKey: `pi-${order_id}-${previous.length}`,
  });

  try {
    const amount = await db.registerCardPayment(order_id, pi.id);
    if (amount !== pi.amount) throw new Error("AMOUNT_MISMATCH");
  } catch (err) {
    // El pedido cambió entre medias (p. ej. caducó): no dejamos un PI cobrable.
    await stripe.cancelPaymentIntent(pi.id).catch(() => {});
    const code = dbErrorCode(err);
    if (code === "ORDER_NOT_PAYABLE") throw new ApiError(409, "ORDER_NOT_PAYABLE");
    throw err;
  }

  if (!pi.client_secret) throw new Error("Stripe no devolvió client_secret");
  return {
    client_secret: pi.client_secret,
    amount_cents: pi.amount,
    currency: pi.currency,
    payment_intent_id: pi.id,
  };
}

// ---------------------------------------------------------------------------
// 2. stripe-webhook
// ---------------------------------------------------------------------------
export interface StripeEventLike {
  id: string;
  type: string;
  livemode?: boolean;
  data: { object: PaymentIntentLike };
}

export type WebhookOutcome =
  | "confirmed"
  | "failed"
  | "refunded"
  | "ignored";

/** Lo que guardamos del PaymentIntent en payments.raw (sin datos personales). */
export function auditPayload(event: StripeEventLike): Record<string, unknown> {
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
    last_payment_error: pi.last_payment_error
      ? {
        code: pi.last_payment_error.code ?? null,
        decline_code: pi.last_payment_error.decline_code ?? null,
        message: pi.last_payment_error.message ?? null,
      }
      : null,
  };
}

// Errores de confirm_card_payment que significan "este cobro no se puede
// aceptar": hay que devolver el dinero en lugar de reintentar.
const REFUND_CODES = new Set(["ORDER_CANCELLED", "AMOUNT_MISMATCH", "ORDER_NOT_PAYABLE"]);

/**
 * Procesa un evento ya verificado. Lanza error sólo para fallos transitorios
 * (BD caída...), para que la Edge Function responda 500 y Stripe reintente.
 */
export async function handleStripeEvent(
  db: PaymentsDb,
  stripe: PaymentsStripe,
  event: StripeEventLike,
  log: Logger,
): Promise<WebhookOutcome> {
  if (!event.type.startsWith("payment_intent.")) return "ignored";
  const pi = event.data.object;
  if (pi.metadata?.source !== PI_SOURCE || !pi.metadata?.order_id) return "ignored";
  const raw = auditPayload(event);

  switch (event.type) {
    case "payment_intent.succeeded": {
      const amount = pi.amount_received ?? pi.amount;
      try {
        await confirmWithRecovery(db, pi, amount, raw);
        log.info("pago confirmado", { order_id: pi.metadata.order_id, pi: pi.id });
        return "confirmed";
      } catch (err) {
        const code = dbErrorCode(err);
        if (!REFUND_CODES.has(code)) throw err;
        // Webhook repetido de un pago que ya se aceptó (y luego el dueño anuló
        // el pedido): no reembolsar por nuestra cuenta, eso lo decide el dueño.
        const rows = await db.listStripePayments(pi.metadata.order_id);
        if (rows.some((r) => r.provider_ref === pi.id && r.status === "succeeded")) {
          log.info("webhook repetido de un pago ya aceptado", { code, pi: pi.id });
          return "ignored";
        }
        log.error("pago no aceptable, se reembolsa", { code, order_id: pi.metadata.order_id, pi: pi.id });
        await stripe.refundPaymentIntent(pi.id, code);
        await db.markRefunded(pi.id, { ...raw, refund_reason: code });
        return "refunded";
      }
    }
    case "payment_intent.payment_failed":
    case "payment_intent.canceled":
      await db.failCardPayment(pi.id, raw);
      return "failed";
    default:
      return "ignored";
  }
}

/**
 * confirm_card_payment; si la fila de payments no existe (la Edge Function
 * create-payment-intent cayó justo después de crear el PI en Stripe), la crea
 * a partir de metadata.order_id y vuelve a intentarlo.
 */
async function confirmWithRecovery(
  db: PaymentsDb,
  pi: PaymentIntentLike,
  amount: number,
  raw: Record<string, unknown>,
) {
  try {
    await db.confirmCardPayment(pi.id, amount, raw);
  } catch (err) {
    if (dbErrorCode(err) !== "PAYMENT_NOT_FOUND") throw err;
    await db.registerCardPayment(pi.metadata!.order_id, pi.id);
    await db.confirmCardPayment(pi.id, amount, raw);
  }
}
