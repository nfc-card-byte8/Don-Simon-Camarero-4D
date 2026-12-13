import type {
  Allergen, CartLine, Category, CounterSale, DinerOrder, Menu, NewStaff, Order, OrderStatus, PaymentMethod,
  ClaimedJob, LoginStaff, PrintJob, Product, ProductSalesRow, ReportDailyRow, ReportMonthlyRow, ReportOrderRow,
  ReportYearlyRow, Settings, StaffMember, StaffRole, TableInfo, TableRow,
} from "./types";

export interface Session {
  userId: string;
  email: string | null;
  role: StaffRole | null;
  name: string | null;
}

export interface CardIntent {
  client_secret: string;
  amount_cents: number;
}

export type ProductInput = Omit<Product, "id"> & { id?: string };
export type CategoryInput = Omit<Category, "id"> & { id?: string };

/**
 * Capa de datos. Hay dos implementaciones con la misma forma:
 * - api-supabase.ts (producción: Supabase + RLS + RPC)
 * - api-demo.ts     (demo en el navegador, sin backend)
 */
export interface Api {
  // ----- Comensal (anon) -----
  getMenu(): Promise<Menu>;
  getTable(token: string): Promise<TableInfo | null>;
  /** customerName: obligatorio con tarjeta (se pide antes de pagar), opcional en efectivo. */
  createOrder(token: string, method: PaymentMethod, items: CartLine[], note: string, customerName: string): Promise<{ order_id: string; total_cents: number }>;
  getOrderStatus(orderId: string, token: string): Promise<DinerOrder | null>;
  createCardIntent(orderId: string, token: string): Promise<CardIntent>;
  /** Sólo demo: simula que Stripe confirma el pago. */
  demoPayCard?(orderId: string): Promise<void>;

  // ----- Sesión del personal (sin correo: clave o PIN) -----
  getSession(): Promise<Session | null>;
  /** Camareros que pueden entrar (sólo nombre), para elegir perfil en /login. */
  listLoginStaff(): Promise<LoginStaff[]>;
  /** admin/dueño: sólo la clave. Camarero: su user_id de la lista + su PIN. */
  staffLogin(kind: StaffRole, secret: string, userId?: string): Promise<Session>;
  signOut(): Promise<void>;
  onAuthChange(cb: () => void): () => void;
  /** Sólo demo: claves de ejemplo para enseñarlas en la pantalla de acceso. */
  demoKeys?(): { admin: string; owner: string; cashiers: { name: string; pin: string }[] };

  // ----- Caja -----
  listOrders(opts: { since?: string; statuses?: OrderStatus[] }): Promise<Order[]>;
  getOrder(id: string): Promise<Order | null>;
  subscribeOrders(onChange: (evt: { type: "INSERT" | "UPDATE" | "DELETE"; id: string; status?: OrderStatus; payment_method?: PaymentMethod }) => void): () => void;
  /** Cobro en efectivo; la caja confirma o escribe el nombre del cliente (obligatorio en pedidos de mesa). */
  confirmCash(orderId: string, customerName?: string): Promise<void>;
  /** Pedido formado en la caja (barra, para llevar o mesa) y cobrado en el acto. Devuelve la comanda ya numerada. */
  createCounterOrder(sale: CounterSale): Promise<Order>;
  setOrderStatus(orderId: string, status: "ready" | "served"): Promise<void>;
  cancelOrder(orderId: string, reason: string): Promise<void>;
  requestReprint(orderId: string): Promise<void>;
  setProductAvailable(productId: string, available: boolean): Promise<void>;

  // ----- Dueño -----
  getSettings(): Promise<Settings>;
  updateSettings(patch: Partial<Settings>): Promise<void>;
  getAllergens(): Promise<Allergen[]>;
  listCategories(): Promise<Category[]>;
  saveCategory(c: CategoryInput): Promise<Category>;
  deleteCategory(id: string): Promise<void>;
  listProducts(): Promise<Product[]>;
  saveProduct(p: ProductInput): Promise<Product>;
  deleteProduct(id: string): Promise<void>;
  uploadImage(file: File): Promise<string>;
  listTables(): Promise<TableRow[]>;
  saveTable(t: Partial<TableRow> & { number: number }): Promise<TableRow>;
  rotateTableToken(id: string): Promise<void>;
  deleteTable(id: string): Promise<void>;
  listStaff(): Promise<StaffMember[]>;
  createStaff(s: NewStaff): Promise<void>;
  updateStaff(userId: string, patch: Partial<Pick<StaffMember, "full_name" | "role" | "active">>): Promise<void>;
  /** Cambiar clave/PIN. Admin: de cualquiera. Dueño: la suya y la de camareros. */
  setStaffSecret(userId: string, secret: string): Promise<void>;

  // ----- Informes -----
  reportOrders(from: string, to: string): Promise<ReportOrderRow[]>;
  reportDaily(from: string, to: string): Promise<ReportDailyRow[]>;
  reportMonthly(fromMonth: string, toMonth: string): Promise<ReportMonthlyRow[]>;
  reportYearly(): Promise<ReportYearlyRow[]>;
  reportProducts(from: string, to: string): Promise<ProductSalesRow[]>;

  // ----- Cola de impresión (la misma que usará el agente ESC/POS) -----
  pendingPrintCount(): Promise<number>;
  claimPrintJobs(limit: number): Promise<ClaimedJob[]>;
  completePrintJob(jobId: string, ok: boolean, error?: string): Promise<void>;

  // ----- Admin -----
  listPrintJobs(limit: number): Promise<PrintJob[]>;
}
