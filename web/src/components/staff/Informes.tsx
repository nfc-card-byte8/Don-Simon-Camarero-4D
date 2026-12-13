"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { friendlyError } from "@/lib/errors";
import { ddmmyyyy, methodLabel, money, MONTHS_ES, placeLabel, time, todayISO } from "@/lib/format";
import { emptyTotals, pdfDay, pdfMonth, pdfYear } from "@/lib/pdf";
import type { ProductSalesRow, ReportDailyRow, ReportMonthlyRow, ReportOrderRow, ReportTotals, ReportYearlyRow } from "@/lib/types";
import { ErrorBox, PageHeader, Spinner, StatusChip } from "@/components/ui";

type Tab = "day" | "month" | "year";

const lastDayOfMonth = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
};

export default function Informes() {
  const [tab, setTab] = useState<Tab>("day");
  const [name, setName] = useState("Don Simón");
  useEffect(() => {
    api.getSettings().then((s) => setName(s.name)).catch(() => {});
  }, []);
  return (
    <div>
      <PageHeader title="Informes" subtitle="Registro de comandas por día, mes y año, descargable en PDF. Sólo cuenta lo cobrado." />
      <div className="mb-5 inline-flex rounded-xl border border-line bg-paper p-1">
        {([["day", "Día"], ["month", "Mes"], ["year", "Año"]] as [Tab, string][]).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`rounded-lg px-4 py-1.5 text-sm font-semibold ${tab === k ? "bg-ink text-white" : "text-muted"}`}>{l}</button>
        ))}
      </div>
      {tab === "day" && <DayReport name={name} />}
      {tab === "month" && <MonthReport name={name} />}
      {tab === "year" && <YearReport name={name} />}
    </div>
  );
}

function Kpis({ t }: { t: ReportTotals }) {
  const items = [
    ["Ventas", money(t.total_cents)],
    ["Comandas", String(t.orders_count)],
    ["Ticket medio", money(t.avg_ticket_cents)],
    ["Efectivo", money(t.cash_cents)],
    ["Datáfono", money(t.terminal_cents ?? 0)],
    ["Tarjeta online", money(t.card_cents)],
    ["Base imponible", money(t.net_cents)],
    ["IVA", money(t.vat_cents)],
    ["Mesas", money(t.table_cents ?? 0)],
    ["Barra", money(t.bar_cents ?? 0)],
    ["Para llevar", money(t.takeaway_cents ?? 0)],
    ["Anuladas", `${t.cancelled_count} · ${money(t.cancelled_cents)}`],
  ];
  return (
    <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {items.map(([l, v], i) => (
        <div key={l} className="card p-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted">{l}</div>
          <div className={`mt-1 font-semibold tabular-nums ${i === 0 ? "text-2xl" : "text-lg"}`}>{v}</div>
        </div>
      ))}
    </div>
  );
}

