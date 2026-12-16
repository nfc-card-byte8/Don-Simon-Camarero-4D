// Prueba de punta a punta contra una pila Supabase REAL (supabase start) + la app
// Next.js en marcha. La lanza scripts/test-e2e.sh. Usa las claves nuevas
// (sb_publishable_ / sb_secret_) y un proyecto sin permisos automáticos, como producción.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(new URL("../../web/package.json", import.meta.url));
const { createClient } = require("@supabase/supabase-js");

const URL_ = process.env.SUPABASE_URL;
const PUB = process.env.SUPABASE_PUBLISHABLE_KEY;
const SECRET = process.env.SUPABASE_SECRET_KEY;
const APP = process.env.APP_URL ?? "http://localhost:3000";
const ADMIN_KEY = process.env.ADMIN_INITIAL_KEY;
const TABLE = process.env.TABLE_TOKEN; // token de la mesa 3
assert.ok(URL_ && PUB?.startsWith("sb_publishable_") && SECRET?.startsWith("sb_secret_") && ADMIN_KEY && TABLE, "faltan variables");

const NO = { auth: { persistSession: false, autoRefreshToken: false } };
const anon = createClient(URL_, PUB, NO);
const service = createClient(URL_, SECRET, NO);
const ok = (r, what) => { assert.equal(r.error, null, `${what}: ${r.error?.message}`); return r.data; };

