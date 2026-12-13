import { timingSafeEqual } from "node:crypto";
import { createStaffUser, json, openSession, serverEnv, serviceClient } from "@/lib/server-auth";

/**
 * Acceso del personal sin correo.
 * POST { kind: "admin" | "owner", secret }            → clave de administrador / dueño
 * POST { kind: "cashier", user_id, secret }           → camarero elegido de la lista + su PIN
 * Responde { access_token, refresh_token } para supabase.auth.setSession().
 *
 * La comprobación y el bloqueo por intentos fallidos los hace la base de datos
 * (verify_staff_secret). Primer arranque: si aún no hay ningún administrador y
 * la variable ADMIN_INITIAL_KEY está puesta, entrar como admin con esa clave
 * crea la cuenta de administrador (luego se cambia desde el panel).
 */
const KINDS = ["admin", "owner", "cashier"] as const;
type Kind = (typeof KINDS)[number];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function waitText(seconds: number): string {
  if (seconds < 60) return `${seconds} segundos`;
  const m = Math.ceil(seconds / 60);
  return m === 1 ? "1 minuto" : `${m} minutos`;
}

export async function POST(req: Request) {
  if (!serverEnv().ok) return json({ error: "Falta configurar Supabase en el servidor (SUPABASE_SERVICE_ROLE_KEY)" }, 500);

  const body = (await req.json().catch(() => null)) as { kind?: string; user_id?: string; secret?: string } | null;
  const kind = body?.kind as Kind;
  const secret = typeof body?.secret === "string" ? body.secret : "";
  const userId = typeof body?.user_id === "string" ? body.user_id : null;
  if (!KINDS.includes(kind) || !secret || secret.length > 72 || (kind === "cashier" && !(userId && UUID.test(userId)))) {
    return json({ error: "Datos no válidos" }, 400);
  }

  const admin = serviceClient();
  const { data, error } = await admin.rpc("verify_staff_secret", {
    p_kind: kind,
    p_user_id: kind === "cashier" ? userId : null,
    p_secret: secret,
  });
  if (error) return json({ error: error.message }, 500);
  const row = (Array.isArray(data) ? data[0] : data) as { user_id: string | null; locked_seconds: number } | undefined;
  let uid = row?.user_id ?? null;
  const locked = row?.locked_seconds ?? 0;

  // Primer arranque: crear el administrador con ADMIN_INITIAL_KEY
  const initial = process.env.ADMIN_INITIAL_KEY ?? "";
  if (!uid && locked === 0 && kind === "admin" && initial.length >= 6 && sameSecret(secret, initial)) {
    const { data: exists } = await admin.rpc("admin_exists");
    if (exists === false) {
      const r = await createStaffUser(admin, { full_name: "Soporte técnico", role: "admin", secret });
      if (!r.user_id) return json({ error: r.error }, r.status ?? 500);
      uid = r.user_id;
    }
  }

  if (!uid) {
    const what = kind === "cashier" ? "PIN incorrecto" : "Clave incorrecta";
    if (locked > 0) {
      return json({ error: `${what}. Demasiados intentos: espera ${waitText(locked)}.`, retry_after: locked }, 429);
    }
    return json({ error: what }, 401);
  }

  try {
    return json(await openSession(admin, uid));
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
}
