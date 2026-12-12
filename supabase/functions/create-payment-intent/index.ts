// POST /functions/v1/create-payment-intent   body: {order_id, table_token}
// Llamada por el móvil del comensal (sin login). Desplegar con --no-verify-jwt:
// la autorización es el token de la mesa, que se comprueba contra el pedido.
import { ApiError, corsHeaders, json } from "../_shared/http.ts";
import { handleCreatePaymentIntent } from "../_shared/payments.ts";
import { consoleLogger, serviceClient, stripeClient, StripePayments, SupabasePaymentsDb } from "../_shared/adapters.ts";

const db = new SupabasePaymentsDb(serviceClient());
const stripe = new StripePayments(stripeClient());
const currency = (Deno.env.get("STRIPE_CURRENCY") ?? "eur").toLowerCase();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405, corsHeaders);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: "INVALID_REQUEST" }, 400, corsHeaders);
  }

  try {
    const result = await handleCreatePaymentIntent(db, stripe, body, currency);
    return json(result, 200, corsHeaders);
  } catch (err) {
    if (err instanceof ApiError) return json({ error: err.code }, err.status, corsHeaders);
    consoleLogger.error("create-payment-intent falló", { error: String((err as Error)?.message ?? err) });
    return json({ error: "INTERNAL_ERROR" }, 500, corsHeaders);
  }
});
