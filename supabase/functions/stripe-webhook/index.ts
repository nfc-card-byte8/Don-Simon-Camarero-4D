// POST /functions/v1/stripe-webhook   (lo llama Stripe, no el navegador)
// Desplegar con --no-verify-jwt: la autenticidad se comprueba con la firma
// Stripe-Signature y STRIPE_WEBHOOK_SECRET.
// Eventos que hay que activar en Stripe: payment_intent.succeeded,
// payment_intent.payment_failed, payment_intent.canceled.
import Stripe from "npm:stripe@23.3.0";
import { json } from "../_shared/http.ts";
import { handleStripeEvent, type StripeEventLike } from "../_shared/payments.ts";
import {
  consoleLogger,
  requireEnv,
  serviceClient,
  stripeClient,
  StripePayments,
  SupabasePaymentsDb,
} from "../_shared/adapters.ts";

const stripeSdk = stripeClient();
const db = new SupabasePaymentsDb(serviceClient());
const stripe = new StripePayments(stripeSdk);
const webhookSecret = requireEnv("STRIPE_WEBHOOK_SECRET");
const cryptoProvider = Stripe.createSubtleCryptoProvider();

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);

  const signature = req.headers.get("Stripe-Signature");
  if (!signature) return json({ error: "MISSING_SIGNATURE" }, 400);

  // La firma se calcula sobre el cuerpo en bruto: no parsear antes.
  const payload = await req.text();
  let event: StripeEventLike;
  try {
    event = (await stripeSdk.webhooks.constructEventAsync(
      payload,
      signature,
      webhookSecret,
      undefined,
      cryptoProvider,
    )) as unknown as StripeEventLike;
  } catch {
    return json({ error: "INVALID_SIGNATURE" }, 400);
  }

  try {
    const outcome = await handleStripeEvent(db, stripe, event, consoleLogger);
    return json({ received: true, outcome });
  } catch (err) {
    // 500 => Stripe reintenta (hasta 3 días). Las funciones SQL son idempotentes.
    consoleLogger.error("stripe-webhook falló", { event: event.id, error: String((err as Error)?.message ?? err) });
    return json({ error: "INTERNAL_ERROR" }, 500);
  }
});
