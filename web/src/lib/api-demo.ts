/**
 * Implementación DEMO de la capa de datos: todo vive en localStorage del navegador
 * y los "eventos en tiempo real" viajan entre pestañas con BroadcastChannel.
 * Reproduce las reglas de las RPC de Supabase (docs/database.md) para que la
 * demo se comporte como el sistema real. No usar en producción.
 */
import type { Api, Session } from "./api-types";
import type {
  Allergen, Category, ClaimedJob, Order, OrderStatus, PaymentMethod, PrintJob, Product, ProductSalesRow, ReportDailyRow,
  ReportMonthlyRow, ReportOrderRow, ReportTotals, ReportYearlyRow, Settings, StaffMember, StaffRole, TableRow,
} from "./types";
import { CARTA_DON_SIMON } from "./carta-don-simon";
import { cleanName } from "./format";

interface Payment { order_id: string; method: PaymentMethod; amount_cents: number; status: "succeeded"; tendered_cents?: number | null }
interface DB {
  v: number;
  settings: Settings;
  categories: Category[];
  products: Product[];
  tables: TableRow[];
  orders: Order[];
  payments: Payment[];
  print_jobs: PrintJob[];
  counters: Record<string, number>;
  staff: (StaffMember & { email: string; secret?: string })[];
}

const KEY = "dsc-demo-db";
const SESSION_KEY = "dsc-demo-session";
const VERSION = 3; // subir al cambiar los datos de ejemplo (resetea la demo guardada)

const ALLERGENS: Allergen[] = [
  ["gluten", "Gluten", "Gluten"], ["crustaceans", "Crustáceos", "Crustaceans"], ["eggs", "Huevos", "Eggs"],
  ["fish", "Pescado", "Fish"], ["peanuts", "Cacahuetes", "Peanuts"], ["soy", "Soja", "Soy"],
  ["milk", "Lácteos", "Milk"], ["nuts", "Frutos de cáscara", "Tree nuts"], ["celery", "Apio", "Celery"],
  ["mustard", "Mostaza", "Mustard"], ["sesame", "Sésamo", "Sesame"], ["sulphites", "Dióxido de azufre y sulfitos", "Sulphites"],
  ["lupin", "Altramuces", "Lupin"], ["molluscs", "Moluscos", "Molluscs"],
].map(([code, name_es, name_en], i) => ({ code, name_es, name_en, sort_order: i + 1 }));

const DEMO_NAMES = ["Juan", "María", "Carlos", "Lucía", "Andrés", "Sofía", "Pedro", "Valentina", "Diego", "Camila", "Luis", "Ana"];

const uid = () => crypto.randomUUID();
const nowISO = () => new Date().toISOString();
const madridDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(d);
const serialOf = (date: string, n: number) => {
  const [y, m, d] = date.split("-");
  return `${d}/${m}/${y}/${n}`;
};

