import type { Api, Session } from "./api-types";
import { PAYMENTS_URL, SUPABASE_ANON_KEY } from "./config";
import { supabase } from "./supabase";
import type {
  Category, ClaimedJob, DinerOrder, Order, OrderItem, Product, ProductSalesRow, Settings, StaffRole, TableRow,
} from "./types";

type Row = Record<string, unknown>;

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

const ORDER_SELECT =
  "*, tables(number,label), order_items(id,product_name,unit_price_cents,quantity,notes,created_at)";

function mapOrder(r: Row): Order {
  const t = (r.tables ?? {}) as Row;
  const items = ((r.order_items ?? []) as Row[])
    .slice()
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
    .map((i) => ({
      id: i.id as string,
      product_name: i.product_name as string,
      unit_price_cents: i.unit_price_cents as number,
      quantity: i.quantity as number,
      notes: (i.notes as string) ?? null,
    }));
  return {
    ...(r as unknown as Order),
    vat_rate: Number(r.vat_rate),
    channel: (r.channel as Order["channel"]) ?? "table",
    table_number: (t.number as number) ?? null,
    table_label: (t.label as string) ?? null,
    items,
  };
}

function mapProduct(r: Row): Product {
  const pa = (r.product_allergens ?? []) as Row[];
  const { product_allergens: _omit, ...rest } = r;
  void _omit;
  return { ...(rest as unknown as Product), allergens: pa.map((a) => a.allergen_code as string) };
}

function mapSettings(r: Row): Settings {
  return { ...(r as unknown as Settings), vat_rate: Number(r.vat_rate) };
}

async function currentSession(): Promise<Session | null> {
  const sb = supabase();
  const { data } = await sb.auth.getSession();
  const user = data.session?.user;
  if (!user) return null;
  const prof = await sb.from("staff_profiles").select("full_name,role,active").eq("user_id", user.id).maybeSingle();
  const p = prof.data as { full_name: string; role: StaffRole; active: boolean } | null;
  return {
    userId: user.id,
    email: null, // el email de Auth es interno (acceso sin correo): no se muestra
    role: p && p.active ? p.role : null,
    name: p?.full_name ?? null,
  };
}

