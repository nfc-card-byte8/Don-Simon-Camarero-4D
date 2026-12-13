import { createStaffUser, json, serverEnv, serviceClient } from "@/lib/server-auth";

/**
 * Alta de personal SIN correo: nombre + rol + clave (dueño/admin) o PIN (camarero).
 * Crea un usuario de Auth sintético (nadie ve su email) y su perfil en staff_profiles.
 * Necesita la clave service_role (sólo en el servidor, nunca en el navegador).
 * Reglas: admin da de alta cualquier rol; dueño sólo camareros.
 */
export async function POST(req: Request) {
  if (!serverEnv().ok) return json({ error: "Falta SUPABASE_SERVICE_ROLE_KEY en el servidor" }, 500);

  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "No autenticado" }, 401);

  const admin = serviceClient();
  const { data: who, error: whoErr } = await admin.auth.getUser(token);
  if (whoErr || !who.user) return json({ error: "Sesión no válida" }, 401);

  const { data: me } = await admin.from("staff_profiles").select("role,active").eq("user_id", who.user.id).maybeSingle();
  if (!me?.active || (me.role !== "admin" && me.role !== "owner")) return json({ error: "Sin permiso" }, 403);

  const body = (await req.json().catch(() => null)) as { full_name?: string; role?: string; secret?: string } | null;
  const fullName = body?.full_name?.trim();
  const role = body?.role as "admin" | "owner" | "cashier";
  const secret = typeof body?.secret === "string" ? body.secret : "";
  if (!fullName || fullName.length > 60 || !secret || !["admin", "owner", "cashier"].includes(role ?? "")) {
    return json({ error: "Datos no válidos" }, 400);
  }
  if (me.role === "owner" && role !== "cashier") return json({ error: "El administrador sólo puede dar de alta camareros" }, 403);

  const r = await createStaffUser(admin, { full_name: fullName, role, secret });
  if (!r.user_id) return json({ error: r.error }, r.status ?? 500);
  return json({ user_id: r.user_id }, 201);
}