function seed(): DB {
  const cat = (name_es: string, name_en: string, sort_order: number): Category => ({
    id: uid(), name_es, name_en, description_es: null, description_en: null, sort_order, active: true,
  });
  // Carta real de Don Simón (lib/carta-don-simon.ts). Sin precio = oculto hasta que el dueño lo ponga.
  const categories: Category[] = [];
  const products: Product[] = [];
  let order = 0;
  CARTA_DON_SIMON.forEach((cc, ci) => {
    const c = cat(cc.name_es, cc.name_en ?? cc.name_es, ci + 1);
    c.description_es = cc.description_es;
    c.description_en = cc.description_en;
    categories.push(c);
    for (const p of cc.products) {
      products.push({
        id: uid(), category_id: c.id, name_es: p.name_es, name_en: p.name_en, description_es: p.description_es,
        description_en: p.description_en, price_cents: p.price_cents ?? 0, image_url: p.image_url, available: true,
        active: p.price_cents != null, sort_order: ++order, allergens: p.allergens,
      });
    }
  });
  const sellable = products.filter((p) => p.active);
  // 31 mesas: 1-24 en sala, 25-31 en terraza.
  const tables: TableRow[] = Array.from({ length: 31 }, (_, i) => i + 1).map((n) => ({
    id: uid(), number: n, label: n >= 25 ? `Terraza ${n - 24}` : null, token: `demo-mesa-${n}`, active: true,
  }));
  const staff = [
    { user_id: "demo-admin", full_name: "Soporte técnico", role: "admin" as StaffRole, active: true, created_at: nowISO(), email: "admin@demo" },
    { user_id: "demo-owner", full_name: "Don Simón", role: "owner" as StaffRole, active: true, created_at: nowISO(), email: "dueno@demo" },
    { user_id: "demo-cashier", full_name: "Lucía (caja)", role: "cashier" as StaffRole, active: true, created_at: nowISO(), email: "caja@demo" },
  ];
  const db: DB = {
    v: VERSION,
    settings: { name: "Don Simón", timezone: "Europe/Madrid", currency: "EUR", vat_rate: 10, day_cutoff_hour: 0, ordering_enabled: true, card_order_ttl_minutes: 30 },
    categories, products, tables, orders: [], payments: [], print_jobs: [], counters: {}, staff,
  };
  // Histórico de ejemplo (últimos ~60 días) para que los informes tengan datos.
  let rnd = 42;
  const rand = () => ((rnd = (rnd * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let day = 60; day >= 1; day--) {
    const base = new Date();
    base.setDate(base.getDate() - day);
    const nOrders = 15 + Math.floor(rand() * 25);
    for (let k = 0; k < nOrders; k++) {
      const created = new Date(base);
      created.setHours(12 + Math.floor(rand() * 10), Math.floor(rand() * 60), 0, 0);
      const items = Array.from({ length: 1 + Math.floor(rand() * 4) }, () => {
        const p = sellable[Math.floor(rand() * sellable.length)];
        return { id: uid(), product_name: p.name_es, unit_price_cents: p.price_cents, quantity: 1 + Math.floor(rand() * 3), notes: null };
      });
      const total = items.reduce((s, i) => s + i.unit_price_cents * i.quantity, 0);
      const date = madridDate(created);
      const n = (db.counters[date] = (db.counters[date] ?? 0) + 1);
      const t = tables[Math.floor(rand() * tables.length)];
      const method = rand() < 0.45 ? "cash" : "card";
      const cancelled = rand() < 0.03;
      const customer_name = DEMO_NAMES[Math.floor(rand() * DEMO_NAMES.length)];
      db.orders.push({
        id: uid(), channel: "table", table_id: t.id, table_number: t.number, table_label: t.label,
        status: cancelled ? "cancelled" : "served", payment_method: method,
        service_date: date, daily_number: n, serial: serialOf(date, n), total_cents: total, vat_rate: 10,
        customer_note: null, customer_name, created_at: created.toISOString(), confirmed_at: created.toISOString(),
        ready_at: created.toISOString(), served_at: created.toISOString(),
        cancelled_at: cancelled ? created.toISOString() : null, cancel_reason: cancelled ? "Error en el pedido" : null, items,
      });
    }
  }
  return db;
}

// ---------------------------------------------------------------------------
let cache: DB | null = null;
let cacheRaw: string | null = null;
/**
 * Lee SIEMPRE el estado actual de localStorage (otra pestaña, p. ej. la caja, puede
 * haberlo cambiado). Solo se reaprovecha el objeto ya parseado si el
 * texto guardado no ha cambiado. Así ninguna pestaña escribe encima con datos viejos.
 */
function load(): DB {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {}
  if (cache && raw === cacheRaw) return cache;
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as DB;
      if (parsed.v === VERSION) {
        cacheRaw = raw;
        // Datos guardados antes de los pedidos desde la caja: todo era "mesa".
        for (const o of parsed.orders) o.channel ??= "table";
        return (cache = parsed);
      }
      if (parsed.v > VERSION && staleTab(parsed.v)) {
        // Esta pestaña tiene código viejo (se publicó una versión nueva de la demo):
        // se recarga en vez de machacar los datos nuevos con los de ejemplo antiguos.
        return (cache = parsed);
      }
    } catch {}
  }
  cache = seed();
  save();
  return cache;
}
let reloading = false;
/** Recarga la pestaña una sola vez por versión (si tras recargar sigue igual, se resiembra). */
function staleTab(v: number): boolean {
  if (reloading) return true;
  if (typeof location === "undefined") return false;
  const flag = `dsc-demo-reloaded-${v}`;
  if (sessionStorage.getItem(flag)) return false;
  sessionStorage.setItem(flag, "1");
  reloading = true;
  location.reload();
  return true;
}
function save() {
  if (!cache || reloading) return; // una pestaña desfasada nunca escribe
  cacheRaw = JSON.stringify(cache);
  localStorage.setItem(KEY, cacheRaw);
}