function Products({ rows }: { rows: ProductSalesRow[] }) {
  if (!rows.length) return null;
  return (
    <div className="card overflow-hidden">
      <h3 className="border-b border-line px-4 py-3 font-semibold">Productos vendidos</h3>
      <table className="w-full text-sm">
        <tbody className="divide-y divide-line">
          {rows.slice(0, 15).map((r) => (
            <tr key={r.product_name}><td className="px-4 py-2">{r.product_name}</td><td className="text-right tabular-nums">{r.quantity} uds.</td><td className="px-4 text-right font-semibold tabular-nums">{money(r.total_cents)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function useReport<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancel = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reiniciar al cambiar el periodo
    setData(null);
    fn().then((d) => !cancel && setData(d), (e) => !cancel && setError(friendlyError(e)));
    return () => {
      cancel = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { data, error };
}

function PdfButton({ onClick, disabled }: { onClick: () => Promise<void>; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <button className="btn-primary" disabled={disabled || busy} onClick={async () => { setBusy(true); await onClick(); setBusy(false); }}>
      {busy ? <Spinner className="size-4" /> : "⬇ Descargar PDF"}
    </button>
  );
}

function DayReport({ name }: { name: string }) {
  const [date, setDate] = useState(todayISO());
  const { data, error } = useReport(
    () => Promise.all([api.reportDaily(date, date), api.reportOrders(date, date), api.reportProducts(date, date)]),
    [date],
  );
  const [days, orders, products] = data ?? [[], [], []] as [ReportDailyRow[], ReportOrderRow[], ProductSalesRow[]];
  return (
    <section>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div><label className="label">Día</label><input type="date" className="input" value={date} max={todayISO()} onChange={(e) => e.target.value && setDate(e.target.value)} /></div>
        <PdfButton disabled={!data} onClick={() => pdfDay(date, name, days[0], orders, products)} />
      </div>
      <ErrorBox>{error}</ErrorBox>
      {!data ? <Spinner /> : (
        <>
          <Kpis t={days[0] ?? emptyTotals()} />
          <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
            <div className="card overflow-x-auto">
              <h3 className="border-b border-line px-4 py-3 font-semibold">Comandas del {ddmmyyyy(date)}</h3>
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-muted"><tr><th className="px-4 py-2">Nº</th><th>Hora</th><th>Origen</th><th>Cliente</th><th>Pago</th><th>Estado</th><th className="px-4 text-right">Total</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {orders.map((o) => (
                    <tr key={o.order_id}>
                      <td className="px-4 py-2 font-mono text-xs"><Link className="hover:underline" href={`/panel/comanda/${o.order_id}`}>{o.serial}</Link></td>
                      <td>{time(o.confirmed_at)}</td>
                      <td>{placeLabel(o)}{o.from_till && o.channel === "table" && <span className="ml-1 text-xs text-muted">· caja</span>}</td>
                      <td className="max-w-40 truncate" title={o.customer_name ?? ""}>{o.customer_name ?? <span className="text-muted">—</span>}</td>
                      <td>{methodLabel(o.payment_method)}</td>
                      <td><StatusChip status={o.status} /></td>
                      <td className="px-4 text-right font-semibold tabular-nums">{money(o.total_cents)}</td>
                    </tr>
                  ))}
                  {!orders.length && <tr><td colSpan={7} className="px-4 py-8 text-center text-muted">Sin comandas este día</td></tr>}
                </tbody>
              </table>
            </div>
            <Products rows={products} />
          </div>
        </>
      )}
    </section>
  );
}

function MonthReport({ name }: { name: string }) {
  const [ym, setYm] = useState(todayISO().slice(0, 7));
  const first = `${ym}-01`;
  const last = lastDayOfMonth(ym);
  const { data, error } = useReport(
    () => Promise.all([api.reportMonthly(first, first), api.reportDaily(first, last), api.reportProducts(first, last)]),
    [ym],
  );
  const [months, days, products] = data ?? [[], [], []] as [ReportMonthlyRow[], ReportDailyRow[], ProductSalesRow[]];
  return (
    <section>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div><label className="label">Mes</label><input type="month" className="input" value={ym} max={todayISO().slice(0, 7)} onChange={(e) => e.target.value && setYm(e.target.value)} /></div>
        <PdfButton disabled={!data} onClick={() => pdfMonth(first, name, months[0], days, products)} />
      </div>
      <ErrorBox>{error}</ErrorBox>
      {!data ? <Spinner /> : (
        <>
          <Kpis t={months[0] ?? emptyTotals()} />
          <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
            <PeriodTable
              title={`Días de ${MONTHS_ES[Number(ym.slice(5)) - 1]}`}
              rows={days.map((d) => ({ key: d.service_date, label: ddmmyyyy(d.service_date), t: d }))}
            />
            <Products rows={products} />
          </div>
        </>
      )}
    </section>
  );
}

function YearReport({ name }: { name: string }) {
  const thisYear = Number(todayISO().slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const { data, error } = useReport(
    () => Promise.all([api.reportYearly(), api.reportMonthly(`${year}-01-01`, `${year}-12-01`), api.reportProducts(`${year}-01-01`, `${year}-12-31`)]),
    [year],
  );
  const [years, months, products] = data ?? [[], [], []] as [ReportYearlyRow[], ReportMonthlyRow[], ProductSalesRow[]];
  const total = years.find((y) => y.year === year);
  const options = [...new Set([thisYear, ...years.map((y) => y.year)])].sort((a, b) => b - a);
  return (
    <section>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="label">Año</label>
          <select className="input" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {options.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        <PdfButton disabled={!data} onClick={() => pdfYear(year, name, total, months, products)} />
      </div>
      <ErrorBox>{error}</ErrorBox>
      {!data ? <Spinner /> : (
        <>
          <Kpis t={total ?? emptyTotals()} />
          <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
            <PeriodTable title={`Meses de ${year}`} rows={months.map((m) => ({ key: m.month, label: MONTHS_ES[Number(m.month.slice(5, 7)) - 1], t: m }))} />
            <Products rows={products} />
          </div>
        </>
      )}
    </section>
  );
}

function PeriodTable({ title, rows }: { title: string; rows: { key: string; label: string; t: ReportTotals }[] }) {
  return (
    <div className="card overflow-x-auto">
      <h3 className="border-b border-line px-4 py-3 font-semibold">{title}</h3>
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase text-muted">
          <tr><th className="px-4 py-2" /><th className="text-right">Comandas</th><th className="text-right">Efectivo</th><th className="text-right">Datáfono</th><th className="text-right">T. online</th><th className="px-4 text-right">Total</th></tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.key}>
              <td className="px-4 py-2 capitalize">{r.label}</td>
              <td className="text-right tabular-nums">{r.t.orders_count}</td>
              <td className="text-right tabular-nums">{money(r.t.cash_cents)}</td>
              <td className="text-right tabular-nums">{money(r.t.terminal_cents ?? 0)}</td>
              <td className="text-right tabular-nums">{money(r.t.card_cents)}</td>
              <td className="px-4 text-right font-semibold tabular-nums">{money(r.t.total_cents)}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={6} className="px-4 py-8 text-center text-muted">Sin ventas en este periodo</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
