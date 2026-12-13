const eur = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });
export const money = (cents: number | null | undefined) => eur.format((cents ?? 0) / 100);

export const TZ = "Europe/Madrid";

export function time(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("es-ES", {
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: TZ,
  });
}

/** 'yyyy-mm-dd' -> 'dd/mm/yyyy' */
export function ddmmyyyy(isoDate: string): string {
  const [y, m, d] = isoDate.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

/** Fecha de hoy en Madrid como 'yyyy-mm-dd'. */
export function todayISO(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

export const MONTHS_ES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

export function minutesAgo(iso: string): number {
  return Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
}

/** Convierte "12,50" o "12.5" a céntimos. Devuelve null si no es válido. */
export function parseEuros(input: string): number | null {
  const n = Number(input.replace(",", ".").trim());
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

export function randomToken(bytes = 12): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}

// --- Origen y forma de pago, en palabras de la caja ---
type Place = { channel?: "table" | "bar" | "takeaway" | null; table_number?: number | null; table_label?: string | null; customer_name?: string | null };

/**
 * Igual que la BD (clean_customer_name): sin caracteres de control, espacios
 * normalizados, máx. 40 caracteres. Vacío => "".
 */
export function cleanName(s: string | null | undefined): string {
  return (s ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40).trim();
}

/** "Mesa 1 · Juan", "Barra · Pepe" o sólo el sitio si no hay nombre. */
export function placeWithName(o: Place, withLabel = false): string {
  return o.customer_name ? `${placeLabel(o, withLabel)} · ${o.customer_name}` : placeLabel(o, withLabel);
}

/** "Mesa 3", "Barra" o "Para llevar". */
export function placeLabel(o: Place, withLabel = false): string {
  const ch = o.channel ?? "table";
  if (ch === "bar") return "Barra";
  if (ch === "takeaway") return "Para llevar";
  return `Mesa ${o.table_number ?? "?"}${withLabel && o.table_label ? ` (${o.table_label})` : ""}`;
}

/** Texto corto para el círculo de la tarjeta: nº de mesa, "B" o "LL". */
export function placeBadge(o: Place): string {
  const ch = o.channel ?? "table";
  return ch === "bar" ? "B" : ch === "takeaway" ? "LL" : String(o.table_number ?? "?");
}

export const METHOD_ES: Record<string, string> = { cash: "Efectivo", card: "Tarjeta online", terminal: "Datáfono" };
export const methodLabel = (m: string) => METHOD_ES[m] ?? m;
