"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { friendlyError } from "@/lib/errors";
import { cleanName, methodLabel, minutesAgo, money, placeBadge, placeLabel, placeWithName, time, todayISO } from "@/lib/format";
import type { Order, Settings } from "@/lib/types";
import { ErrorBox, Modal, Spinner, StatusChip, Toggle } from "@/components/ui";
import { isManager, useStaff } from "./StaffShell";
import { usePrinter } from "./Ticket";
import NuevoPedido, { TerminalIcon } from "./NuevoPedido";
import { audioUnlocked, onAudioState, paidChime, softChime, unlockAudio } from "@/lib/sound";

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
  const [newOrder, setNewOrder] = useState(false);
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
      const isNewCash = e.type === "INSERT" && e.payment_method === "cash" && e.status !== "confirmed";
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

  // Cobrado hoy = servidos de hoy + lo que ya está en cocina o listo (ya pagado).
  const paidToday = [...groups.history.filter((o) => o.status === "served"), ...groups.kitchen, ...groups.ready];
  const sales = paidToday.reduce((s, o) => s + o.total_cents, 0);
  const avgTicket = paidToday.length ? Math.round(sales / paidToday.length) : 0;

  return (
    <div>
      {printer.node}
      <div className="no-print mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-5xl font-semibold leading-none tracking-tight">Caja</h1>
          <p className="mt-2 text-base text-ink/80">
            Hoy: <strong className="font-display text-2xl font-bold text-brand tabular-nums">{money(sales)}</strong> cobrado
          </p>
          <p className="text-sm text-muted">
            {paidToday.length === 1 ? "1 pedido hoy" : `${paidToday.length} pedidos hoy`}
            {paidToday.length > 0 && <> · Ticket medio: <span className="tabular-nums">{money(avgTicket)}</span></>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
            <button
              className="btn-primary order-first gap-2 rounded-full px-5 py-2.5 text-base shadow-md sm:order-last"
              onClick={() => setNewOrder(true)}
              title="Para quien pide en la barra, se lo lleva o se sienta sin usar el móvil"
            >
              <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
              Nuevo pedido
            </button>
            <OrderingSwitch settings={settings} canEdit={isManager(staff.role)} onChange={setSettings} />
            <label className={`${PILL} cursor-pointer`}>
              <Toggle checked={sound} onChange={setSound} label="Sonido" /> Sonido
            </label>
            <label className={`${PILL} cursor-pointer`} title="Con Chrome en modo --kiosk-printing imprime sin diálogo">
              <Toggle checked={autoPrint} onChange={setAutoPrint} label="Impresión automática" /> Auto-imprimir
            </label>
        </div>
      </div>
      <ErrorBox>{error}</ErrorBox>

      {sound && !audioOk && (
        <button onClick={unlockAudio} className="no-print mb-4 w-full rounded-2xl border border-gold/40 bg-gold-soft px-4 py-3 text-left font-semibold text-warn shadow-sm transition hover:brightness-[1.02]">
          🔇 Toca aquí para activar el sonido de avisos (el navegador lo bloquea hasta el primer toque).
        </button>
      )}
      {ringing && audioOk && (
        <div className="no-print animate-ticket-in mb-4 flex items-center gap-2 rounded-2xl border border-gold/40 bg-gold-soft px-4 py-3 text-warn shadow-sm">
          <span className="animate-pulse">🔔</span>
          <span className="font-semibold">
            {pendingCash.length === 1 ? "1 pedido en efectivo esperando cobro" : `${pendingCash.length} pedidos en efectivo esperando cobro`}
          </span>
          <span className="text-sm">· el aviso sonará hasta confirmar el cobro</span>
        </div>
      )}

      {queue > 0 && !autoPrint && (
        <div className="no-print animate-ticket-in mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-paper px-4 py-3 text-ink shadow-sm">
          <span className="font-semibold">🖨️ {queue === 1 ? "1 comanda pendiente de imprimir" : `${queue} comandas pendientes de imprimir`}</span>
          <button className="btn-primary" onClick={printQueue} disabled={printer.printing}>Imprimir ahora</button>
        </div>
      )}

      {orders === null ? (
        <div className="flex justify-center py-20 text-muted"><Spinner /></div>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-3">
          <Column title="Por cobrar · efectivo" count={groups.cash.length} tone="cash">
            {groups.cash.map((o) => (
              <OrderCard key={o.id} o={o} tone="cash" flash={flash.has(o.id)}>
                <CashConfirm o={o} onConfirm={(name) => act(() => api.confirmCash(o.id, name), printQueue)} onCancel={() => setCancelling(o)} />
              </OrderCard>
            ))}
            {groups.cardWaiting.length > 0 && (
              <div className="pt-2">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Esperando pago con tarjeta</p>
                {groups.cardWaiting.map((o) => (
                  <OrderCard key={o.id} o={o} tone="cash" compact>
                    <button className="btn-ghost text-xs" onClick={() => setCancelling(o)}>Anular</button>
                  </OrderCard>
                ))}
              </div>
            )}
            {!groups.cash.length && !groups.cardWaiting.length && (
              <Empty icon={<CashArt />} title="Sin pedidos por cobrar" hint="Aquí aparecen los pedidos que se pagan en efectivo" />
            )}
          </Column>

          <Column title="En cocina" count={groups.kitchen.length} tone="kitchen">
            {groups.kitchen.map((o) => (
              <OrderCard key={o.id} o={o} tone="kitchen" flash={flash.has(o.id)}>
                <button className="btn-ok" onClick={() => act(() => api.setOrderStatus(o.id, "ready"))}>Cocina avisa: listo</button>
                <button className="btn-ghost" onClick={() => act(() => api.requestReprint(o.id), printQueue)}>Reimprimir</button>
              </OrderCard>
            ))}
            {!groups.kitchen.length && (
              <Empty icon={<KitchenArt />} title="Nada en cocina" hint="Los pedidos cobrados pasan aquí mientras se preparan" />
            )}
          </Column>

          <Column title="Listo para llevar" count={groups.ready.length} tone="ready">
            {groups.ready.map((o) => (
              <OrderCard key={o.id} o={o} tone="ready">
                <button className="btn-primary" onClick={() => act(() => api.setOrderStatus(o.id, "served"))}>
                  {o.channel === "takeaway" ? "Entregado al cliente" : o.channel === "bar" ? "Servido en barra" : "Servido en mesa"}
                </button>
              </OrderCard>
            ))}
            {!groups.ready.length && (
              <Empty icon={<ReadyArt />} title="Nada esperando" hint="Cuando cocina avise, el pedido aparece aquí para llevarlo" />
            )}
          </Column>
        </div>
      )}

      <section className="no-print mt-8 overflow-hidden rounded-2xl border border-line bg-paper shadow-[var(--shadow-ticket)]">
        <button
          className="group flex w-full items-center gap-2.5 px-5 py-3.5 text-left font-semibold transition hover:bg-gold-soft/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
          aria-expanded={showHistory}
          onClick={() => setShowHistory((v) => !v)}
        >
          <HistoryIcon /> Historial de hoy
          <span className="rounded-full bg-cream px-2 py-0.5 text-xs font-bold tabular-nums text-muted ring-1 ring-line">{groups.history.length}</span>
          <svg aria-hidden viewBox="0 0 24 24" className={`ml-auto size-4 text-muted transition-transform duration-300 ${showHistory ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
        </button>
        <div className={`grid transition-[grid-template-rows] duration-300 ease-out ${showHistory ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
          <ul className="divide-y divide-line overflow-hidden border-t border-line" inert={!showHistory}>
            {groups.history.length === 0 && <li className="px-5 py-6 text-center text-sm text-muted">Todavía no hay pedidos cerrados hoy</li>}
            {groups.history.map((o) => (
              <li key={o.id} className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm transition hover:bg-cream ${o.status === "cancelled" ? "text-muted" : ""}`}>
                <span aria-hidden className={`grid size-9 shrink-0 place-items-center rounded-full font-display text-lg font-bold ${o.status === "cancelled" ? "bg-black/5" : "bg-gold-soft text-ink"}`}>
                  {placeBadge(o)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">
                    Pedido <span className="tabular-nums">{o.serial ?? "sin número"}</span>
                    {o.status === "cancelled" && <span className="ml-2"><StatusChip status="cancelled" label="Anulado" /></span>}
                  </div>
                  <div className="text-xs text-muted">
                    {placeWithName(o, true)} · {methodLabel(o.payment_method)}{o.created_by ? " · pedido en caja" : ""}
                  </div>
                </div>
                <span className="flex gap-1">
                  {o.serial && <Link href={`/panel/comanda/${o.id}`} className="btn-ghost px-2 py-1 text-xs">Ver comanda</Link>}
                  {isManager(staff.role) && o.status === "served" && (
                    <button className="btn-ghost px-2 py-1 text-xs text-red-700" onClick={() => setCancelling(o)}>Anular</button>
                  )}
                </span>
                <span className={`rounded-full px-3 py-1 text-sm font-semibold tabular-nums ${o.status === "cancelled" ? "bg-black/5 line-through" : "bg-brand-soft text-brand-dark"}`}>{money(o.total_cents)}</span>
                <span className="w-12 text-right tabular-nums text-muted">{time(o.confirmed_at ?? o.created_at)}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <NuevoPedido
        open={newOrder}
        onClose={() => setNewOrder(false)}
        onCreated={(o) => {
          setFlash((f) => new Set(f).add(o.id));
          setTimeout(() => setFlash((f) => { const n = new Set(f); n.delete(o.id); return n; }), 8000);
          load().then(printQueue);
        }}
      />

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

const PILL = "inline-flex items-center gap-2.5 rounded-full border border-line bg-paper py-1.5 pl-1.5 pr-4 text-sm font-medium shadow-sm transition hover:border-brand/30 hover:shadow focus-within:ring-2 focus-within:ring-brand/30";

type Tone = "cash" | "kitchen" | "ready";
const TONES: Record<Tone, { dot: string; pill: string; badge: string; band: string }> = {
  cash: { dot: "bg-gold", pill: "bg-gold-soft text-warn", badge: "bg-gold-soft text-ink ring-gold/50", band: "from-gold/70" },
  kitchen: { dot: "bg-ember", pill: "bg-ember-soft text-ember", badge: "bg-ember-soft text-ink ring-ember/40", band: "from-ember/70" },
  ready: { dot: "bg-ok", pill: "bg-ok-soft text-ok", badge: "bg-ok-soft text-ink ring-ok/40", band: "from-ok/70" },
};

function Column({ title, count, tone, children }: { title: string; count: number; tone: Tone; children: React.ReactNode }) {
  const t = TONES[tone];
  return (
    <section className="no-print relative overflow-hidden rounded-3xl border border-line bg-paper shadow-[var(--shadow-ticket)]">
      <div aria-hidden className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${t.band} to-transparent`} />
      <h2 className="flex items-center gap-2.5 px-5 pb-3 pt-4 text-[15px] font-semibold">
        <span className={`relative flex size-2.5`}>
          {count > 0 && tone === "cash" && <span className={`absolute inline-flex size-full animate-ping rounded-full opacity-60 motion-reduce:animate-none ${t.dot}`} />}
          <span className={`relative inline-flex size-2.5 rounded-full ${t.dot}`} />
        </span>
        {title}
        <span key={count} className={`animate-ticket-in ml-auto min-w-8 rounded-full px-2.5 py-0.5 text-center text-sm font-bold tabular-nums ${t.pill}`}>{count}</span>
      </h2>
      <div className="grid min-h-64 content-start gap-4 border-t border-line bg-[#f7ecd8]/35 p-4">{children}</div>
    </section>
  );
}

function Empty({ icon, title, hint }: { icon: React.ReactNode; title: string; hint: string }) {
  return (
    <div className="flex flex-col items-center px-6 py-8 text-center">
      <div className="animate-float-soft mb-4">{icon}</div>
      <p className="font-display text-xl font-semibold">{title}</p>
      <p className="mt-1 max-w-60 text-sm leading-snug text-muted">{hint}</p>
    </div>
  );
}

// Ilustraciones de los estados vacíos, con la paleta de la carta (dorado empanada, melocotón, crema).
const INK = "#3b2417";
function CashArt() {
  return (
    <svg aria-hidden viewBox="0 0 120 96" className="h-24 w-28">
      <ellipse cx="60" cy="86" rx="44" ry="6" fill="#3b2417" opacity=".07" />
      <rect x="22" y="22" width="70" height="40" rx="6" fill="#e1efdf" stroke={INK} strokeWidth="2" transform="rotate(-8 57 42)" />
      <rect x="28" y="30" width="70" height="40" rx="6" fill="#fffdf8" stroke={INK} strokeWidth="2" />
      <circle cx="63" cy="50" r="9" fill="#f8c9a4" stroke={INK} strokeWidth="2" />
      <path d="M63 45v10M60 47.5h5a2 2 0 0 1 0 4h-4a2 2 0 0 0 0 4h5" stroke={INK} strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <path d="M36 38h8M82 62h8" stroke={INK} strokeWidth="2" strokeLinecap="round" />
      <g stroke={INK} strokeWidth="2">
        <ellipse cx="94" cy="78" rx="12" ry="4.5" fill="#e9a62a" />
        <path d="M82 72v6M106 72v6" />
        <ellipse cx="94" cy="72" rx="12" ry="4.5" fill="#fbdd8b" />
        <ellipse cx="20" cy="80" rx="10" ry="4" fill="#fbdd8b" />
      </g>
    </svg>
  );
}
function KitchenArt() {
  return (
    <svg aria-hidden viewBox="0 0 120 96" className="h-24 w-28">
      <ellipse cx="60" cy="88" rx="42" ry="5" fill="#3b2417" opacity=".07" />
      <g stroke={INK} strokeWidth="2" strokeLinecap="round" fill="none">
        <path className="steam" d="M46 30c-4-5 4-8 0-13" />
        <path className="steam steam-2" d="M60 28c-4-5 4-8 0-13" />
        <path className="steam steam-3" d="M74 30c-4-5 4-8 0-13" />
      </g>
      <path d="M26 44h68v22a16 16 0 0 1-16 16H42a16 16 0 0 1-16-16z" fill="#f2b0a6" stroke={INK} strokeWidth="2" />
      <path d="M26 54h68" stroke={INK} strokeWidth="2" opacity=".25" />
      <rect x="22" y="38" width="76" height="8" rx="4" fill="#fffdf8" stroke={INK} strokeWidth="2" />
      <path d="M94 58h14M12 58h14" stroke={INK} strokeWidth="3" strokeLinecap="round" />
      <circle cx="60" cy="35" r="3.5" fill="#fbdd8b" stroke={INK} strokeWidth="2" />
    </svg>
  );
}
function ReadyArt() {
  return (
    <svg aria-hidden viewBox="0 0 120 96" className="h-24 w-28">
      <ellipse cx="60" cy="72" rx="50" ry="14" fill="#fffdf8" stroke={INK} strokeWidth="2" />
      <ellipse cx="60" cy="70" rx="36" ry="8" fill="none" stroke={INK} strokeWidth="1.5" opacity=".25" />
      <Empanada x={30} y={66} r={20} rot={-6} />
      <Empanada x={62} y={64} r={22} rot={8} />
      <path d="M100 22l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM18 30l1.5 3.5 3.5 1.5-3.5 1.5L18 40l-1.5-3.5-3.5-1.5 3.5-1.5z" fill="#e9a62a" />
    </svg>
  );
}
/** Media luna con repulgue, como la del logo. */
function Empanada({ x, y, r, rot }: { x: number; y: number; r: number; rot: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot})`}>
      <path d={`M0 0a${r} ${r} 0 0 1 ${2 * r} 0z`} fill="#fbdd8b" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      <path d={`M${r * 0.22} -1a${r * 0.78} ${r * 0.78} 0 0 1 ${r * 1.56} 0`} fill="none" stroke="#e9a62a" strokeWidth="1.5" />
      <path d={`M0 0a${r} ${r} 0 0 1 ${2 * r} 0`} fill="none" stroke="#e9a62a" strokeWidth="4" strokeDasharray="0.1 5" strokeLinecap="round" />
    </g>
  );
}
function HistoryIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-[18px] text-brand" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

/** Minutos que lleva esperando, con color según la espera. Se actualiza cada 30 s. */
function WaitTimer({ since }: { since: string }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 30000);
    return () => clearInterval(id);
  }, []);
  const mins = minutesAgo(since);
  const style = mins >= 20 ? "bg-red-100 text-red-700 ring-red-200" : mins >= 10 ? "bg-gold-soft text-warn ring-gold/40" : "bg-cream text-muted ring-line";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ring-1 ${style}`} title={`Desde las ${time(since)}`}>
      <svg aria-hidden viewBox="0 0 24 24" className={`size-3.5 ${mins >= 20 ? "animate-pulse" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2 2M10 2h4" /></svg>
      {mins < 1 ? "ahora" : `${mins} min`}
    </span>
  );
}

function OrderCard({ o, tone, children, flash, compact }: { o: Order; tone: Tone; children?: React.ReactNode; flash?: boolean; compact?: boolean }) {
  const t = TONES[tone];
  const units = o.items.reduce((s, i) => s + i.quantity, 0);
  return (
    <article
      className={`ticket-edge group rounded-t-2xl bg-paper shadow-[var(--shadow-ticket)] transition duration-300 hover:-translate-y-0.5 ${flash ? "animate-ticket-glow" : "animate-ticket-in"} ${compact ? "opacity-80" : ""}`}
    >
      <header className="flex items-center gap-3 px-4 pt-4">
        <span className={`grid size-12 shrink-0 place-items-center rounded-full font-display text-2xl font-bold leading-none ring-2 ${t.badge}`} aria-hidden>
          {placeBadge(o)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-display text-2xl font-semibold leading-none" title={placeWithName(o)}>
            {placeLabel(o)}
            {o.customer_name && <span className="text-brand"> · {o.customer_name}</span>}
          </div>
          <div className="mt-1 truncate text-xs text-muted">
            {o.created_by ? "Pedido en caja · " : ""}{o.channel === "table" && o.table_label ? `${o.table_label} · ` : ""}{time(o.created_at)}
            {o.serial && (
              <> · <Link href={`/panel/comanda/${o.id}`} className="font-medium tabular-nums text-ink underline-offset-2 hover:underline">{o.serial}</Link></>
            )}
          </div>
        </div>
        <WaitTimer since={o.confirmed_at ?? o.created_at} />
      </header>
      {!compact && (
        <>
          <div aria-hidden className="perforation mx-4 mt-3" />
          <ul className="space-y-1.5 px-4 pt-3 text-[15px]">
            {o.items.map((i, k) => (
              <li key={k} className="flex gap-2.5">
                <span className="mt-0.5 grid h-5 min-w-6 place-items-center rounded-md bg-cream px-1 text-xs font-bold tabular-nums ring-1 ring-line">{i.quantity}</span>
                <span className="min-w-0">
                  {i.product_name}
                  {i.notes && <span className="block text-xs italic text-brand">{i.notes}</span>}
                </span>
              </li>
            ))}
          </ul>
          {o.customer_note && <p className="mx-4 mt-3 rounded-lg border border-gold/40 bg-gold-soft px-2.5 py-1.5 text-xs text-warn">Nota del cliente: {o.customer_note}</p>}
          <div aria-hidden className="perforation mx-4 mt-3" />
        </>
      )}
      <div className="flex items-center justify-between gap-2 px-4 pt-3 text-sm">
        <span className="inline-flex items-center gap-1.5 text-muted">
          {o.payment_method === "cash" ? <CashIcon /> : o.payment_method === "terminal" ? <TerminalIcon /> : <CardIcon />}
          {o.payment_method === "cash" ? "Efectivo" : o.payment_method === "terminal" ? "Datáfono" : o.status === "pending" ? "Tarjeta, sin pagar" : "Tarjeta, pagado"}
          {!compact && <span className="text-xs">({units} {units === 1 ? "ud." : "uds."})</span>}
        </span>
        <strong className="font-display text-2xl font-bold tabular-nums">{money(o.total_cents)}</strong>
      </div>
      <div className={`flex flex-wrap gap-2 px-4 pb-4 ${children ? "pt-3" : ""}`}>{children}</div>
    </article>
  );
}

function CashIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6 12h.01M18 12h.01" /></svg>
  );
}
function CardIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20M6 15h4" /></svg>
  );
}

/**
 * Cobro en efectivo: la caja confirma o escribe el nombre del cliente
 * (obligatorio en pedidos de mesa; si el comensal ya lo puso, viene relleno).
 */
function CashConfirm({ o, onConfirm, onCancel }: { o: Order; onConfirm: (name: string) => Promise<void>; onCancel: () => void }) {
  const [name, setName] = useState(o.customer_name ?? "");
  const [nudge, setNudge] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const required = (o.channel ?? "table") === "table";
  const missing = required && !cleanName(name);
  return (
    <div className="w-full space-y-2">
      <div>
        <label htmlFor={`name-${o.id}`} className="sr-only">Nombre del cliente</label>
        <input
          ref={input}
          id={`name-${o.id}`}
          className={`input py-2 text-sm ${nudge && missing ? "border-brand ring-2 ring-brand/25" : ""}`}
          placeholder={required ? "Nombre del cliente" : "Nombre del cliente (opcional)"}
          autoComplete="off"
          autoCapitalize="words"
          maxLength={40}
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={nudge && missing}
        />
        {nudge && missing && <p className="mt-1 text-xs font-semibold text-brand">Pregunta el nombre al cliente para cobrar</p>}
      </div>
      <div className="flex gap-2">
        <ConfirmButton
          label={`Cobrado ${money(o.total_cents)}`}
          blocked={missing}
          onBlocked={() => { setNudge(true); input.current?.focus(); }}
          onConfirm={() => onConfirm(cleanName(name))}
        />
        <button className="btn-ghost" onClick={onCancel}>Anular</button>
      </div>
    </div>
  );
}

/** Botón de dos toques para evitar cobros por error. */
function ConfirmButton({ label, onConfirm, blocked, onBlocked }: { label: string; onConfirm: () => Promise<void>; blocked?: boolean; onBlocked?: () => void }) {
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
        if (blocked) return onBlocked?.();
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
    <label className={`${PILL} ${canEdit ? "cursor-pointer" : ""}`} title={canEdit ? "" : "Sólo el administrador puede cambiarlo"}>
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
    <Modal open={!!order} onClose={onClose} title={order ? `Anular pedido · ${placeWithName(order)}` : ""}>
      {order && (
        <div className="space-y-3">
          <p className="text-sm text-muted">
            {order.status === "pending"
              ? "El pedido no se ha cobrado. Se anulará y no pasará a cocina."
              : `Pedido ya cobrado (${order.serial}). Conserva su número y queda como anulado en los informes.${order.payment_method === "card" ? " El reembolso de la tarjeta se hace aparte en Stripe." : order.payment_method === "terminal" ? " La devolución se hace aparte en el datáfono." : ""}`}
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
