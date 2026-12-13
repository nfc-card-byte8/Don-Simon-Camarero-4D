// Generación de PDF en el navegador (sin servidor): comanda individual e informes
// diario / mensual / anual. jsPDF se carga bajo demanda para no pesar en la carta.
import { ddmmyyyy, methodLabel, money, MONTHS_ES, placeWithName, time, dateTime } from "./format";
import type {
  Order, ProductSalesRow, ReportDailyRow, ReportMonthlyRow, ReportOrderRow, ReportTotals, ReportYearlyRow,
} from "./types";

type Doc = import("jspdf").jsPDF;

async function newDoc(format: "a4" | [number, number] = "a4") {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ unit: "mm", format });
  return { doc, autoTable };
}

const BRAND: [number, number, number] = [180, 64, 26];
const methodEs = methodLabel;
/** Columna "Origen" de los informes: nº de mesa, Barra o Llevar (+ "· caja" si se pidió en caja). */
const originEs = (r: ReportOrderRow) =>
  (r.channel === "bar" ? "Barra" : r.channel === "takeaway" ? "Llevar" : `Mesa ${r.table_number ?? "?"}`) + (r.from_till && r.channel === "table" ? " · caja" : "");
const statusEs: Record<string, string> = { confirmed: "En cocina", ready: "Listo", served: "Servido", cancelled: "ANULADO", pending: "Pendiente" };

function header(doc: Doc, restaurant: string, title: string, subtitle: string) {
  doc.setFillColor(...BRAND);
  doc.rect(0, 0, 210, 4, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text(restaurant, 14, 18);
  doc.setFontSize(13);
  doc.text(title, 14, 27);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(110);
  doc.text(subtitle, 14, 33);
  doc.text(`Generado el ${dateTime(new Date().toISOString())}`, 196, 18, { align: "right" });
  doc.setTextColor(0);
}

function footer(doc: Doc) {
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(130);
    doc.text(`Página ${i} de ${n} · Importes con IVA incluido salvo "Base imponible"`, 105, 290, { align: "center" });
  }
  doc.setTextColor(0);
}

type AT = Awaited<ReturnType<typeof newDoc>>["autoTable"];
const lastY = (doc: Doc) => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

function totalsBlock(doc: Doc, autoTable: AT, t: ReportTotals, y: number) {
  autoTable(doc, {
    startY: y,
    theme: "plain",
    styles: { fontSize: 10, cellPadding: 1.5 },
    columnStyles: { 0: { cellWidth: 55, textColor: 90 }, 1: { fontStyle: "bold" }, 2: { cellWidth: 55, textColor: 90 }, 3: { fontStyle: "bold" } },
    body: [
      ["Comandas", String(t.orders_count), "Total ventas", money(t.total_cents)],
      ["Base imponible", money(t.net_cents), "IVA", money(t.vat_cents)],
      ["Efectivo", money(t.cash_cents), "Datáfono", money(t.terminal_cents ?? 0)],
      ["Tarjeta online", money(t.card_cents), "Mesas", money(t.table_cents ?? 0)],
      ["Barra", money(t.bar_cents ?? 0), "Para llevar", money(t.takeaway_cents ?? 0)],
      ["Ticket medio", money(t.avg_ticket_cents), "Anuladas", `${t.cancelled_count} (${money(t.cancelled_cents)})`],
    ],
  });
  return lastY(doc) + 6;
}

function productsTable(doc: Doc, autoTable: AT, rows: ProductSalesRow[], y: number) {
  if (!rows.length) return y;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("Productos vendidos", 14, y);
  autoTable(doc, {
    startY: y + 2,
    headStyles: { fillColor: BRAND },
    styles: { fontSize: 9 },
    head: [["Producto", "Unidades", "Importe"]],
    body: rows.map((r) => [r.product_name, String(r.quantity), money(r.total_cents)]),
    columnStyles: { 1: { halign: "right" }, 2: { halign: "right" } },
  });
  return lastY(doc) + 6;
}

/** Registro de una comanda (A4). */
export async function pdfOrder(o: Order, restaurant: string) {
  const { doc, autoTable } = await newDoc();
  header(doc, restaurant, `Comanda ${o.serial ?? ""}`, `${placeWithName(o, true)}${o.created_by ? " (pedido en caja)" : ""} · ${methodEs(o.payment_method)} · ${statusEs[o.status]}`);
  autoTable(doc, {
    startY: 40,
    headStyles: { fillColor: BRAND },
    head: [["Cant.", "Producto", "Notas", "Precio", "Importe"]],
    body: o.items.map((i) => [String(i.quantity), i.product_name, i.notes ?? "", money(i.unit_price_cents), money(i.unit_price_cents * i.quantity)]),
    columnStyles: { 0: { halign: "right", cellWidth: 14 }, 3: { halign: "right" }, 4: { halign: "right" } },
  });
  const net = Math.round(o.total_cents / (1 + o.vat_rate / 100));
  autoTable(doc, {
    startY: lastY(doc) + 4,
    theme: "plain",
    margin: { left: 120 },
    styles: { fontSize: 10 },
    columnStyles: { 1: { halign: "right", fontStyle: "bold" } },
    body: [
      ["Base imponible", money(net)],
      [`IVA ${o.vat_rate}%`, money(o.total_cents - net)],
      ["Total", money(o.total_cents)],
    ],
  });
  autoTable(doc, {
    startY: lastY(doc) + 6,
    theme: "plain",
    styles: { fontSize: 9, textColor: 90 },
    body: [
      ["Pedido", dateTime(o.created_at)],
      ["Cobrado", dateTime(o.confirmed_at)],
      ["Listo", dateTime(o.ready_at)],
      ["Servido", dateTime(o.served_at)],
      ...(o.cancelled_at ? [["Anulado", `${dateTime(o.cancelled_at)} ${o.cancel_reason ?? ""}`]] : []),
      ...(o.customer_note ? [["Nota del cliente", o.customer_note]] : []),
    ],
  });
  footer(doc);
  doc.save(`comanda-${(o.serial ?? o.id).replaceAll("/", "-")}.pdf`);
}