async function api(path, body, token) {
  const res = await fetch(APP + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
async function login(kind, secret, user_id) {
  const r = await api("/api/acceso", { kind, secret, user_id });
  assert.equal(r.status, 200, `login ${kind}: ${JSON.stringify(r.body)}`);
  const c = createClient(URL_, PUB, NO);
  ok(await c.auth.setSession(r.body), "setSession");
  return { client: c, token: r.body.access_token };
}

const S = {}; // estado compartido entre pasos (se ejecutan en orden)
let products;

test("comensal: carta, mesa y permisos de anon", async () => {
  ok(await anon.from("restaurant_settings").select("*").single(), "settings");
  const cats = ok(await anon.from("categories").select("*").eq("active", true), "categorías");
  products = ok(await anon.from("products").select("*, product_allergens(allergen_code)").eq("active", true).eq("available", true), "productos");
  ok(await anon.from("allergens").select("*"), "alérgenos");
  assert.ok(cats.length > 0 && products.length > 0, "carta vacía");
  const t = ok(await anon.rpc("get_table", { p_token: TABLE }), "get_table");
  assert.equal(t[0].number, 3);
  assert.equal(ok(await anon.rpc("get_table", { p_token: "nope" }), "get_table malo").length, 0);
  // anon no ve nada privado
  for (const tbl of ["orders", "order_items", "payments", "print_jobs", "staff_profiles", "staff_secrets", "login_attempts", "tables", "report_daily"]) {
    const r = await anon.from(tbl).select("*").limit(1);
    assert.ok(r.error || r.data.length === 0, `anon puede leer ${tbl}`);
  }
  for (const fn of ["confirm_cash_payment", "cancel_order", "claim_print_jobs", "create_counter_order", "verify_staff_secret", "admin_exists"]) {
    const r = await anon.rpc(fn, {});
    assert.ok(r.error, `anon puede ejecutar ${fn}`);
  }
});

const item = (i, q = 1) => ({ product_id: products[i].id, quantity: q, notes: null });

test("comensal: pedido en efectivo SIN nombre y segundo pedido de la misma mesa", async () => {
  const a = ok(await anon.rpc("create_order", { p_table_token: TABLE, p_payment_method: "cash", p_items: [item(0, 2)], p_customer_note: null, p_customer_name: null }), "pedido 1");
  const b = ok(await anon.rpc("create_order", { p_table_token: TABLE, p_payment_method: "cash", p_items: [item(1)], p_customer_note: "sin hielo", p_customer_name: "  " }), "pedido 2");
  S.cash1 = a[0].order_id; S.cash2 = b[0].order_id;
  assert.equal(a[0].total_cents, products[0].price_cents * 2);
  const st = ok(await anon.rpc("get_order_status", { p_order_id: S.cash1, p_table_token: TABLE }), "estado");
  assert.equal(st[0].status, "pending");
  // con otro token no se ve
  assert.equal(ok(await anon.rpc("get_order_status", { p_order_id: S.cash1, p_table_token: "x" }), "estado ajeno").length, 0);
});

test("comensal: pedido con tarjeta SIN nombre (el nombre es opcional)", async () => {
  const r = ok(await anon.rpc("create_order", { p_table_token: TABLE, p_payment_method: "card", p_items: [item(2)], p_customer_note: null, p_customer_name: null }), "pedido tarjeta");
  S.card = r[0].order_id;
});

test("comensal: datos malos se rechazan", async () => {
  for (const items of [[], [{ product_id: products[0].id, quantity: 0 }], [{ product_id: "00000000-0000-0000-0000-000000000000", quantity: 1 }]]) {
    const r = await anon.rpc("create_order", { p_table_token: TABLE, p_payment_method: "cash", p_items: items, p_customer_note: null, p_customer_name: null });
    assert.ok(r.error, `aceptó items ${JSON.stringify(items)}`);
  }
  const r = await anon.rpc("create_order", { p_table_token: "malo", p_payment_method: "cash", p_items: [item(0)], p_customer_note: null, p_customer_name: null });
  assert.match(r.error?.message ?? "", /INVALID_TABLE/);
});

test("personal: primer admin con ADMIN_INITIAL_KEY, clave mala y bloqueo", async () => {
  const bad = await api("/api/acceso", { kind: "admin", secret: "incorrecta" });
  assert.equal(bad.status, 401);
  S.admin = await login("admin", ADMIN_KEY);
  // 2º acceso: ya existe, entra con la misma clave guardada
  await login("admin", ADMIN_KEY);
});

test("personal: alta de dueño y camareros (/api/staff) y acceso con PIN", async () => {
  const { token, client } = S.admin;
  let r = await api("/api/staff", { full_name: "Dueño Prueba", role: "owner", secret: "dueno-777" }, token);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  r = await api("/api/staff", { full_name: "Lucía", role: "cashier", secret: "4321" }, token);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  S.cashierId = r.body.user_id;
  r = await api("/api/staff", { full_name: "Otro", role: "cashier", secret: "4321" }, token);
  assert.notEqual(r.status, 201, "PIN duplicado aceptado");
  r = await api("/api/staff", { full_name: "X", role: "cashier", secret: "12" }, token);
  assert.notEqual(r.status, 201, "PIN corto aceptado");
  r = await api("/api/staff", { full_name: "X", role: "cashier", secret: "5555" });
  assert.equal(r.status, 401);

  S.owner = await login("owner", "dueno-777");
  r = await api("/api/staff", { full_name: "Pepe", role: "cashier", secret: "8765" }, S.owner.token);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  r = await api("/api/staff", { full_name: "Jefe2", role: "owner", secret: "otro-dueno" }, S.owner.token);
  assert.equal(r.status, 403);

  const list = ok(await anon.rpc("list_login_staff"), "lista de camareros (pantalla de acceso)");
  assert.ok(list.some((s) => s.full_name === "Lucía"));
  const staff = ok(await client.from("staff_profiles").select("*"), "staff (admin)");
  assert.ok(staff.length >= 4);
  ok(await client.rpc("staff_with_secret"), "staff_with_secret");

  S.cashier = await login("cashier", "4321", S.cashierId);
  // bloqueo tras fallos seguidos
  let last;
  for (let i = 0; i < 6; i++) last = await api("/api/acceso", { kind: "cashier", user_id: S.cashierId, secret: "0000" });
  assert.equal(last.status, 429, `sin bloqueo: ${JSON.stringify(last.body)}`);
  const locked = await api("/api/acceso", { kind: "cashier", user_id: S.cashierId, secret: "4321" });
  assert.equal(locked.status, 429, "PIN bueno durante el bloqueo debería esperar");
  ok(await service.from("login_attempts").delete().neq("key", ""), "limpiar bloqueo");
});

test("realtime: la caja se entera de un pedido nuevo del móvil", async () => {
  const c = S.cashier.client;
  const t10 = ok(await S.cashier.client.from("tables").select("token").eq("number", 10).single(), "mesa 10");
  const created = new Set();
  let stop = false;
  // En una pila recién arrancada la suscripción tarda en activarse tras SUBSCRIBED:
  // se reintenta un pedido nuevo cada 4 s (mesa 10, máx. 5) hasta que llegue el evento.
  const got = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("no llegó el evento realtime en 30 s")), 30000);
    const ch = c.channel("t-orders").on("postgres_changes", { event: "INSERT", schema: "public", table: "orders" }, (p) => {
      if (!created.has(p.new.id)) return;
      clearTimeout(timer); stop = true; c.removeChannel(ch); resolve(p.new);
    }).subscribe(async (status) => {
      if (status !== "SUBSCRIBED") return;
      for (let i = 0; i < 5 && !stop; i++) {
        await new Promise((r) => setTimeout(r, i === 0 ? 1000 : 4000));
        if (stop) break;
        const r = await anon.rpc("create_order", { p_table_token: t10.token, p_payment_method: "cash", p_items: [item(0)], p_customer_note: null, p_customer_name: "Realtime" });
        if (r.error) return reject(r.error);
        created.add(r.data[0].order_id);
      }
    });
  });
  const row = await got;
  S.rt = row.id;
  assert.ok(created.has(row.id));
});