type Evt = { type: "INSERT" | "UPDATE" | "DELETE"; id: string; status?: OrderStatus; payment_method?: PaymentMethod };
const listeners = new Set<(e: Evt) => void>();
let channel: BroadcastChannel | null = null;
function bus(): BroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") return null;
  if (!channel) {
    channel = new BroadcastChannel("dsc-demo");
    channel.onmessage = (m) => {
      listeners.forEach((l) => l(m.data as Evt));
    };
  }
  return channel;
}
function emit(o: Order, type: Evt["type"]) {
  const e: Evt = { type, id: o.id, status: o.status, payment_method: o.payment_method };
  bus()?.postMessage(e);
  listeners.forEach((l) => l(e));
}
window_storage_sync();
function window_storage_sync() {
  if (typeof window === "undefined") return;
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) cache = null; // load() ya relee; esto solo libera memoria
  });
}

const delay = <T,>(v: T, ms = 120) => new Promise<T>((r) => setTimeout(() => r(structuredClone(v)), ms));
const fail = (code: string) => Promise.reject(new Error(code));

function session(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}
function role(): StaffRole | null {
  return session()?.role ?? null;
}
function requireRole(...roles: StaffRole[]) {
  const r = role();
  if (!r || !roles.includes(r)) throw new Error("FORBIDDEN");
}
const authListeners = new Set<() => void>();

// ---------------- Acceso con clave / PIN (demo) ----------------
/** Claves de ejemplo de la demo (se enseñan en /login). Las altas nuevas guardan la suya. */
const DEMO_SECRETS: Record<string, string> = { "demo-admin": "admin123", "demo-owner": "dueno123", "demo-cashier": "1111" };
const ATTEMPTS_KEY = "dsc-demo-attempts";
type DemoStaff = DB["staff"][number];
function secretOf(s: DemoStaff): string | undefined {
  return s.secret ?? DEMO_SECRETS[s.user_id];
}
/** Mismo bloqueo que verify_staff_secret: 4 fallos libres; desde el 5º, 30 s, 1 min, 2 min… hasta 1 h. */
function attempt(key: string, ok: boolean): number {
  let all: Record<string, { f: number; until: number }> = {};
  try { all = JSON.parse(localStorage.getItem(ATTEMPTS_KEY) ?? "{}"); } catch {}
  const a = all[key] ?? { f: 0, until: 0 };
  if (a.until > Date.now()) return Math.ceil((a.until - Date.now()) / 1000);
  if (ok) {
    delete all[key];
  } else {
    a.f += 1;
    a.until = a.f >= 5 ? Date.now() + Math.min(30_000 * 2 ** (a.f - 5), 3_600_000) : 0;
    all[key] = a;
  }
  localStorage.setItem(ATTEMPTS_KEY, JSON.stringify(all));
  return ok ? 0 : a.until ? Math.ceil((a.until - Date.now()) / 1000) : 0;
}
function clearAttempts(key: string) {
  try {
    const all = JSON.parse(localStorage.getItem(ATTEMPTS_KEY) ?? "{}");
    delete all[key];
    localStorage.setItem(ATTEMPTS_KEY, JSON.stringify(all));
  } catch {}
}
function checkSecretFormat(r: StaffRole, secret: string) {
  if (r === "cashier" ? !/^[0-9]{4,8}$/.test(secret) : secret.length < 6 || secret.length > 72) {
    throw new Error(r === "cashier" ? "El PIN debe tener entre 4 y 8 cifras" : "La clave debe tener al menos 6 caracteres");
  }
}
function storeSecret(db: DB, s: DemoStaff, secret: string) {
  checkSecretFormat(s.role, secret);
  if (s.role === "cashier" && db.staff.some((x) => x.user_id !== s.user_id && x.role === "cashier" && x.active && secretOf(x) === secret)) {
    throw new Error("Ese PIN ya lo usa otro camarero");
  }
  s.secret = secret;
}

function confirmOrder(db: DB, o: Order, method: PaymentMethod, tendered?: number | null) {
  const date = madridDate(new Date());
  const n = (db.counters[date] = (db.counters[date] ?? 0) + 1);
  o.status = "confirmed";
  o.service_date = date;
  o.daily_number = n;
  o.serial = serialOf(date, n);
  o.confirmed_at = nowISO();
  db.payments.push({ order_id: o.id, method, amount_cents: o.total_cents, status: "succeeded", tendered_cents: tendered ?? null });
  db.print_jobs.push({ id: uid(), order_id: o.id, status: "pending", attempts: 0, last_error: null, is_reprint: false, created_at: nowISO(), printed_at: null });
}

