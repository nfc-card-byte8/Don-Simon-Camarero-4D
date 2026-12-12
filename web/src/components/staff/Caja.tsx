"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { friendlyError } from "@/lib/errors";
import { minutesAgo, money, time, todayISO } from "@/lib/format";
import type { Order, Settings } from "@/lib/types";
import { ErrorBox, Modal, PageHeader, Spinner, StatusChip, Toggle } from "@/components/ui";
import { isManager, useStaff } from "./StaffShell";
import { usePrinter } from "./Ticket";
import { audioUnlocked, onAudioState, paidChime, softChime, unlockAudio } from "@/lib/sound";
import { IS_DEMO } from "@/lib/config";
import { DemoSimulator } from "./DemoSimulator";

const madridDay = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date(iso));

function usePref(key: string, initial: boolean) {
  const [v, setV] = useState(initial);
  useEffect(() => {
    const s = localStorage.getItem(key);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- preferencia local
    if (s !== null) setV(s === "1");
  }, [key]);
  const set = (x: boolean) => {
    localStorage.setItem(key, x ? "1" : "0");
    setV(x);
  };
  return [v, set] as const;
}

export default function Caja() {
  const staff = useStaff();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState("");
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const [queue, setQueue] = useState(0);
  const [sound, setSound] = usePref("dsc-sound", true);
  const [autoPrint, setAutoPrint] = usePref("dsc-autoprint", false);
  const [cancelling, setCancelling] = useState<Order | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const printer = usePrinter(settings?.name);
  const printFn = printer.print;
  const printingRef = useRef(false);
  const soundRef = useRef(sound);
  useEffect(() => {
    soundRef.current = sound;
  }, [sound]);

  const load = useCallback(async () => {
    try {
      const since = new Date(Date.now() - 30 * 3600 * 1000).toISOString();
      const [active, recent, count] = await Promise.all([
        api.listOrders({ statuses: ["pending", "confirmed", "ready"] }),
        api.listOrders({ since, statuses: ["served", "cancelled"] }),
        api.pendingPrintCount(),
      ]);
      setOrders([...active, ...recent]);
      setQueue(count);
      setError("");
    } catch (e) {
      setError(friendlyError(e));
    }
  }, []);

  const printQueue = useCallback(async () => {
    if (printingRef.current) return;
    printingRef.current = true;
    try {
      const jobs = await api.claimPrintJobs(10);
      if (jobs.length) {
        let ok = true;
        try {
          await printFn(jobs.map((j) => ({ ticket: j.ticket, reprint: j.is_reprint })));
        } catch {
          ok = false;
        }
        await Promise.all(jobs.map((j) => api.completePrintJob(j.job_id, ok, ok ? undefined : "Error al imprimir desde el navegador")));
      }
      setQueue(await api.pendingPrintCount());
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      printingRef.current = false;
    }
  }, [printFn]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
    load();
    api.getSettings().then(setSettings).catch(() => {});
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = api.subscribeOrders((e) => {
      const isNewCash = e.type === "INSERT" && e.payment_method === "cash";
      const isPaidCard = e.type === "UPDATE" && e.status === "confirmed" && e.payment_method === "card";
      if (isNewCash || isPaidCard) {
        if (soundRef.current && isPaidCard) paidChime(); // el efectivo suena en bucle (ver abajo)
        setFlash((f) => new Set(f).add(e.id));
        setTimeout(() => setFlash((f) => { const n = new Set(f); n.delete(e.id); return n; }), 8000);
      }
      if (timer) clearTimeout(timer);
      timer = setTimeout(load, 250);
    });
    const poll = setInterval(load, 30000); // respaldo por si se pierde un evento
    return () => {
      unsub();
      clearInterval(poll);
      if (timer) clearTimeout(timer);
    };
  }, [load]);

  // Impresión automática: si hay comandas en cola, imprimirlas.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- la cola de impresión es un sistema externo
    if (autoPrint && queue > 0) printQueue();
  }, [autoPrint, queue, printQueue]);

  // Aviso en el título de la pestaña.
  const pendingCash = orders?.filter((o) => o.status === "pending" && o.payment_method === "cash") ?? [];
  useEffect(() => {
    document.title = pendingCash.length ? `(${pendingCash.length}) Caja · Don Simón` : "Caja · Don Simón";
  }, [pendingCash.length]);

  // Aviso de efectivo: campanita suave cada pocos segundos mientras haya
  // algún pedido en efectivo sin cobrar. Para sola al confirmar el cobro.
  const [audioOk, setAudioOk] = useState(true);
  useEffect(() => {
    const update = () => setAudioOk(audioUnlocked());
    const unlock = () => {
      unlockAudio();
      setTimeout(update, 50);
    };
    update();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    const off = onAudioState(update);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      off();
    };
  }, []);
  const ringing = sound && pendingCash.length > 0;
  useEffect(() => {
    if (!ringing || !audioOk) return;
    softChime();
    const id = setInterval(softChime, 4000);
    return () => clearInterval(id);
  }, [ringing, audioOk]);

  const groups = useMemo(() => {
    const xs = orders ?? [];
    const today = todayISO();
    return {
      cash: xs.filter((o) => o.status === "pending" && o.payment_method === "cash"),
      cardWaiting: xs.filter((o) => o.status === "pending" && o.payment_method === "card"),
      kitchen: xs.filter((o) => o.status === "confirmed"),
      ready: xs.filter((o) => o.status === "ready"),
      history: xs
        .filter((o) => (o.status === "served" || o.status === "cancelled") && (o.service_date ?? madridDay(o.created_at)) === today)
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    };
  }, [orders]);

  async function act(fn: () => Promise<void>, after?: () => Promise<void>) {
    try {
      await fn();
      await load();
      await after?.();
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  const sales = groups.history.filter((o) => o.status === "served").reduce((s, o) => s + o.total_cents, 0)
    + [...groups.kitchen, ...groups.ready].reduce((s, o) => s + o.total_cents, 0);

  return (
    <div>
      {printer.node}
      <PageHeader
        title="Caja"
        subtitle={<>Hoy: <strong>{money(sales)}</strong> cobrado</>}
        actions={
          <>
            <OrderingSwitch settings={settings} canEdit={isManager(staff.role)} onChange={setSettings} />
            <label className="btn-secondary cursor-pointer gap-2 py-1.5">
              <Toggle checked={sound} onChange={setSound} label="Sonido" /> Sonido
            </label>
            <label className="btn-secondary cursor-pointer gap-2 py-1.5" title="Con Chrome en modo --kiosk-printing imprime sin diálogo">
              <Toggle checked={autoPrint} onChange={setAutoPrint} label="Impresión automática" /> Auto-imprimir
            </label>
          </>
        }
      />
      <ErrorBox>{error}</ErrorBox>

      {sound && !audioOk && (
        <button onClick={unlockAudio} className="no-print mb-4 w-full rounded-2xl bg-warn-soft px-4 py-3 text-left font-semibold text-warn">
          🔇 Toca aquí para activar el sonido de avisos (el navegador lo bloquea hasta el primer toque).
        </button>
      )}
      {ringing && audioOk && (
        <div className="no-print mb-4 flex items-center gap-2 rounded-2xl bg-warn-soft px-4 py-3 text-warn">
          <span className="animate-pulse">🔔</span>
          <span className="font-semibold">
            {pendingCash.length === 1 ? "1 pedido en efectivo esperando cobro" : `${pendingCash.length} pedidos en efectivo esperando cobro`}
          </span>
          <span className="text-sm">· el aviso sonará hasta confirmar el cobro</span>
        </div>
      )}
      {IS_DEMO && <DemoSimulator />}

      {queue > 0 && !autoPrint && (
        <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-info-soft px-4 py-3 text-info">
          <span className="font-semibold">🖨️ {queue === 1 ? "1 comanda pendiente de imprimir" : `${queue} comandas pendientes de imprimir`}</span>
          <button className="btn-primary" onClick={printQueue} disabled={printer.printing}>Imprimir ahora</button>
        </div>
      )}

      {orders === null ? (
        <div className="flex justify-center py-20 text-muted"><Spinner /></div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <Column title="Por cobrar · efectivo" count={groups.cash.length} tone="warn">
            {groups.cash.map((o) => (
              <OrderCard key={o.id} o={o} flash={flash.has(o.id)}>
                <ConfirmButton label={`Cobrado ${money(o.total_cents)}`} onConfirm={() => act(() => api.confirmCash(o.id), printQueue)} />
                <button className="btn-ghost" onClick={() => setCancelling(o)}>Anular</button>
              </OrderCard>
            ))}
            {groups.cardWaiting.length > 0 && (
              <div className="pt-2">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Esperando pago con tarjeta</p>
                {groups.cardWaiting.map((o) => (
                  <OrderCard key={o.id} o={o} compact>
                    <button className="btn-ghost text-xs" onClick={() => setCancelling(o)}>Anular</button>
                  </OrderCard>
                ))}
              </div>
            )}
            {!groups.cash.length && !groups.cardWaiting.length && <Empty>Sin pedidos por cobrar</Empty>}
          </Column>

          <Column title="En cocina" count={groups.kitchen.length} tone="info">
            {groups.kitchen.map((o) => (
              <OrderCard key={o.id} o={o} flash={flash.has(o.id)}>
                <button className="btn-ok" onClick={() => act(() => api.setOrderStatus(o.id, "ready"))}>Cocina avisa: listo</button>
                <button className="btn-ghost" onClick={() => act(() => api.requestReprint(o.id), printQueue)}>Reimprimir</button>
              </OrderCard>
            ))}
            {!groups.kitchen.length && <Empty>Nada en cocina</Empty>}
          </Column>

          <Column title="Listo para llevar" count={groups.ready.length} tone="ok">
            {groups.ready.map((o) => (
              <OrderCard key={o.id} o={o}>
                <button className="btn-primary" onClick={() => act(() => api.setOrderStatus(o.id, "served"))}>Servido en mesa</button>
              </OrderCard>
            ))}
            {!groups.ready.length && <Empty>Nada esperando</Empty>}
          </Column>
        </div>
      )}

      <section className="no-print mt-8">
        <button className="btn-ghost -ml-2" onClick={() => setShowHistory((v) => !v)}>
          {showHistory ? "▾" : "▸"} Historial de hoy ({groups.history.length})
        </button>
        {showHistory && (
          <div className="card mt-2 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-muted">
                <tr><th className="p-3">Nº</th><th>Mesa</th><th>Hora</th><th>Pago</th><th>Estado</th><th className="text-right">Total</th><th /></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {groups.history.map((o) => (
                  <tr key={o.id}>
                    <td className="p-3 font-mono text-xs">{o.serial ?? "—"}</td>
                    <td>{o.table_number}</td>
                    <td>{time(o.confirmed_at ?? o.created_at)}</td>
                    <td>{o.payment_method === "cash" ? "Efectivo" : "Tarjeta"}</td>
                    <td><StatusChip status={o.status} /></td>
                    <td className="text-right font-semibold">{money(o.total_cents)}</td>
                    <td className="whitespace-nowrap p-2 text-right">
                      {o.serial && <Link href={`/panel/comanda/${o.id}`} className="btn-ghost px-2 py-1 text-xs">Ver comanda</Link>}
                      {isManager(staff.role) && o.status === "served" && (
                        <button className="btn-ghost px-2 py-1 text-xs text-red-700" onClick={() => setCancelling(o)}>Anular</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <CancelModal
        order={cancelling}
        onClose={() => setCancelling(null)}
        onConfirm={async (reason) => {
          const o = cancelling!;
          setCancelling(null);
          await act(() => api.cancelOrder(o.id, reason));
        }}
      />
    </div>
  );
}

function Column({ title, count, tone, children }: { title: string; count: number; tone: "warn" | "info" | "ok"; children: React.ReactNode }) {
  const dot = { warn: "bg-warn", info: "bg-info", ok: "bg-ok" }[tone];
  return (
    <section className="no-print rounded-3xl bg-black/[0.03] p-3">
      <h2 className="mb-3 flex items-center gap-2 px-1 font-semibold">
        <span className={`size-2.5 rounded-full ${dot}`} /> {title}
        <span className="ml-auto rounded-full bg-paper px-2 text-sm text-muted ring-1 ring-line">{count}</span>
      </h2>
      <div className="grid gap-3">{children}</div>
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-8 text-center text-sm text-muted">{children}</p>;
}

function OrderCard({ o, children, flash, compact }: { o: Order; children?: React.ReactNode; flash?: boolean; compact?: boolean }) {
  const mins = minutesAgo(o.confirmed_at ?? o.created_at);
  return (
    <article className={`card p-4 transition ${flash ? "ring-4 ring-brand/40" : ""} ${compact ? "opacity-75" : ""}`}>
      <header className="flex items-start justify-between gap-2">
        <div>
          <div className="font-display text-2xl font-semibold leading-none">Mesa {o.table_number}</div>
          {o.table_label && <div className="text-xs text-muted">{o.table_label}</div>}
        </div>
        <div className="text-right text-xs text-muted">
          <div>{time(o.created_at)} · <span className={mins >= 20 ? "font-semibold text-red-700" : ""}>hace {mins} min</span></div>
          {o.serial && <Link href={`/panel/comanda/${o.id}`} className="font-mono text-ink underline-offset-2 hover:underline">{o.serial}</Link>}
        </div>
      </header>
      {!compact && (
        <ul className="mt-3 space-y-1 text-sm">
          {o.items.map((i, k) => (
            <li key={k}>
              <strong>{i.quantity}×</strong> {i.product_name}
              {i.notes && <span className="block pl-5 text-xs text-warn">↳ {i.notes}</span>}
            </li>
          ))}
        </ul>
      )}
      {o.customer_note && !compact && <p className="mt-2 rounded-lg bg-warn-soft px-2 py-1 text-xs text-warn">📝 {o.customer_note}</p>}
      <div className="mt-3 flex items-center justify-between text-sm">
        <span className="chip bg-cream ring-1 ring-line">
          {o.payment_method === "cash" ? "💶 Efectivo" : o.status === "pending" ? "💳 Tarjeta · sin pagar" : "💳 Tarjeta · pagado"}
        </span>
        <strong>{money(o.total_cents)}</strong>
      </div>
      {children && <div className="mt-3 flex flex-wrap gap-2">{children}</div>}
    </article>
  );
}

/** Botón de dos toques para evitar cobros por error. */
function ConfirmButton({ label, onConfirm }: { label: string; onConfirm: () => Promise<void> }) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const id = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(id);
  }, [armed]);
  return (
    <button
      disabled={busy}
      className={`${armed ? "btn-primary" : "btn-ok"} flex-1`}
      onClick={async () => {
        if (!armed) return setArmed(true);
        setBusy(true);
        await onConfirm();
        setBusy(false);
        setArmed(false);
      }}
    >
      {busy ? <Spinner className="size-4" /> : armed ? "¿Confirmar cobro e imprimir?" : label}
    </button>
  );
}

function OrderingSwitch({ settings, canEdit, onChange }: { settings: Settings | null; canEdit: boolean; onChange: (s: Settings) => void }) {
  if (!settings) return null;
  const on = settings.ordering_enabled;
  return (
    <label className={`btn-secondary gap-2 py-1.5 ${canEdit ? "cursor-pointer" : ""}`} title={canEdit ? "" : "Sólo el dueño puede cambiarlo"}>
      <Toggle
        checked={on}
        disabled={!canEdit}
        label="Pedidos desde mesa"
        onChange={async (v) => {
          await api.updateSettings({ ordering_enabled: v });
          onChange({ ...settings, ordering_enabled: v });
        }}
      />
      Pedidos {on ? "abiertos" : "cerrados"}
    </label>
  );
}

function CancelModal({ order, onClose, onConfirm }: { order: Order | null; onClose: () => void; onConfirm: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState("");
  return (
    <Modal open={!!order} onClose={onClose} title={order ? `Anular pedido · Mesa ${order.table_number}` : ""}>
      {order && (
        <div className="space-y-3">
          <p className="text-sm text-muted">
            {order.status === "pending"
              ? "El pedido no se ha cobrado. Se anulará y no pasará a cocina."
              : `Pedido ya cobrado (${order.serial}). Conserva su número y queda como anulado en los informes.${order.payment_method === "card" ? " El reembolso de la tarjeta se hace aparte en Stripe." : ""}`}
          </p>
          <input className="input" placeholder="Motivo (opcional)" value={reason} onChange={(e) => setReason(e.target.value)} />
          <div className="flex justify-end gap-2">
            <button className="btn-ghost" onClick={onClose}>Volver</button>
            <button className="btn-danger" onClick={() => onConfirm(reason).then(() => setReason(""))}>Anular pedido</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