test("caja (camarero): ve pedidos, cobra efectivo sin nombre, cambia estado, reimprime", async () => {
  const c = S.cashier.client;
  const orders = ok(await c.from("orders").select("*, tables(number,label), order_items(id,product_name,unit_price_cents,quantity,notes,created_at)").in("id", [S.cash1, S.cash2]), "listar pedidos");
  assert.equal(orders.length, 2);
  ok(await c.rpc("confirm_cash_payment", { p_order_id: S.cash1, p_customer_name: null }), "cobrar efectivo sin nombre");
  ok(await c.rpc("confirm_cash_payment", { p_order_id: S.cash2, p_customer_name: "Juan" }), "cobrar efectivo con nombre");
  const o = ok(await c.from("orders").select("status,serial,daily_number,customer_name").eq("id", S.cash1).single(), "pedido cobrado");
  assert.equal(o.status, "confirmed");
  assert.match(o.serial, /^\d{2}\/\d{2}\/\d{4}\/\d+$/, "serie dd/mm/yyyy/n");
  const jobs = ok(await c.rpc("claim_print_jobs", { p_limit: 10 }), "reclamar impresión");
  assert.ok(jobs.length >= 2, "cobrar debe crear comanda para imprimir");
  for (const j of jobs) ok(await c.rpc("complete_print_job", { p_job_id: j.id ?? j.job_id, p_ok: true, p_error: null }), "completar impresión");
  ok(await c.rpc("set_order_status", { p_order_id: S.cash1, p_status: "ready" }).then((r) => (r.error?.message.includes("INVALID_TRANSITION") ? c.rpc("set_order_status", { p_order_id: S.cash1, p_status: "in_kitchen" }) : r)), "estado");
  ok(await c.rpc("request_reprint", { p_order_id: S.cash1 }), "reimprimir");
  ok(await c.rpc("set_product_available", { p_product_id: products[5].id, p_available: false }), "agotar producto");
  ok(await c.rpc("set_product_available", { p_product_id: products[5].id, p_available: true }), "reponer producto");
  // un camarero NO anula pedidos ya cobrados
  const r = await c.rpc("cancel_order", { p_order_id: S.cash2, p_reason: "prueba" });
  assert.ok(r.error, "camarero anuló un pedido cobrado");
  ok(await c.rpc("cancel_order", { p_order_id: S.rt, p_reason: "cliente se fue" }), "anular pendiente");
  // el camarero no gestiona personal ni ajustes
  const up = await c.from("restaurant_settings").update({ name: "hack" }).eq("id", true).select();
  assert.ok(up.error || up.data.length === 0, "camarero cambió ajustes");
  const sp = await c.from("staff_profiles").update({ role: "admin" }).eq("user_id", S.cashierId).select();
  assert.ok(sp.error || sp.data.length === 0, "camarero se hizo admin");
});

test("caja: nuevo pedido en barra, para llevar y mesa (efectivo y datáfono)", async () => {
  const c = S.cashier.client;
  const tables = ok(await c.from("tables").select("id,number").eq("number", 5), "mesas");
  for (const [ch, m, extra] of [["bar", "cash", { p_tendered_cents: 5000 }], ["takeaway", "terminal", {}], ["table", "cash", { p_table_id: tables[0].id, p_tendered_cents: 2000 }]]) {
    const r = ok(await c.rpc("create_counter_order", {
      p_channel: ch, p_payment_method: m, p_items: [item(0)], p_customer_note: null,
      p_tendered_cents: null, p_table_id: null, p_customer_name: null, ...extra,
    }), `nuevo pedido ${ch}/${m}`);
    const id = (Array.isArray(r) ? r[0] : r).id;
    const o = ok(await c.from("orders").select("status,serial,channel").eq("id", id).single(), "leer");
    assert.equal(o.status, "confirmed"); assert.ok(o.serial);
  }
});