function reportOrderRow(o: Order): ReportOrderRow {
  const net = Math.round(o.total_cents / (1 + o.vat_rate / 100));
  return {
    order_id: o.id, serial: o.serial!, service_date: o.service_date!, daily_number: o.daily_number!,
    channel: o.channel ?? "table", from_till: !!o.created_by,
    table_number: o.table_number, status: o.status, payment_method: o.payment_method,
    total_cents: o.total_cents, net_cents: net, vat_cents: o.total_cents - net, vat_rate: o.vat_rate,
    items_count: o.items.reduce((s, i) => s + i.quantity, 0), created_at: o.created_at,
    confirmed_at: o.confirmed_at, cancel_reason: o.cancel_reason, confirmed_by_name: null, customer_name: o.customer_name ?? null,
  };
}
function totals(rows: ReportOrderRow[]): ReportTotals {
  const ok = rows.filter((r) => r.status !== "cancelled");
  const sum = (xs: ReportOrderRow[], f: (r: ReportOrderRow) => number) => xs.reduce((s, r) => s + f(r), 0);
  const total = sum(ok, (r) => r.total_cents);
  const cancelled = rows.filter((r) => r.status === "cancelled");
  return {
    orders_count: ok.length, total_cents: total, net_cents: sum(ok, (r) => r.net_cents), vat_cents: sum(ok, (r) => r.vat_cents),
    cash_cents: sum(ok.filter((r) => r.payment_method === "cash"), (r) => r.total_cents),
    card_cents: sum(ok.filter((r) => r.payment_method === "card"), (r) => r.total_cents),
    terminal_cents: sum(ok.filter((r) => r.payment_method === "terminal"), (r) => r.total_cents),
    table_cents: sum(ok.filter((r) => r.channel === "table"), (r) => r.total_cents),
    bar_cents: sum(ok.filter((r) => r.channel === "bar"), (r) => r.total_cents),
    takeaway_cents: sum(ok.filter((r) => r.channel === "takeaway"), (r) => r.total_cents),
    avg_ticket_cents: ok.length ? Math.round(total / ok.length) : 0,
    cancelled_count: cancelled.length, cancelled_cents: sum(cancelled, (r) => r.total_cents),
  };
}
function numberedOrders(db: DB): ReportOrderRow[] {
  return db.orders.filter((o) => o.serial).map(reportOrderRow);
}
function groupBy<T>(xs: T[], key: (x: T) => string) {
  const m = new Map<string, T[]>();
  for (const x of xs) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
  return m;
}