export const supabaseApi: Api = {
  // ---------------- Comensal ----------------
  async getMenu() {
    const sb = supabase();
    const [settings, categories, products, allergens] = await Promise.all([
      sb.from("restaurant_settings").select("*").single(),
      sb.from("categories").select("*").eq("active", true).order("sort_order"),
      sb.from("products").select("*, product_allergens(allergen_code)").eq("active", true).order("sort_order"),
      sb.from("allergens").select("*").order("sort_order"),
    ]);
    return {
      settings: mapSettings(check(settings) as Row),
      categories: check(categories) as Category[],
      products: (check(products) as Row[]).map(mapProduct),
      allergens: check(allergens) as never,
    };
  },

  async getTable(token) {
    const rows = check(await supabase().rpc("get_table", { p_token: token })) as Row[] | null;
    return rows && rows.length ? (rows[0] as never) : null;
  },

  async createOrder(token, method, items, note, customerName) {
    const rows = check(
      await supabase().rpc("create_order", {
        p_table_token: token,
        p_payment_method: method,
        p_items: items.map((i) => ({ product_id: i.product_id, quantity: i.quantity, notes: i.notes || null })),
        p_customer_note: note || null,
        p_customer_name: customerName.trim() || null,
      }),
    ) as Row[];
    return { order_id: rows[0].order_id as string, total_cents: rows[0].total_cents as number };
  },

  async getOrderStatus(orderId, token) {
    const rows = check(await supabase().rpc("get_order_status", { p_order_id: orderId, p_table_token: token })) as Row[] | null;
    if (!rows || !rows.length) return null;
    return { ...(rows[0] as unknown as DinerOrder), items: (rows[0].items ?? []) as OrderItem[] };
  },

  async createCardIntent(orderId, token) {
    const res = await fetch(PAYMENTS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_ANON_KEY,
        // Las claves nuevas de Supabase (sb_publishable_…) no son JWT: si van como
        // Bearer, la pasarela de Edge Functions rechaza la llamada sin cabeceras CORS
        // y el navegador sólo ve «TypeError: Failed to fetch». Sólo la clave anon
        // antigua (un JWT) se manda también en Authorization.
        ...(SUPABASE_ANON_KEY.startsWith("sb_") ? {} : { Authorization: `Bearer ${SUPABASE_ANON_KEY}` }),
      },
      body: JSON.stringify({ order_id: orderId, table_token: token }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error ?? `HTTP_${res.status}`);
    return { client_secret: body.client_secret, amount_cents: body.amount_cents };
  },

  // ---------------- Sesión ----------------
  getSession: currentSession,
  async listLoginStaff() {
    return check(await supabase().rpc("list_login_staff")) as never;
  },
  async staffLogin(kind, secret, userId) {
    const res = await fetch("/api/acceso", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, secret, user_id: userId }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error ?? `HTTP_${res.status}`);
    const { error } = await supabase().auth.setSession({ access_token: body.access_token, refresh_token: body.refresh_token });
    if (error) throw new Error(error.message);
    const s = await currentSession();
    if (!s) throw new Error("No se pudo iniciar sesión");
    return s;
  },
  async signOut() {
    await supabase().auth.signOut();
  },
  onAuthChange(cb) {
    const { data } = supabase().auth.onAuthStateChange(() => cb());
    return () => data.subscription.unsubscribe();
  },

  // ---------------- Caja ----------------
  async listOrders({ since, statuses }) {
    let q = supabase().from("orders").select(ORDER_SELECT).order("created_at", { ascending: true }).limit(500);
    if (since) q = q.gte("created_at", since);
    if (statuses?.length) q = q.in("status", statuses);
    return (check(await q) as Row[]).map(mapOrder);
  },
  async getOrder(id) {
    const r = check(await supabase().from("orders").select(ORDER_SELECT).eq("id", id).maybeSingle()) as Row | null;
    return r ? mapOrder(r) : null;
  },
  subscribeOrders(onChange) {
    const sb = supabase();
    const ch = sb
      .channel("caja-orders")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, (p) => {
        const row = (p.new && Object.keys(p.new).length ? p.new : p.old) as Row;
        onChange({
          type: p.eventType as "INSERT" | "UPDATE" | "DELETE",
          id: row.id as string,
          status: row.status as never,
          payment_method: row.payment_method as never,
        });
      })
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  },
  async confirmCash(orderId, customerName) {
    check(await supabase().rpc("confirm_cash_payment", { p_order_id: orderId, p_customer_name: customerName?.trim() || null }));
  },
  async createCounterOrder(sale) {
    const row = check(
      await supabase().rpc("create_counter_order", {
        p_channel: sale.channel,
        p_payment_method: sale.method,
        p_items: sale.items.map((i) => ({ product_id: i.product_id, quantity: i.quantity, notes: i.notes?.trim() || null })),
        p_customer_note: sale.note.trim() || null,
        p_tendered_cents: sale.method === "cash" ? (sale.tendered_cents ?? null) : null,
        p_table_id: sale.channel === "table" ? (sale.table_id ?? null) : null,
        p_customer_name: sale.customer_name?.trim() || null,
      }),
    ) as Row;
    const order = await supabaseApi.getOrder(row.id as string);
    if (!order) throw new Error("ORDER_NOT_FOUND");
    return order;
  },
  async setOrderStatus(orderId, status) {
    check(await supabase().rpc("set_order_status", { p_order_id: orderId, p_status: status }));
  },
  async cancelOrder(orderId, reason) {
    check(await supabase().rpc("cancel_order", { p_order_id: orderId, p_reason: reason || null }));
  },
  async requestReprint(orderId) {
    check(await supabase().rpc("request_reprint", { p_order_id: orderId }));
  },
  async setProductAvailable(productId, available) {
    check(await supabase().rpc("set_product_available", { p_product_id: productId, p_available: available }));
  },

  // ---------------- Dueño ----------------
  async getSettings() {
    return mapSettings(check(await supabase().from("restaurant_settings").select("*").single()) as Row);
  },
  async updateSettings(patch) {
    check(await supabase().from("restaurant_settings").update(patch).eq("id", true));
  },
  async getAllergens() {
    return check(await supabase().from("allergens").select("*").order("sort_order")) as never;
  },
  async listCategories() {
    return check(await supabase().from("categories").select("*").order("sort_order")) as Category[];
  },
  async saveCategory(c) {
    const sb = supabase();
    const { id, ...fields } = c;
    const res = id
      ? await sb.from("categories").update(fields).eq("id", id).select().single()
      : await sb.from("categories").insert(fields).select().single();
    return check(res) as Category;
  },
  async deleteCategory(id) {
    const res = await supabase().from("categories").delete().eq("id", id);
    if (res.error) {
      if (res.error.message.includes("foreign key")) throw new Error("La categoría tiene productos. Muévelos o desactívala.");
      throw new Error(res.error.message);
    }
  },
  async listProducts() {
    const rows = check(
      await supabase().from("products").select("*, product_allergens(allergen_code)").order("sort_order"),
    ) as Row[];
    return rows.map(mapProduct);
  },
  async saveProduct(p) {
    const sb = supabase();
    const { id, allergens, ...fields } = p;
    const res = id
      ? await sb.from("products").update(fields).eq("id", id).select().single()
      : await sb.from("products").insert(fields).select().single();
    const saved = check(res) as Row;
    const pid = saved.id as string;
    check(await sb.from("product_allergens").delete().eq("product_id", pid));
    if (allergens.length) {
      check(await sb.from("product_allergens").insert(allergens.map((a) => ({ product_id: pid, allergen_code: a }))));
    }
    return { ...(saved as unknown as Product), allergens };
  },
  async deleteProduct(id) {
    check(await supabase().from("products").delete().eq("id", id));
  },
  async uploadImage(file) {
    const sb = supabase();
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
    const path = `products/${crypto.randomUUID()}.${ext}`;
    const { error } = await sb.storage.from("menu").upload(path, file, { cacheControl: "31536000", upsert: false });
    if (error) throw new Error(`No se pudo subir la imagen (¿existe el bucket público "menu"?): ${error.message}`);
    return sb.storage.from("menu").getPublicUrl(path).data.publicUrl;
  },
  async listTables() {
    return check(await supabase().from("tables").select("*").order("number")) as TableRow[];
  },
  async saveTable(t) {
    const sb = supabase();
    const { id, ...fields } = t;
    delete (fields as Partial<TableRow>).token;
    const res = id
      ? await sb.from("tables").update(fields).eq("id", id).select().single()
      : await sb.from("tables").insert(fields).select().single();
    if (res.error?.message.includes("duplicate")) throw new Error(`Ya existe la mesa ${t.number}`);
    return check(res) as TableRow;
  },
  async rotateTableToken(id) {
    const a = new Uint8Array(12);
    crypto.getRandomValues(a);
    const token = Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
    check(await supabase().from("tables").update({ token }).eq("id", id));
  },
  async deleteTable(id) {
    const res = await supabase().from("tables").delete().eq("id", id);
    if (res.error) {
      if (res.error.message.includes("foreign key")) throw new Error("La mesa tiene pedidos. Desactívala en lugar de borrarla.");
      throw new Error(res.error.message);
    }
  },
  async listStaff() {
    const sb = supabase();
    const [list, withSecret] = await Promise.all([
      sb.from("staff_profiles").select("*").order("created_at"),
      sb.rpc("staff_with_secret"),
    ]);
    const ids = new Set(((check(withSecret) ?? []) as unknown[]).map((x) => (typeof x === "string" ? x : Object.values(x as Row)[0]) as string));
    return (check(list) as Row[]).map((r) => ({ ...r, has_secret: ids.has(r.user_id as string) })) as never;
  },
  async createStaff(s) {
    const { data } = await supabase().auth.getSession();
    const res = await fetch("/api/staff", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
      body: JSON.stringify(s),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error ?? `HTTP_${res.status}`);
  },
  async updateStaff(userId, patch) {
    check(await supabase().from("staff_profiles").update(patch).eq("user_id", userId));
  },
  async setStaffSecret(userId, secret) {
    check(await supabase().rpc("set_staff_secret", { p_user_id: userId, p_secret: secret }));
  },

  // ---------------- Informes ----------------
  async reportOrders(from, to) {
    return check(
      await supabase().from("report_orders").select("*").gte("service_date", from).lte("service_date", to)
        .order("service_date").order("daily_number"),
    ) as never;
  },
  async reportDaily(from, to) {
    return check(
      await supabase().from("report_daily").select("*").gte("service_date", from).lte("service_date", to).order("service_date"),
    ) as never;
  },
  async reportMonthly(fromMonth, toMonth) {
    return check(
      await supabase().from("report_monthly").select("*").gte("month", fromMonth).lte("month", toMonth).order("month"),
    ) as never;
  },
  async reportYearly() {
    return check(await supabase().from("report_yearly").select("*").order("year")) as never;
  },
  async reportProducts(from, to) {
    const rows = check(
      await supabase().from("report_product_sales_daily").select("*").gte("service_date", from).lte("service_date", to),
    ) as Row[];
    const acc = new Map<string, ProductSalesRow>();
    for (const r of rows) {
      const key = String(r.product_name);
      const cur = acc.get(key) ?? { product_id: (r.product_id as string) ?? null, product_name: key, quantity: 0, total_cents: 0 };
      cur.quantity += Number(r.quantity);
      cur.total_cents += Number(r.total_cents);
      acc.set(key, cur);
    }
    return [...acc.values()].sort((a, b) => b.total_cents - a.total_cents);
  },

  async pendingPrintCount() {
    const res = await supabase().from("print_jobs").select("id", { count: "exact", head: true }).in("status", ["pending", "failed"]).lt("attempts", 5);
    if (res.error) throw new Error(res.error.message);
    return res.count ?? 0;
  },
  async claimPrintJobs(limit) {
    return (check(await supabase().rpc("claim_print_jobs", { p_limit: limit })) ?? []) as ClaimedJob[];
  },
  async completePrintJob(jobId, ok, error) {
    check(await supabase().rpc("complete_print_job", { p_job_id: jobId, p_ok: ok, p_error: error ?? null }));
  },

  async listPrintJobs(limit) {
    return check(await supabase().from("print_jobs").select("*").order("created_at", { ascending: false }).limit(limit)) as never;
  },
};
