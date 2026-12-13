// Sólo servidor (rutas /api): usa la clave service_role.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Utilidades de servidor para el acceso SIN correo (claves y PIN).
 * Los usuarios de Supabase Auth del personal son sintéticos: email interno
 * que nadie ve ni escribe y contraseña aleatoria que nadie conoce.
 */
export const STAFF_EMAIL_DOMAIN = process.env.STAFF_EMAIL_DOMAIN ?? "personal.don-simon.local";

export function serverEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  return { url, anonKey, serviceKey, ok: !!(url && anonKey && serviceKey) };
}

const NO_SESSION = { auth: { persistSession: false, autoRefreshToken: false } } as const;

export function serviceClient(): SupabaseClient {
  const { url, serviceKey } = serverEnv();
  return createClient(url, serviceKey, NO_SESSION);
}

export function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function randomPassword(): string {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return Buffer.from(b).toString("base64url");
}

/** Crea el usuario de Auth sintético + su perfil + su clave. Si algo falla, deshace. */
export async function createStaffUser(
  admin: SupabaseClient,
  s: { full_name: string; role: "admin" | "owner" | "cashier"; secret: string },
): Promise<{ user_id?: string; error?: string; status?: number }> {
  const email = `${crypto.randomUUID()}@${STAFF_EMAIL_DOMAIN}`;
  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password: randomPassword(),
    email_confirm: true,
    app_metadata: { staff: true },
  });
  if (error || !created.user) return { error: error?.message ?? "No se pudo crear", status: 500 };
  const id = created.user.id;
  const undo = async () => { await admin.auth.admin.deleteUser(id); };

  const prof = await admin.from("staff_profiles").insert({ user_id: id, full_name: s.full_name, role: s.role });
  if (prof.error) { await undo(); return { error: prof.error.message, status: 500 }; }
  const sec = await admin.rpc("set_staff_secret", { p_user_id: id, p_secret: s.secret });
  if (sec.error) { await undo(); return { error: sec.error.message, status: 400 }; }
  return { user_id: id };
}

/**
 * Abre una sesión de Supabase para un usuario ya verificado por clave/PIN, sin
 * enviar ningún correo: se genera un enlace mágico en el servidor y se canjea
 * aquí mismo. Devuelve los tokens para que el navegador haga setSession().
 */
export async function openSession(admin: SupabaseClient, userId: string) {
  const { url, anonKey } = serverEnv();
  const { data: u, error: uErr } = await admin.auth.admin.getUserById(userId);
  if (uErr || !u.user?.email) throw new Error(uErr?.message ?? "Usuario sin cuenta de acceso");
  const { data: link, error: lErr } = await admin.auth.admin.generateLink({ type: "magiclink", email: u.user.email });
  if (lErr || !link.properties?.hashed_token) throw new Error(lErr?.message ?? "No se pudo abrir la sesión");
  const pub = createClient(url, anonKey, NO_SESSION);
  const { data, error } = await pub.auth.verifyOtp({ type: "email", token_hash: link.properties.hashed_token });
  if (error || !data.session) throw new Error(error?.message ?? "No se pudo abrir la sesión");
  return { access_token: data.session.access_token, refresh_token: data.session.refresh_token };
}