/** Informe de un día: totales, todas las comandas y productos. */
export async function pdfDay(date: string, restaurant: string, day: ReportDailyRow | undefined, orders: ReportOrderRow[], products: ProductSalesRow[]) {
  const { doc, autoTable } = await newDoc();
  header(doc, restaurant, `Informe diario · ${ddmmyyyy(date)}`, day?.first_number ? `Comandas nº ${day.first_number} a ${day.last_number}` : "Sin ventas");
  let y = totalsBlock(doc, autoTable, day ?? emptyTotals(), 40);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("Comandas", 14, y);
  autoTable(doc, {
    startY: y + 2,
    headStyles: { fillColor: BRAND },
    styles: { fontSize: 8.5 },
    head: [["Nº comanda", "Hora", "Origen", "Cliente", "Pago", "Estado", "Uds.", "Base", "IVA", "Total"]],
    body: orders.map((r) => [
      r.serial, time(r.confirmed_at), originEs(r), r.customer_name ?? "", methodEs(r.payment_method), statusEs[r.status],
      String(r.items_count), money(r.net_cents), money(r.vat_cents), money(r.total_cents),
    ]),
    columnStyles: { 3: { cellWidth: 26 }, 6: { halign: "right" }, 7: { halign: "right" }, 8: { halign: "right" }, 9: { halign: "right" } },
    didParseCell: (d) => {
      if (d.section === "body" && orders[d.row.index]?.status === "cancelled") d.cell.styles.textColor = [170, 30, 30];
    },
  });
  y = lastY(doc) + 8;
  productsTable(doc, autoTable, products, y);
  footer(doc);
  doc.save(`informe-dia-${date}.pdf`);
}

/** Informe mensual: totales, desglose por día y productos. */
export async function pdfMonth(month: string, restaurant: string, total: ReportMonthlyRow | undefined, days: ReportDailyRow[], products: ProductSalesRow[]) {
  const { doc, autoTable } = await newDoc();
  const [y0, m0] = month.split("-");
  header(doc, restaurant, `Informe mensual · ${MONTHS_ES[Number(m0) - 1]} ${y0}`, `${total?.days_with_sales ?? 0} días con ventas`);
  let y = totalsBlock(doc, autoTable, total ?? emptyTotals(), 40);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("Por día", 14, y);
  autoTable(doc, {
    startY: y + 2,
    headStyles: { fillColor: BRAND },
    styles: { fontSize: 8.5 },
    head: [["Día", "Comandas", "Efectivo", "Datáfono", "T. online", "Barra/llevar", "IVA", "Total", "Anul."]],
    body: days.map((d) => [
      ddmmyyyy(d.service_date), String(d.orders_count), money(d.cash_cents), money(d.terminal_cents ?? 0), money(d.card_cents),
      money((d.bar_cents ?? 0) + (d.takeaway_cents ?? 0)), money(d.vat_cents), money(d.total_cents), String(d.cancelled_count),
    ]),
    columnStyles: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((i) => [i, { halign: "right" as const }])),
  });
  y = lastY(doc) + 8;
  productsTable(doc, autoTable, products, y);
  footer(doc);
  doc.save(`informe-mes-${month.slice(0, 7)}.pdf`);
}

/** Informe anual: totales, desglose por mes y productos. */
export async function pdfYear(year: number, restaurant: string, total: ReportYearlyRow | undefined, months: ReportMonthlyRow[], products: ProductSalesRow[]) {
  const { doc, autoTable } = await newDoc();
  header(doc, restaurant, `Informe anual · ${year}`, `${total?.months_with_sales ?? 0} meses con ventas`);
  let y = totalsBlock(doc, autoTable, total ?? emptyTotals(), 40);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("Por mes", 14, y);
  autoTable(doc, {
    startY: y + 2,
    headStyles: { fillColor: BRAND },
    styles: { fontSize: 8.5 },
    head: [["Mes", "Comandas", "Efectivo", "Datáfono", "T. online", "Barra/llevar", "IVA", "Total", "Anul."]],
    body: months.map((m) => [
      `${MONTHS_ES[Number(m.month.slice(5, 7)) - 1]}`, String(m.orders_count), money(m.cash_cents), money(m.terminal_cents ?? 0), money(m.card_cents),
      money((m.bar_cents ?? 0) + (m.takeaway_cents ?? 0)), money(m.vat_cents), money(m.total_cents), String(m.cancelled_count),
    ]),
    columnStyles: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((i) => [i, { halign: "right" as const }])),
  });
  y = lastY(doc) + 8;
  productsTable(doc, autoTable, products.slice(0, 40), y);
  footer(doc);
  doc.save(`informe-anual-${year}.pdf`);
}

export function emptyTotals(): ReportTotals {
  return { orders_count: 0, total_cents: 0, net_cents: 0, vat_cents: 0, cash_cents: 0, card_cents: 0, terminal_cents: 0, table_cents: 0, bar_cents: 0, takeaway_cents: 0, avg_ticket_cents: 0, cancelled_count: 0, cancelled_cents: 0 };
}