test("pago con tarjeta: webhook confirma (service_role), comanda y serie", async () => {
  ok(await service.rpc("register_card_payment", { p_order_id: S.card, p_provider_ref: "pi_test_e2e" }), "registrar pago");
  const o0 = ok(await service.from("orders").select("total_cents").eq("id", S.card).single(), "leer");
  ok(await service.rpc("confirm_card_payment", { p_provider_ref: "pi_test_e2e", p_amount_cents: o0.total_cents, p_raw: {} }), "confirmar pago");
  const o = ok(await S.cashier.client.from("orders").select("status,serial").eq("id", S.card).single(), "leer");
  assert.equal(o.status, "confirmed"); assert.ok(o.serial);
  const st = ok(await anon.rpc("get_order_status", { p_order_id: S.card, p_table_token: TABLE }), "estado comensal");
  assert.equal(st[0].status, "confirmed");
});

test("dueño: anula cobrado, carta, mesas, ajustes, informes", async () => {
  const c = S.owner.client;
  ok(await c.rpc("cancel_order", { p_order_id: S.cash2, p_reason: "error" }), "dueño anula cobrado");
  ok(await c.from("restaurant_settings").update({ ordering_enabled: true }).eq("id", true), "ajustes");
  const cat = ok(await c.from("categories").insert({ name_es: "Prueba E2E", sort_order: 99 }).select().single(), "crear categoría");
  const p = ok(await c.from("products").insert({ category_id: cat.id, name_es: "Café", price_cents: 150 }).select().single(), "crear producto");
  ok(await c.from("product_allergens").insert({ product_id: p.id, allergen_code: ok(await c.from("allergens").select("code").limit(1), "al")[0].code }), "alérgeno");
  ok(await c.from("products").update({ price_cents: 160 }).eq("id", p.id), "editar producto");
  const t = ok(await c.from("tables").insert({ number: 99 }).select().single(), "crear mesa");
  assert.ok(t.token && t.token.length >= 16, "la mesa nueva necesita token para el QR");
  ok(await c.from("tables").update({ token: "abcdef0123456789abcdef01" }).eq("id", t.id), "rotar QR");
  ok(await c.from("tables").delete().eq("id", t.id), "borrar mesa");
  ok(await c.from("product_allergens").delete().eq("product_id", p.id), "quitar alérgenos");
  ok(await c.from("products").delete().eq("id", p.id), "borrar producto");
  ok(await c.from("categories").delete().eq("id", cat.id), "borrar categoría");
  const today = new Date().toISOString().slice(0, 10);
  const ro = ok(await c.from("report_orders").select("*").gte("service_date", "2000-01-01"), "informe por pedido");
  assert.ok(ro.length >= 5, "faltan pedidos en el informe");
  const rd = ok(await c.from("report_daily").select("*"), "informe diario");
  assert.ok(rd.length >= 1);
  ok(await c.from("report_monthly").select("*"), "informe mensual");
  ok(await c.from("report_yearly").select("*"), "informe anual");
  ok(await c.from("report_product_sales_daily").select("*").lte("service_date", today), "ventas por producto");
  ok(await c.from("print_jobs").select("*").limit(5), "historial de impresión");
  // el camarero no edita la carta ni las mesas (sólo marca agotado con su RPC)
  const r = await S.cashier.client.from("products").update({ price_cents: 1 }).eq("id", products[0].id).select();
  assert.ok(r.error || r.data.length === 0, "camarero cambió un precio");
  const t2 = await S.cashier.client.from("tables").insert({ number: 98 }).select();
  assert.ok(t2.error, "camarero creó una mesa");
});

test("carta: fotos en Supabase Storage (bucket público menu)", async () => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  const path = `products/e2e-${Date.now()}.png`;
  const up = await S.owner.client.storage.from("menu").upload(path, png, { contentType: "image/png", upsert: false });
  assert.equal(up.error, null, `el dueño no puede subir fotos: ${up.error?.message}`);
  const url = S.owner.client.storage.from("menu").getPublicUrl(path).data.publicUrl;
  const res = await fetch(url);
  assert.equal(res.status, 200, "la foto no se ve sin login");
  const bad = await S.cashier.client.storage.from("menu").upload(`products/x-${Date.now()}.png`, png, { contentType: "image/png" });
  assert.ok(bad.error, "un camarero pudo subir fotos");
  const anonUp = await anon.storage.from("menu").upload(`products/y-${Date.now()}.png`, png, { contentType: "image/png" });
  assert.ok(anonUp.error, "un comensal pudo subir fotos");
});
