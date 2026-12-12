"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { resetDemo } from "@/lib/api-demo";
import { CARD_ENABLED, IS_DEMO, PAYMENTS_URL, SITE_URL, STRIPE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/config";
import { friendlyError } from "@/lib/errors";
import { dateTime, minutesAgo, money } from "@/lib/format";
import type { Order, PrintJob } from "@/lib/types";
import { ErrorBox, PageHeader, Spinner, StatusChip } from "@/components/ui";
import { SettingsForm } from "./Ajustes";

const JOB_ES: Record<PrintJob["status"], string> = { pending: "En cola", printing: "Imprimiendo", printed: "Impresa", failed: "Fallida" };

export default function Sistema() {
  const [jobs, setJobs] = useState<PrintJob[] | null>(null);
  const [pending, setPending] = useState<Order[]>([]);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [j, p] = await Promise.all([api.listPrintJobs(30), api.listOrders({ statuses: ["pending"] })]);
      setJobs(j);
      setPending(p);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
    load();
  }, [load]);

  const checks: [string, boolean, string][] = [
    ["Supabase", !IS_DEMO, IS_DEMO ? "Sin configurar: la app está en modo demo" : SUPABASE_URL],
    ["Pagos con tarjeta (Stripe)", !!STRIPE_PUBLISHABLE_KEY, STRIPE_PUBLISHABLE_KEY ? `${STRIPE_PUBLISHABLE_KEY.slice(0, 12)}… → ${PAYMENTS_URL}` : CARD_ENABLED ? "Simulado (demo)" : "Sin clave pública: sólo efectivo"],
    ["Dominio de los QR", !!SITE_URL, SITE_URL || "No fijado: se usa el dominio actual del navegador"],
  ];

  return (
    <div>
      <PageHeader title="Administración · Sistema" actions={<button className="btn-secondary" onClick={load}>Actualizar</button>} />
      <ErrorBox>{error}</ErrorBox>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card h-fit p-4">
          <h2 className="mb-3 font-semibold">Configuración</h2>
          <ul className="space-y-2 text-sm">
            {checks.map(([l, ok, d]) => (
              <li key={l} className="flex gap-2">
                <span>{ok ? "✅" : "⚠️"}</span>
                <span><strong>{l}</strong><br /><span className="break-all text-muted">{d}</span></span>
              </li>
            ))}
          </ul>
          {IS_DEMO && (
            <button className="btn-danger mt-4" onClick={() => { if (confirm("¿Borrar los datos de la demo y empezar de cero?")) { resetDemo(); location.reload(); } }}>
              Reiniciar datos de la demo
            </button>
          )}
        </section>

        <SettingsForm advanced />

        <section className="card overflow-x-auto">
          <h2 className="border-b border-line px-4 py-3 font-semibold">Pedidos sin cobrar ({pending.length})</h2>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-line">
              {pending.map((o) => (
                <tr key={o.id}>
                  <td className="px-4 py-2">Mesa {o.table_number}</td>
                  <td>{o.payment_method === "cash" ? "Efectivo" : "Tarjeta"}</td>
                  <td className={minutesAgo(o.created_at) > 30 ? "text-red-700" : "text-muted"}>hace {minutesAgo(o.created_at)} min</td>
                  <td><StatusChip status={o.status} /></td>
                  <td className="px-4 text-right">{money(o.total_cents)}</td>
                </tr>
              ))}
              {!pending.length && <tr><td className="px-4 py-6 text-center text-muted">Ninguno</td></tr>}
            </tbody>
          </table>
          <p className="px-4 py-3 text-xs text-muted">Los pedidos con tarjeta sin pagar se anulan solos (pg_cron, ver docs/database.md).</p>
        </section>

        <section className="card overflow-x-auto">
          <h2 className="border-b border-line px-4 py-3 font-semibold">Cola de impresión (últimos 30)</h2>
          {!jobs ? <div className="p-4"><Spinner /></div> : (
            <table className="w-full text-sm">
              <tbody className="divide-y divide-line">
                {jobs.map((j) => (
                  <tr key={j.id}>
                    <td className="px-4 py-2">{dateTime(j.created_at)}</td>
                    <td>{JOB_ES[j.status]}{j.is_reprint ? " · reimpresión" : ""}</td>
                    <td className="text-muted">{j.attempts} intento(s)</td>
                    <td className="px-4 text-xs text-red-700">{j.last_error}</td>
                  </tr>
                ))}
                {!jobs.length && <tr><td className="px-4 py-6 text-center text-muted">Vacía</td></tr>}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
