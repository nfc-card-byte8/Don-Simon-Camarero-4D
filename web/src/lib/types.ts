export type StaffRole = "admin" | "owner" | "cashier";
export type OrderStatus = "pending" | "confirmed" | "ready" | "served" | "cancelled";
export type PaymentMethod = "cash" | "card";

export interface Settings {
  name: string;
  timezone: string;
  currency: string;
  vat_rate: number;
  day_cutoff_hour: number;
  ordering_enabled: boolean;
  card_order_ttl_minutes: number;
}

export interface Category {
  id: string;
  name_es: string;
  name_en: string | null;
  description_es: string | null;
  description_en: string | null;
  sort_order: number;
  active: boolean;
}

export interface Product {
  id: string;
  category_id: string;
  name_es: string;
  name_en: string | null;
  description_es: string | null;
  description_en: string | null;
  price_cents: number;
  image_url: string | null;
  available: boolean;
  active: boolean;
  sort_order: number;
  allergens: string[];
}

export interface Allergen {
  code: string;
  name_es: string;
  name_en: string;
  sort_order: number;
}

export interface Menu {
  settings: Settings;
  categories: Category[];
  products: Product[];
  allergens: Allergen[];
}

export interface TableRow {
  id: string;
  number: number;
  label: string | null;
  token: string;
  active: boolean;
}

export interface TableInfo {
  table_id: string;
  number: number;
  label: string | null;
  ordering_enabled: boolean;
}

export interface OrderItem {
  id?: string;
  product_name: string;
  unit_price_cents: number;
  quantity: number;
  notes: string | null;
}

export interface Order {
  id: string;
  table_id: string;
  table_number: number;
  table_label: string | null;
  status: OrderStatus;
  payment_method: PaymentMethod;
  service_date: string | null;
  daily_number: number | null;
  serial: string | null;
  total_cents: number;
  vat_rate: number;
  customer_note: string | null;
  created_at: string;
  confirmed_at: string | null;
  ready_at: string | null;
  served_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  items: OrderItem[];
}

/** Lo que ve el comensal (get_order_status). */
export interface DinerOrder {
  order_id: string;
  status: OrderStatus;
  serial: string | null;
  payment_method: PaymentMethod;
  total_cents: number;
  created_at: string;
  items: OrderItem[];
}

export interface CartLine {
  product_id: string;
  quantity: number;
  notes: string;
}

export interface StaffMember {
  user_id: string;
  full_name: string;
  role: StaffRole;
  active: boolean;
  created_at: string;
  /** Tiene clave/PIN puesto (si no, no puede entrar). */
  has_secret?: boolean;
}

export interface PrintJob {
  id: string;
  order_id: string;
  status: "pending" | "printing" | "printed" | "failed";
  attempts: number;
  last_error: string | null;
  is_reprint: boolean;
  created_at: string;
  printed_at: string | null;
}

// --- Informes (vistas report_*) ---
export interface ReportOrderRow {
  order_id: string;
  serial: string;
  service_date: string;
  daily_number: number;
  table_number: number;
  status: OrderStatus;
  payment_method: PaymentMethod;
  total_cents: number;
  net_cents: number;
  vat_cents: number;
  vat_rate: number;
  items_count: number;
  created_at: string;
  confirmed_at: string | null;
  cancel_reason: string | null;
  confirmed_by_name: string | null;
}

export interface ReportTotals {
  orders_count: number;
  total_cents: number;
  net_cents: number;
  vat_cents: number;
  cash_cents: number;
  card_cents: number;
  avg_ticket_cents: number;
  cancelled_count: number;
  cancelled_cents: number;
}

export interface ReportDailyRow extends ReportTotals {
  service_date: string;
  first_number: number | null;
  last_number: number | null;
}
export interface ReportMonthlyRow extends ReportTotals {
  month: string; // yyyy-mm-01
  days_with_sales: number;
}
export interface ReportYearlyRow extends ReportTotals {
  year: number;
  months_with_sales: number;
}
export interface ProductSalesRow {
  product_id: string | null;
  product_name: string;
  quantity: number;
  total_cents: number;
}

export interface NewStaff {
  full_name: string;
  role: StaffRole;
  /** PIN de 4 a 8 cifras (camarero) o clave de 6+ caracteres (dueño/admin). */
  secret: string;
}

/** Camarero en la lista de la pantalla de acceso. */
export interface LoginStaff {
  user_id: string;
  full_name: string;
}

/** Ticket que devuelve claim_print_jobs (lo que va impreso en la comanda). */
export interface Ticket {
  serial: string;
  table_number: number;
  table_label: string | null;
  payment_method: PaymentMethod;
  total_cents: number;
  customer_note: string | null;
  confirmed_at: string | null;
  items: OrderItem[];
}
export interface ClaimedJob {
  job_id: string;
  is_reprint: boolean;
  ticket: Ticket;
}
