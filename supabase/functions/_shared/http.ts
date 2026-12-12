// Utilidades HTTP comunes a las Edge Functions.

export const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": Deno.env.get("ALLOWED_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...extraHeaders },
  });
}

/** Error de negocio con código estable que el frontend puede traducir. */
export class ApiError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

/**
 * Las funciones SQL lanzan `raise exception 'CODIGO'` o `'CODIGO:detalle'`.
 * supabase-js las devuelve en error.message. Esto extrae el código.
 */
export function dbErrorCode(err: unknown): string {
  const msg = (err as { message?: string })?.message ?? String(err);
  return msg.split(":")[0].trim();
}
