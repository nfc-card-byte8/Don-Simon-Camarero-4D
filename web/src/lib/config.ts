// Configuración pública (variables NEXT_PUBLIC_* se incrustan en el bundle).
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
export const STRIPE_PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "";
/** Endpoint de la Edge Function que crea el PaymentIntent (por defecto la de Supabase). */
export const PAYMENTS_URL =
  process.env.NEXT_PUBLIC_PAYMENTS_URL ?? (SUPABASE_URL ? `${SUPABASE_URL.replace(/\/+$/, "")}/functions/v1/create-payment-intent` : "");
/** Dominio público para los QR/NFC. Si falta se usa el origen actual del navegador. */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

/**
 * Modo demo: sin Supabase configurado la app funciona con datos de ejemplo
 * guardados en el navegador (localStorage), para enseñarla y probarla sin backend.
 * Se puede forzar con NEXT_PUBLIC_DEMO=1.
 */
export const IS_DEMO = process.env.NEXT_PUBLIC_DEMO === "1" || !SUPABASE_URL || !SUPABASE_ANON_KEY;

/** Pago con tarjeta disponible (Stripe configurado, o simulado en demo). */
export const CARD_ENABLED = IS_DEMO || (!!STRIPE_PUBLISHABLE_KEY && !!PAYMENTS_URL);

export function siteOrigin(): string {
  if (SITE_URL) return SITE_URL.replace(/\/$/, "");
  if (typeof window !== "undefined") return window.location.origin;
  return "";
}

export function tableUrl(token: string): string {
  return `${siteOrigin()}/m/${token}`;
}
