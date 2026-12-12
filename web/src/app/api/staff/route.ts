import { createClient } from "@supabase/supabase-js";

/**
 * Alta de personal: crea el usuario en Supabase Auth y su perfil en staff_profiles.
 * Necesita la clave service_role (sólo en el servidor, nunca en el navegador).
 * Reglas: admin da de alta cualquier rol; owner sólo cajeros.
 */
export async function POST(req: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return Response.json({ error: "Falta SUPABASE_SERVICE_ROLE_KEY en el servidor" }, { status: 500 });

  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return Response.json({ error: "No autenticado" }, { status: 401 });

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: who, error: whoErr } = await admin.auth.getUser(token);
  if (whoErr || !who.user) return Response.json({ error: "Sesión no válida" }, { status: 401 });

  const { data: me } = await admin.from("staff_profiles").select("role,active").eq("user_id", who.user.id).maybeSingle();
  if (!me?.active || (me.role !== "admin" && me.role !== "owner")) return Response.json({ error: "Sin permiso" }, { status: 403 });

  const body = (await req.json().catch(() => null)) as { email?: string; password?: string; full_name?: string; role?: string } | null;
  const email = body?.email?.trim().toLowerCase();
  const fullName = body?.full_name?.trim();
  const role = body?.role;
  if (!email || !fullName || !body?.password || body.password.length < 8 || !["admin", "owner", "cashier"].includes(role ?? "")) {
    return Response.json({ error: "Datos no válidos (la contraseña necesita 8 caracteres o más)" }, { status: 400 });
  }
  if (me.role === "owner" && role !== "cashier") return Response.json({ error: "El dueño sólo puede dar de alta cajeros" }, { status: 403 });

  const { data: created, error: createErr } = await admin.auth.admin.createUser({ email, password: body.password, email_confirm: true });
  if (createErr || !created.user) {
    const msg = createErr?.message?.includes("already") ? "Ya existe un usuario con ese email" : createErr?.message ?? "No se pudo crear";
    return Response.json({ error: msg }, { status: 400 });
  }
  const { error: profErr } = await admin.from("staff_profiles").insert({ user_id: created.user.id, full_name: fullName, role });
  if (profErr) {
    await admin.auth.admin.deleteUser(created.user.id);
    return Response.json({ error: profErr.message }, { status: 500 });
  }
  return Response.json({ user_id: created.user.id }, { status: 201 });
}
