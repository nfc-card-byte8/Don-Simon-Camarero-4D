"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import { friendlyError } from "@/lib/errors";
import { cleanName, money, parseEuros, placeWithName } from "@/lib/format";
import type { Category, Order, OrderChannel, Product, TableRow } from "@/lib/types";
import { ErrorBox, Spinner } from "@/components/ui";

/**
 * TPV táctil de la caja: el personal forma una comanda para quien no pide desde
 * el móvil (en barra, para llevar o sentado en una mesa) y la cobra en el acto,
 * en efectivo o con el datáfono del local. Al confirmar, la comanda se numera,
 * pasa a cocina y se imprime como cualquier otra.
 */

type Line = { product: Product; quantity: number; notes: string };
type Method = "cash" | "terminal";
type Step = { kind: "build" } | { kind: "pay"; method: Method } | { kind: "done"; order: Order; change: number | null };

export default function NuevoPedido({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (o: Order) => void }) {
  const [menu, setMenu] = useState<{ categories: Category[]; products: Product[] } | null>(null);
  const [tables, setTables] = useState<TableRow[]>([]);
  const [error, setError] = useState("");
  const [cat, setCat] = useState<string | "all">("all");
  const [search, setSearch] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [channel, setChannel] = useState<OrderChannel>("bar");
  const [tableId, setTableId] = useState<string | null>(null);
  const [step, setStep] = useState<Step>({ kind: "build" });
  const [showTicket, setShowTicket] = useState(false); // móvil: ver el ticket a pantalla completa

  // Carga la carta y las mesas al abrir (la carta puede haber cambiado: agotados, precios).
  useEffect(() => {
    if (!open) return;
    let cancel = false;
    Promise.all([api.getMenu(), api.listTables()]).then(
      ([m, t]) => {
        if (cancel) return;
        setMenu({ categories: m.categories, products: m.products.filter((p) => p.active) });
        setTables(t.filter((x) => x.active));
      },
      (e) => !cancel && setError(friendlyError(e)),
    );
    return () => {
      cancel = true;
    };
  }, [open]);

  // Bloquea el scroll de la caja por detrás y cierra con Escape (si no se está cobrando).
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  function reset() {
    setLines([]);
    setNote("");
    setCustomerName("");
    setNoteFor(null);
    setChannel("bar");
    setTableId(null);
    setSearch("");
    setCat("all");
    setStep({ kind: "build" });
    setShowTicket(false);
    setError("");
  }
  function close() {
    reset();
    onClose();
  }

  const total = lines.reduce((s, l) => s + l.product.price_cents * l.quantity, 0);
  const units = lines.reduce((s, l) => s + l.quantity, 0);
  const qtyOf = (id: string) => lines.filter((l) => l.product.id === id).reduce((s, l) => s + l.quantity, 0);
  const table = tables.find((t) => t.id === tableId) ?? null;
  const placeOk = channel !== "table" || !!table;

  const visible = useMemo(() => {
    if (!menu) return [];
    const q = norm(search.trim());
    return menu.products.filter((p) => (q ? norm(p.name_es).includes(q) : cat === "all" || p.category_id === cat));
  }, [menu, cat, search]);

  function add(p: Product) {
    if (!p.available) return;
    setLines((xs) => {
      const i = xs.findIndex((l) => l.product.id === p.id && !l.notes);
      if (i < 0) return [...xs, { product: p, quantity: 1, notes: "" }];
      return xs.map((l, k) => (k === i ? { ...l, quantity: Math.min(50, l.quantity + 1) } : l));
    });
  }
  function setQty(i: number, q: number) {
    setLines((xs) => (q <= 0 ? xs.filter((_, k) => k !== i) : xs.map((l, k) => (k === i ? { ...l, quantity: Math.min(50, q) } : l))));
  }

  async function submit(method: Method, tendered: number | null) {
    setError("");
    try {
      const order = await api.createCounterOrder({
        channel,
        table_id: channel === "table" ? tableId : null,
        method,
        items: lines.map((l) => ({ product_id: l.product.id, quantity: l.quantity, notes: l.notes })),
        note,
        customer_name: cleanName(customerName),
        tendered_cents: method === "cash" ? tendered : null,
      });
      setStep({ kind: "done", order, change: method === "cash" && tendered != null ? tendered - order.total_cents : null });
      onCreated(order);
    } catch (e) {
      setError(friendlyError(e));
      setStep({ kind: "build" });
    }
  }

  if (!open) return null;

  return (
    <div className="staff watermark-layer no-print fixed inset-0 z-50 flex flex-col bg-cream" role="dialog" aria-modal="true" aria-label="Nuevo pedido">
      {/* Cabecera */}
      <header className="flex items-center gap-3 border-b border-line bg-paper px-4 py-3 shadow-sm sm:px-6">
        <PlusBadge />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-2xl font-semibold leading-none sm:text-3xl">Nuevo pedido</h2>
          <p className="mt-1 truncate text-xs text-muted sm:text-sm">Para quien no pide desde el móvil · se cobra ahora y pasa a cocina</p>
        </div>
        <button className="btn-ghost text-base" onClick={close} aria-label="Cerrar sin guardar">
          ✕<span className="hidden sm:inline">Cerrar</span>
        </button>
      </header>

      {step.kind === "done" ? (
        <Done order={step.order} change={step.change} onAnother={reset} onClose={close} />
      ) : (
        <div className="grid min-h-0 flex-1 lg:grid-cols-[1fr_400px]">
          {/* ---------------- Carta ---------------- */}
          <section className={`flex min-h-0 min-w-0 flex-col ${showTicket ? "hidden lg:flex" : ""}`}>
            <div className="space-y-3 border-b border-line bg-paper px-4 pb-3 pt-3 sm:px-6">
              <div className="relative">
                <svg aria-hidden viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
                <input
                  className="input pl-10"
                  placeholder="Buscar producto (coca-cola, empanada…)"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Buscar producto"
                />
              </div>
              <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6" role="tablist" aria-label="Categorías">
                <CatPill active={cat === "all" && !search} onClick={() => { setCat("all"); setSearch(""); }}>Todo</CatPill>
                {menu?.categories.map((c) => (
                  <CatPill key={c.id} active={cat === c.id && !search} onClick={() => { setCat(c.id); setSearch(""); }}>{c.name_es}</CatPill>
                ))}
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
              {!menu ? (
                <div className="flex justify-center py-20 text-muted"><Spinner /></div>
              ) : visible.length === 0 ? (
                <p className="py-16 text-center text-muted">No hay productos que coincidan</p>
              ) : (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                  {visible.map((p) => (
                    <li key={p.id}>
                      <ProductTile p={p} qty={qtyOf(p.id)} onAdd={() => add(p)} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {/* Móvil: barra inferior con el total para ir al ticket */}
            <div className="border-t border-line bg-paper p-3 lg:hidden">
              <button className="btn-primary w-full justify-between py-3 text-base" disabled={!lines.length} onClick={() => setShowTicket(true)}>
                <span>Ver pedido · {units} {units === 1 ? "ud." : "uds."}</span>
                <span className="font-display text-xl font-bold tabular-nums">{money(total)}</span>
              </button>
            </div>
          </section>

          {/* ---------------- Ticket ---------------- */}
          <aside className={`min-h-0 flex-col border-l border-line bg-paper lg:flex ${showTicket ? "flex" : "hidden"}`}>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="px-5 pt-4">
                {showTicket && (
                  <button className="btn-ghost -ml-2 mb-2 px-2 text-sm lg:hidden" onClick={() => setShowTicket(false)}>‹ Seguir añadiendo</button>
                )}
                <p className="label">¿Dónde se toma?</p>
                <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Dónde se toma">
                  <PlaceOption on={channel === "bar"} onClick={() => setChannel("bar")} icon={<BarIcon />} label="Barra" />
                  <PlaceOption on={channel === "takeaway"} onClick={() => setChannel("takeaway")} icon={<BagIcon />} label="Para llevar" />
                  <PlaceOption on={channel === "table"} onClick={() => setChannel("table")} icon={<TableIcon />} label={table ? `Mesa ${table.number}` : "En mesa"} />
                </div>
                {channel === "table" && (
                  <div className="animate-ticket-in mt-3 rounded-2xl border border-line bg-cream p-3">
                    <p className="mb-2 text-xs font-semibold text-muted">{table ? `Se servirá en la mesa ${table.number}${table.label ? ` (${table.label})` : ""}` : "Elige la mesa donde se sienta"}</p>
                    <div className="grid grid-cols-8 gap-1.5">
                      {tables.map((t) => (
                        <button
                          key={t.id}
                          title={t.label ?? `Mesa ${t.number}`}
                          aria-pressed={t.id === tableId}
                          onClick={() => setTableId(t.id)}
                          className={`grid aspect-square place-items-center rounded-lg text-sm font-bold tabular-nums ring-1 transition ${t.id === tableId ? "bg-brand text-white ring-brand" : t.label ? "bg-ok-soft/70 text-ink ring-ok/30 hover:ring-ok" : "bg-paper text-ink ring-line hover:ring-brand/50"}`}
                        >
                          {t.number}
                        </button>
                      ))}
                    </div>
                    {tables.some((t) => t.label) && <p className="mt-2 text-[11px] text-muted">En verde: terraza</p>}
                  </div>
                )}
              </div>

              <div aria-hidden className="perforation mx-5 mt-4" />

              <div className="px-5 py-3">
                {lines.length === 0 ? (
                  <div className="py-10 text-center">
                    <p className="font-display text-xl font-semibold">Pedido vacío</p>
                    <p className="mt-1 text-sm text-muted">Toca los productos para añadirlos</p>
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {lines.map((l, i) => {
                      const key = `${l.product.id}-${i}`;
                      return (
                        <li key={key} className="animate-ticket-in rounded-xl border border-line bg-paper p-2.5">
                          <div className="flex items-center gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-semibold leading-tight">{l.product.name_es}</div>
                              <div className="text-xs tabular-nums text-muted">{money(l.product.price_cents)} / ud.</div>
                            </div>
                            <Stepper value={l.quantity} onChange={(q) => setQty(i, q)} />
                            <div className="w-16 text-right font-semibold tabular-nums">{money(l.product.price_cents * l.quantity)}</div>
                          </div>
                          {noteFor === key ? (
                            <input
                              autoFocus
                              className="input mt-2 py-1.5 text-sm"
                              maxLength={200}
                              placeholder="Ej.: sin azúcar, leche aparte…"
                              value={l.notes}
                              onChange={(e) => setLines((xs) => xs.map((x, k) => (k === i ? { ...x, notes: e.target.value } : x)))}
                              onBlur={() => setNoteFor(null)}
                              onKeyDown={(e) => e.key === "Enter" && setNoteFor(null)}
                            />
                          ) : (
                            <button className="mt-1 text-left text-xs font-medium text-brand hover:underline" onClick={() => setNoteFor(key)}>
                              {l.notes ? <span className="italic">“{l.notes}” · editar</span> : "+ Nota"}
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
                {lines.length > 0 && (
                  <textarea
                    className="input mt-3 min-h-0 resize-none py-2 text-sm"
                    rows={2}
                    maxLength={500}
                    placeholder="Nota para cocina (opcional)"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                )}
              </div>
            </div>

            {/* Total y cobro */}
            <div className="border-t border-line bg-cream px-5 pb-5 pt-3">
              <ErrorBox>{error}</ErrorBox>
              <div className="mb-3 mt-1 flex items-end justify-between">
                <span className="text-sm text-muted">Total · {units} {units === 1 ? "ud." : "uds."} · IVA incl.</span>
                <strong className="font-display text-4xl font-bold leading-none tabular-nums">{money(total)}</strong>
              </div>
              {!placeOk && lines.length > 0 && <p className="mb-2 text-center text-sm font-semibold text-warn">Elige la mesa antes de cobrar</p>}
              <div className="grid grid-cols-2 gap-2">
                <button className="btn-ok flex-col gap-0.5 py-3 text-base" disabled={!lines.length || !placeOk} onClick={() => setStep({ kind: "pay", method: "cash" })}>
                  <span className="flex items-center gap-2"><CashIcon /> Efectivo</span>
                </button>
                <button className="btn-primary flex-col gap-0.5 py-3 text-base" disabled={!lines.length || !placeOk} onClick={() => setStep({ kind: "pay", method: "terminal" })}>
                  <span className="flex items-center gap-2"><TerminalIcon /> Datáfono</span>
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {step.kind === "pay" && (
        <PayDialog
          method={step.method}
          total={total}
          place={placeWithName({ channel, table_number: table?.number ?? null, customer_name: cleanName(customerName) || null })}
          name={customerName}
          onName={setCustomerName}
          onBack={() => setStep({ kind: "build" })}
          onConfirm={(tendered) => submit(step.method, tendered)}
        />
      )}
    </div>
  );
}

const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

function CatPill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold ring-1 transition ${active ? "bg-ink text-white ring-ink" : "bg-paper text-ink ring-line hover:ring-brand/40"}`}
    >
      {children}
    </button>
  );
}

function ProductTile({ p, qty, onAdd }: { p: Product; qty: number; onAdd: () => void }) {
  const soldOut = !p.available;
  return (
    <button
      onClick={onAdd}
      disabled={soldOut}
      className={`group relative flex h-full w-full flex-col overflow-hidden rounded-2xl border bg-paper text-left shadow-[var(--shadow-ticket)] transition active:scale-[0.97] ${qty ? "border-brand ring-2 ring-brand/30" : "border-line hover:-translate-y-0.5 hover:border-brand/40"} disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0`}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-gold-soft/60">
        {p.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- imágenes de la carta / Storage
          <img src={p.image_url} alt="" loading="lazy" className="size-full object-cover transition duration-300 group-hover:scale-105" />
        ) : (
          <div className="grid size-full place-items-center font-display text-4xl font-bold text-ink/25">{p.name_es.slice(0, 1)}</div>
        )}
        {qty > 0 && (
          <span key={qty} className="animate-ticket-in absolute right-2 top-2 grid min-w-8 place-items-center rounded-full bg-brand px-2 py-1 text-sm font-bold tabular-nums text-white shadow">
            {qty}
          </span>
        )}
        {soldOut && <span className="absolute inset-x-0 bottom-0 bg-ink/80 py-1 text-center text-xs font-semibold uppercase tracking-wide text-white">Agotado</span>}
      </div>
      <div className="flex flex-1 flex-col justify-between gap-1 p-2.5">
        <span className="line-clamp-2 text-sm font-semibold leading-tight">{p.name_es}</span>
        <span className="font-display text-lg font-bold tabular-nums text-brand">{money(p.price_cents)}</span>
      </div>
    </button>
  );
}

function Stepper({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const btn = "grid size-9 place-items-center rounded-full text-lg font-bold ring-1 ring-line transition hover:bg-cream active:scale-90";
  return (
    <div className="flex items-center gap-1">
      <button className={btn} onClick={() => onChange(value - 1)} aria-label={value === 1 ? "Quitar" : "Uno menos"}>{value === 1 ? "🗑" : "−"}</button>
      <span className="w-6 text-center font-bold tabular-nums">{value}</span>
      <button className={btn} onClick={() => onChange(value + 1)} aria-label="Uno más" disabled={value >= 50}>+</button>
    </div>
  );
}

function PlaceOption({ on, onClick, icon, label }: { on: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={`flex flex-col items-center gap-1 rounded-2xl px-2 py-2.5 text-sm font-semibold ring-1 transition ${on ? "bg-brand-soft text-brand-dark ring-2 ring-brand" : "bg-paper text-ink ring-line hover:ring-brand/40"}`}
    >
      {icon}
      {label}
    </button>
  );
}

/** Paso de cobro: efectivo (entregado y cambio, opcional) o datáfono externo. */
function PayDialog({ method, total, place, name, onName, onBack, onConfirm }: { method: Method; total: number; place: string; name: string; onName: (v: string) => void; onBack: () => void; onConfirm: (tendered: number | null) => Promise<void> }) {
  const [given, setGiven] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const tendered = given.trim() ? parseEuros(given) : null;
  const tooLow = tendered != null && tendered < total;
  const invalid = given.trim() !== "" && tendered == null;
  const change = tendered != null && !tooLow ? tendered - total : null;
  // Billetes que tienen sentido para este total (el siguiente de cada uno por encima).
  const quick = [500, 1000, 2000, 5000].filter((b) => b > total).slice(0, 3);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onBack();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onBack]);

  async function go() {
    setBusy(true);
    await onConfirm(method === "cash" ? tendered : null);
    setBusy(false);
  }

  return (
    <div data-overlay className="fixed inset-0 z-[60] flex items-end justify-center bg-ink/40 sm:items-center" onClick={() => !busy && onBack()}>
      <div className="animate-ticket-in w-full max-w-md rounded-t-3xl bg-white [--color-paper:#fff] p-6 shadow-xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Cobrar">
        <div className="flex items-center gap-3">
          <span className={`grid size-12 place-items-center rounded-full ${method === "cash" ? "bg-ok-soft text-ok" : "bg-brand-soft text-brand"}`}>
            {method === "cash" ? <CashIcon big /> : <TerminalIcon big />}
          </span>
          <div>
            <h3 className="font-display text-2xl font-semibold leading-none">{method === "cash" ? "Cobro en efectivo" : "Cobro con datáfono"}</h3>
            <p className="mt-1 text-sm text-muted">{place}</p>
          </div>
        </div>

        <div className="my-5 rounded-2xl bg-cream px-4 py-3 text-center">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted">A cobrar</div>
          <div className="font-display text-5xl font-bold tabular-nums">{money(total)}</div>
        </div>

        <div className="mb-4">
          <label className="label" htmlFor="np-customer-name">Nombre del cliente <span className="font-normal normal-case">(opcional)</span></label>
          <input
            id="np-customer-name"
            className="input"
            placeholder="Ej.: Juan"
            autoComplete="off"
            autoCapitalize="words"
            maxLength={40}
            value={name}
            onChange={(e) => onName(e.target.value)}
          />
        </div>

        {method === "cash" ? (
          <div>
            <label className="label" htmlFor="entregado">Entrega el cliente (opcional)</label>
            <div className="flex flex-wrap gap-2">
              <button className={`rounded-full px-3 py-1.5 text-sm font-semibold ring-1 ${tendered === total ? "bg-ink text-white ring-ink" : "ring-line hover:bg-cream"}`} onClick={() => setGiven((total / 100).toFixed(2).replace(".", ","))}>Justo</button>
              {quick.map((b) => (
                <button key={b} className={`rounded-full px-3 py-1.5 text-sm font-semibold tabular-nums ring-1 ${tendered === b ? "bg-ink text-white ring-ink" : "ring-line hover:bg-cream"}`} onClick={() => setGiven(String(b / 100))}>{money(b)}</button>
              ))}
            </div>
            <input
              id="entregado"
              ref={inputRef}
              inputMode="decimal"
              className="input mt-2 text-lg tabular-nums"
              placeholder="Otro importe, p. ej. 20"
              value={given}
              onChange={(e) => setGiven(e.target.value)}
            />
            <div className="mt-3 flex min-h-12 items-center justify-between rounded-2xl px-4 py-2 ring-1 ring-line">
              <span className="text-sm font-semibold text-muted">Cambio</span>
              {invalid ? (
                <span className="text-sm text-red-700">Importe no válido</span>
              ) : tooLow ? (
                <span className="text-sm font-semibold text-red-700">Faltan {money(total - tendered!)}</span>
              ) : (
                <strong className="font-display text-3xl font-bold tabular-nums text-ok">{change == null ? "—" : money(change)}</strong>
              )}
            </div>
          </div>
        ) : (
          <ol className="space-y-2 text-[15px]">
            <li className="flex gap-3"><Num n={1} /> Marca <strong className="tabular-nums">{money(total)}</strong> en el datáfono y que el cliente pase la tarjeta o el móvil.</li>
            <li className="flex gap-3"><Num n={2} /> Espera a que salga <strong>APROBADA</strong> en el datáfono.</li>
            <li className="flex gap-3"><Num n={3} /> Confirma aquí: se numera la comanda y se imprime.</li>
          </ol>
        )}

        <div className="mt-6 flex gap-2">
          <button className="btn-ghost" onClick={onBack} disabled={busy}>Volver</button>
          <button
            className={`${method === "cash" ? "btn-ok" : "btn-primary"} flex-1 py-3 text-base`}
            disabled={busy || tooLow || invalid}
            onClick={go}
          >
            {busy ? <Spinner className="size-5" /> : method === "cash" ? "Cobrado · imprimir comanda" : "Pago aprobado · imprimir"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Num({ n }: { n: number }) {
  return <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-bold text-brand">{n}</span>;
}

function Done({ order, change, onAnother, onClose }: { order: Order; change: number | null; onAnother: () => void; onClose: () => void }) {
  return (
    <div data-overlay className="grid flex-1 place-items-center overflow-y-auto p-6">
      <div className="animate-ticket-in ticket-edge w-full max-w-sm rounded-t-3xl bg-white [--color-paper:#fff] px-6 pb-8 pt-7 text-center shadow-[var(--shadow-ticket)]">
        <span className="mx-auto grid size-16 place-items-center rounded-full bg-ok-soft text-ok">
          <svg aria-hidden viewBox="0 0 24 24" className="size-9" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
        </span>
        <h3 className="mt-4 font-display text-3xl font-semibold">Comanda enviada</h3>
        <p className="mt-1 font-semibold tabular-nums">{order.serial}</p>
        <p className="text-sm text-muted">
          {placeWithName(order, true)} · {order.payment_method === "cash" ? "Efectivo" : "Datáfono"} · {money(order.total_cents)}
        </p>
        {change != null && (
          <div className="mt-5 rounded-2xl bg-ok-soft px-4 py-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-ok">Cambio a devolver</div>
            <div className="font-display text-5xl font-bold tabular-nums text-ok">{money(change)}</div>
          </div>
        )}
        <p className="mt-4 text-sm text-muted">Ya está en «En cocina» y en la cola de impresión.</p>
        <div className="mt-6 grid gap-2">
          <button className="btn-primary py-3 text-base" onClick={onAnother} autoFocus>+ Otro pedido</button>
          <button className="btn-ghost" onClick={onClose}>Volver a la caja</button>
        </div>
      </div>
    </div>
  );
}

// ---------------- Iconos ----------------
function PlusBadge() {
  return (
    <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-brand text-white shadow-sm">
      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
    </span>
  );
}
export function CashIcon({ big }: { big?: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={big ? "size-6" : "size-5"} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6 12h.01M18 12h.01" /></svg>
  );
}
export function TerminalIcon({ big }: { big?: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={big ? "size-6" : "size-5"} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="2" width="14" height="20" rx="2.5" /><rect x="8" y="5" width="8" height="5" rx="1" /><path d="M8.5 14h.01M12 14h.01M15.5 14h.01M8.5 17.5h.01M12 17.5h.01M15.5 17.5h.01" /></svg>
  );
}
function BarIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M7 3h10l-1 7a4 4 0 0 1-8 0z" /><path d="M12 14v6M8 21h8" /></svg>
  );
}
function BagIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M5 8h14l-1 12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></svg>
  );
}
function TableIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9h18M5 9v11M19 9v11M8 9l1-4h6l1 4" /></svg>
  );
}