export const demoApi: Api = {
  // ---------------- Comensal ----------------
  async getMenu() {
    const db = load();
    const cats = db.categories.filter((c) => c.active).sort((a, b) => a.sort_order - b.sort_order);
    const ids = new Set(cats.map((c) => c.id));
    return delay({
      settings: db.settings, categories: cats, allergens: ALLERGENS,
      products: db.products.filter((p) => p.active && ids.has(p.category_id)).sort((a, b) => a.sort_order - b.sort_order),
    });
  },
  async getTable(token) {
    const t = load().tables.find((x) => x.token === token && x.active);
    return delay(t ? { table_id: t.id, number: t.number, label: t.label, ordering_enabled: load().settings.ordering_enabled } : null);
  },
  async createOrder(token, method, items, note, customerName) {
    const db = load();
    if (!db.settings.ordering_enabled) return fail("ORDERING_DISABLED");
    const t = db.tables.find((x) => x.token === token && x.active);
    if (!t) return fail("INVALID_TABLE");
    if (!items.length || items.length > 40) return fail("INVALID_ITEMS");
    const name = cleanName(customerName);
    if (method === "card" && !name) return fail("CUSTOMER_NAME_REQUIRED");
    const recent = db.orders.filter((o) => o.table_id === t.id && o.status === "pending" && Date.now() - +new Date(o.created_at) < 30 * 60000);
    if (recent.length >= 5) return fail("TOO_MANY_PENDING_ORDERS");
    const lines = [];
    for (const i of items) {
      const p = db.products.find((x) => x.id === i.product_id);
      if (!p || !p.active || !p.available) return fail(`PRODUCT_UNAVAILABLE:${i.product_id}`);
      if (i.quantity < 1 || i.quantity > 50) return fail("INVALID_QUANTITY");
      lines.push({ id: uid(), product_name: p.name_es, unit_price_cents: p.price_cents, quantity: i.quantity, notes: i.notes?.trim() || null });
    }
    const o: Order = {
      id: uid(), channel: "table", table_id: t.id, table_number: t.number, table_label: t.label, status: "pending", payment_method: method,
      service_date: null, daily_number: null, serial: null,
      total_cents: lines.reduce((s, l) => s + l.unit_price_cents * l.quantity, 0), vat_rate: db.settings.vat_rate,
      customer_note: note.trim() || null, customer_name: name || null, created_at: nowISO(), confirmed_at: null, ready_at: null, served_at: null,
      cancelled_at: null, cancel_reason: null, items: lines,
    };
    db.orders.push(o);
    save();
    emit(o, "INSERT");
    return delay({ order_id: o.id, total_cents: o.total_cents });
  },
  async getOrderStatus(orderId, token) {
    const db = load();
    const o = db.orders.find((x) => x.id === orderId);
    const t = o && db.tables.find((x) => x.id === o.table_id);
    if (!o || !t || t.token !== token) return delay(null);
    return delay({ order_id: o.id, status: o.status, serial: o.serial, payment_method: o.payment_method, total_cents: o.total_cents, created_at: o.created_at, items: o.items, customer_name: o.customer_name ?? null }, 60);
  },
  async createCardIntent(orderId) {
    const o = load().orders.find((x) => x.id === orderId);
    if (!o) return fail("ORDER_NOT_FOUND");
    if (o.status !== "pending") return fail(o.serial ? "ORDER_ALREADY_PAID" : "ORDER_NOT_PAYABLE");
    return delay({ client_secret: "demo", amount_cents: o.total_cents });
  },
  async demoPayCard(orderId) {
    if (load().orders.find((x) => x.id === orderId)?.status !== "pending") return;
    await new Promise((r) => setTimeout(r, 900)); // "Stripe" procesando
    const db = load(); // releer: otra pestaña puede haber cambiado datos durante la espera
    const o = db.orders.find((x) => x.id === orderId);
    if (!o || o.status !== "pending") return;
    confirmOrder(db, o, "card");
    save();
    emit(o, "UPDATE");
  },

  // ---------------- Sesión ----------------
  async getSession() {
    return session();
  },
  async listLoginStaff() {
    return delay(
      load().staff.filter((s) => s.role === "cashier" && s.active && secretOf(s))
        .map((s) => ({ user_id: s.user_id, full_name: s.full_name }))
        .sort((a, b) => a.full_name.localeCompare(b.full_name)),
      40,
    );
  },
  async staffLogin(kind, secret, userId) {
    await delay(null, 250);
    const key = kind === "cashier" ? `staff:${userId}` : `role:${kind}`;
    const s = load().staff.find((x) => x.active && x.role === kind && (kind !== "cashier" || x.user_id === userId) && secretOf(x) === secret);
    const locked = attempt(key, !!s);
    const what = kind === "cashier" ? "PIN incorrecto" : "Clave incorrecta";
    if (locked > 0) throw new Error(`${what}. Demasiados intentos: espera ${locked < 60 ? `${locked} segundos` : `${Math.ceil(locked / 60)} minutos`}.`);
    if (!s) throw new Error(what);
    const sess: Session = { userId: s.user_id, email: null, role: s.role, name: s.full_name };
    localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
    authListeners.forEach((l) => l());
    return sess;
  },
  demoKeys() {
    const staff = load().staff.filter((s) => s.active);
    const first = (r: StaffRole) => staff.map((s) => (s.role === r ? secretOf(s) : undefined)).find(Boolean) ?? "";
    return {
      admin: first("admin"),
      owner: first("owner"),
      cashiers: staff.filter((s) => s.role === "cashier" && secretOf(s)).map((s) => ({ name: s.full_name, pin: secretOf(s)! })),
    };
  },
  async signOut() {
    localStorage.removeItem(SESSION_KEY);
    authListeners.forEach((l) => l());
  },
  onAuthChange(cb) {
    authListeners.add(cb);
    return () => authListeners.delete(cb);
  },

  // ---------------- Caja ----------------
  async listOrders({ since, statuses }) {
    requireRole("cashier", "owner", "admin");
    let xs = load().orders;
    if (since) xs = xs.filter((o) => o.created_at >= since);
    if (statuses?.length) xs = xs.filter((o) => statuses.includes(o.status));
    return delay([...xs].sort((a, b) => a.created_at.localeCompare(b.created_at)), 60);
  },
  async getOrder(id) {
    requireRole("cashier", "owner", "admin");
    return delay(load().orders.find((o) => o.id === id) ?? null, 40);
  },
  subscribeOrders(onChange) {
    bus();
    listeners.add(onChange);
    return () => listeners.delete(onChange);
  },
  async confirmCash(orderId, customerName) {
    requireRole("cashier", "owner", "admin");
    const db = load();
    const o = db.orders.find((x) => x.id === orderId);
    if (!o) return fail("ORDER_NOT_FOUND");
    if (o.status !== "pending") return;
    const name = cleanName(customerName) || o.customer_name || "";
    if (!name && (o.channel ?? "table") === "table") return fail("CUSTOMER_NAME_REQUIRED");
    o.customer_name = name || null;
    confirmOrder(db, o, "cash");
    save();
    emit(o, "UPDATE");
  },
  async createCounterOrder(sale) {
    requireRole("cashier", "owner", "admin");
    await delay(null, 200);
    const db = load();
    if (sale.method !== "cash" && sale.method !== "terminal") return fail("INVALID_PAYMENT_METHOD");
    const t = sale.channel === "table" ? db.tables.find((x) => x.id === sale.table_id && x.active) : undefined;
    if (sale.channel === "table" && !t) return fail("INVALID_TABLE");
    if (!sale.items.length || sale.items.length > 40) return fail("INVALID_ITEMS");
    const lines = [];
    for (const i of sale.items) {
      const p = db.products.find((x) => x.id === i.product_id);
      if (!p || !p.active || !p.available) return fail(`PRODUCT_UNAVAILABLE:${i.product_id}`);
      if (i.quantity < 1 || i.quantity > 50) return fail("INVALID_QUANTITY");
      lines.push({ id: uid(), product_name: p.name_es, unit_price_cents: p.price_cents, quantity: i.quantity, notes: i.notes?.trim().slice(0, 200) || null });
    }
    const total = lines.reduce((s, l) => s + l.unit_price_cents * l.quantity, 0);
    const tendered = sale.method === "cash" ? (sale.tendered_cents ?? null) : null;
    if (tendered != null && tendered < total) return fail("TENDERED_TOO_LOW");
    const me = session();
    const o: Order = {
      id: uid(), channel: sale.channel, table_id: t?.id ?? null, table_number: t?.number ?? null, table_label: t?.label ?? null,
      status: "pending", payment_method: sale.method, service_date: null, daily_number: null, serial: null,
      total_cents: total, vat_rate: db.settings.vat_rate, customer_note: sale.note.trim().slice(0, 500) || null, customer_name: cleanName(sale.customer_name) || null,
      created_at: nowISO(), confirmed_at: null, ready_at: null, served_at: null, cancelled_at: null, cancel_reason: null,
      created_by: me?.userId ?? null, items: lines,
    };
    db.orders.push(o);
    confirmOrder(db, o, sale.method, tendered);
    save();
    emit(o, "INSERT");
    return delay(o, 40);
  },
  async setOrderStatus(orderId, status) {
    requireRole("cashier", "owner", "admin");
    const db = load();
    const o = db.orders.find((x) => x.id === orderId);
    if (!o) return fail("ORDER_NOT_FOUND");
    const ok = (o.status === "confirmed" && (status === "ready" || status === "served")) || (o.status === "ready" && status === "served");
    if (!ok) return fail("INVALID_TRANSITION");
    o.status = status;
    if (status === "ready") o.ready_at = nowISO();
    if (status === "served") o.served_at = nowISO();
    save();
    emit(o, "UPDATE");
  },
  async cancelOrder(orderId, reason) {
    requireRole("cashier", "owner", "admin");
    const db = load();
    const o = db.orders.find((x) => x.id === orderId);
    if (!o) return fail("ORDER_NOT_FOUND");
    if (o.status === "cancelled") return;
    if (o.status !== "pending" && role() === "cashier") return fail("FORBIDDEN");
    o.status = "cancelled";
    o.cancelled_at = nowISO();
    o.cancel_reason = reason.trim() || null;
    save();
    emit(o, "UPDATE");
  },
  async requestReprint(orderId) {
    requireRole("cashier", "owner", "admin");
    const db = load();
    const o = db.orders.find((x) => x.id === orderId);
    if (!o?.serial) return fail("ORDER_NOT_CONFIRMED");
    db.print_jobs.push({ id: uid(), order_id: o.id, status: "pending", attempts: 0, last_error: null, is_reprint: true, created_at: nowISO(), printed_at: null });
    save();
  },
  async setProductAvailable(productId, available) {
    requireRole("cashier", "owner", "admin");
    const p = load().products.find((x) => x.id === productId);
    if (p) p.available = available;
    save();
  },

  // ---------------- Dueño ----------------
  async getSettings() {
    return delay(load().settings, 40);
  },
  async updateSettings(patch) {
    requireRole("owner", "admin");
    Object.assign(load().settings, patch);
    save();
  },
  async getAllergens() {
    return delay(ALLERGENS, 10);
  },
  async listCategories() {
    return delay([...load().categories].sort((a, b) => a.sort_order - b.sort_order), 40);
  },
  async saveCategory(c) {
    requireRole("owner", "admin");
    const db = load();
    let row = c.id ? db.categories.find((x) => x.id === c.id) : undefined;
    if (row) Object.assign(row, c);
    else db.categories.push((row = { ...c, id: uid() }));
    save();
    return delay(row, 40);
  },
  async deleteCategory(id) {
    requireRole("owner", "admin");
    const db = load();
    if (db.products.some((p) => p.category_id === id)) throw new Error("La categoría tiene productos. Muévelos o desactívala.");
    db.categories = db.categories.filter((c) => c.id !== id);
    save();
  },
  async listProducts() {
    return delay([...load().products].sort((a, b) => a.sort_order - b.sort_order), 40);
  },
  async saveProduct(p) {
    requireRole("owner", "admin");
    const db = load();
    let row = p.id ? db.products.find((x) => x.id === p.id) : undefined;
    if (row) Object.assign(row, p);
    else db.products.push((row = { ...p, id: uid() }));
    save();
    return delay(row, 40);
  },
  async deleteProduct(id) {
    requireRole("owner", "admin");
    const db = load();
    db.products = db.products.filter((p) => p.id !== id);
    save();
  },
  async uploadImage(file) {
    // En la demo la imagen se guarda incrustada (data URL).
    return new Promise((resolve, reject) => {
      if (file.size > 600_000) return reject(new Error("En la demo, usa imágenes de menos de 600 KB"));
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(r.error);
      r.readAsDataURL(file);
    });
  },
  async listTables() {
    requireRole("cashier", "owner", "admin");
    return delay([...load().tables].sort((a, b) => a.number - b.number), 40);
  },
  async saveTable(t) {
    requireRole("owner", "admin");
    const db = load();
    if (db.tables.some((x) => x.number === t.number && x.id !== t.id)) throw new Error(`Ya existe la mesa ${t.number}`);
    let row = t.id ? db.tables.find((x) => x.id === t.id) : undefined;
    if (row) Object.assign(row, { number: t.number, label: t.label ?? null, active: t.active ?? row.active });
    else db.tables.push((row = { id: uid(), number: t.number, label: t.label ?? null, active: t.active ?? true, token: `demo-${uid().slice(0, 8)}` }));
    save();
    return delay(row, 40);
  },
  async rotateTableToken(id) {
    requireRole("owner", "admin");
    const t = load().tables.find((x) => x.id === id);
    if (t) t.token = `demo-${uid().slice(0, 8)}`;
    save();
  },
  async deleteTable(id) {
    requireRole("owner", "admin");
    const db = load();
    if (db.orders.some((o) => o.table_id === id)) throw new Error("La mesa tiene pedidos. Desactívala en lugar de borrarla.");
    db.tables = db.tables.filter((t) => t.id !== id);
    save();
  },
  async listStaff() {
    requireRole("owner", "admin");
    return delay(load().staff.map((s) => ({ user_id: s.user_id, full_name: s.full_name, role: s.role, active: s.active, created_at: s.created_at, has_secret: !!secretOf(s) })), 40);
  },
  async createStaff(s) {
    requireRole("owner", "admin");
    if (role() === "owner" && s.role !== "cashier") throw new Error("El administrador sólo puede dar de alta cajeros");
    const db = load();
    const row: DemoStaff = { user_id: uid(), full_name: s.full_name.trim(), role: s.role, active: true, created_at: nowISO(), email: "" };
    storeSecret(db, row, s.secret);
    db.staff.push(row);
    save();
  },
  async updateStaff(userId, patch) {
    requireRole("owner", "admin");
    const s = load().staff.find((x) => x.user_id === userId);
    if (!s) return;
    if (role() === "owner" && (s.role !== "cashier" || (patch.role && patch.role !== "cashier"))) throw new Error("FORBIDDEN");
    Object.assign(s, patch);
    save();
  },
  async setStaffSecret(userId, secret) {
    requireRole("owner", "admin");
    const db = load();
    const s = db.staff.find((x) => x.user_id === userId);
    if (!s) throw new Error("NOT_FOUND");
    const me = session();
    if (role() === "owner" && s.role !== "cashier" && s.user_id !== me?.userId) throw new Error("FORBIDDEN");
    storeSecret(db, s, secret);
    save();
    clearAttempts(s.role === "cashier" ? `staff:${userId}` : `role:${s.role}`);
  },

  // ---------------- Informes ----------------
  async reportOrders(from, to) {
    requireRole("cashier", "owner", "admin");
    return delay(numberedOrders(load()).filter((r) => r.service_date >= from && r.service_date <= to)
      .sort((a, b) => a.service_date.localeCompare(b.service_date) || a.daily_number - b.daily_number), 60);
  },
  async reportDaily(from, to) {
    requireRole("cashier", "owner", "admin");
    const rows = numberedOrders(load()).filter((r) => r.service_date >= from && r.service_date <= to);
    const out: ReportDailyRow[] = [...groupBy(rows, (r) => r.service_date)].map(([d, xs]) => ({
      service_date: d, ...totals(xs),
      first_number: Math.min(...xs.map((x) => x.daily_number)), last_number: Math.max(...xs.map((x) => x.daily_number)),
    }));
    return delay(out.sort((a, b) => a.service_date.localeCompare(b.service_date)), 60);
  },
  async reportMonthly(fromMonth, toMonth) {
    requireRole("cashier", "owner", "admin");
    const rows = numberedOrders(load());
    const out: ReportMonthlyRow[] = [...groupBy(rows, (r) => r.service_date.slice(0, 7) + "-01")]
      .filter(([m]) => m >= fromMonth && m <= toMonth)
      .map(([m, xs]) => ({ month: m, days_with_sales: new Set(xs.map((x) => x.service_date)).size, ...totals(xs) }));
    return delay(out.sort((a, b) => a.month.localeCompare(b.month)), 60);
  },
  async reportYearly() {
    requireRole("cashier", "owner", "admin");
    const rows = numberedOrders(load());
    const out: ReportYearlyRow[] = [...groupBy(rows, (r) => r.service_date.slice(0, 4))].map(([y, xs]) => ({
      year: Number(y), months_with_sales: new Set(xs.map((x) => x.service_date.slice(0, 7))).size, ...totals(xs),
    }));
    return delay(out.sort((a, b) => a.year - b.year), 60);
  },
  async reportProducts(from, to) {
    requireRole("cashier", "owner", "admin");
    const acc = new Map<string, ProductSalesRow>();
    for (const o of load().orders) {
      if (!o.serial || o.status === "cancelled" || o.service_date! < from || o.service_date! > to) continue;
      for (const i of o.items) {
        const cur = acc.get(i.product_name) ?? { product_id: null, product_name: i.product_name, quantity: 0, total_cents: 0 };
        cur.quantity += i.quantity;
        cur.total_cents += i.quantity * i.unit_price_cents;
        acc.set(i.product_name, cur);
      }
    }
    return delay([...acc.values()].sort((a, b) => b.total_cents - a.total_cents), 60);
  },

  async pendingPrintCount() {
    requireRole("cashier", "owner", "admin");
    return load().print_jobs.filter((j) => j.status === "pending" || (j.status === "failed" && j.attempts < 5)).length;
  },
  async claimPrintJobs(limit) {
    requireRole("cashier", "owner", "admin");
    const db = load();
    const jobs = db.print_jobs
      .filter((j) => j.status === "pending" || (j.status === "failed" && j.attempts < 5))
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .slice(0, limit);
    const out: ClaimedJob[] = [];
    for (const j of jobs) {
      const o = db.orders.find((x) => x.id === j.order_id);
      if (!o) continue;
      j.status = "printing";
      j.attempts += 1;
      out.push({
        job_id: j.id, is_reprint: j.is_reprint,
        ticket: {
          serial: o.serial!, channel: o.channel ?? "table", table_number: o.table_number, table_label: o.table_label, customer_name: o.customer_name ?? null, payment_method: o.payment_method,
          total_cents: o.total_cents, customer_note: o.customer_note, confirmed_at: o.confirmed_at, items: o.items,
        },
      });
    }
    save();
    return delay(out, 40);
  },
  async completePrintJob(jobId, ok, error) {
    requireRole("cashier", "owner", "admin");
    const j = load().print_jobs.find((x) => x.id === jobId);
    if (!j) return;
    j.status = ok ? "printed" : "failed";
    j.printed_at = ok ? nowISO() : null;
    j.last_error = ok ? null : error ?? null;
    save();
  },

  async listPrintJobs(limit) {
    requireRole("cashier", "owner", "admin");
    return delay([...load().print_jobs].reverse().slice(0, limit), 40);
  },
};

export function resetDemo() {
  localStorage.removeItem(KEY);
  cache = null;
}

