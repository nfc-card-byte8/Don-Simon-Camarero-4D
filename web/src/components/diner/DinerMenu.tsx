"use client";
import { use, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { CARD_ENABLED } from "@/lib/config";
import { friendlyError } from "@/lib/errors";
import { cleanName, money } from "@/lib/format";
import { pick, useLang, type Lang, type Dict } from "@/lib/i18n";
import { getMyOrders, rememberOrder, useCart } from "@/lib/diner-store";
import type { Allergen, Menu, PaymentMethod, Product, TableInfo } from "@/lib/types";
import { ErrorBox, Loading, Modal, Spinner } from "@/components/ui";
import { LangSwitch } from "./LangSwitch";

const NAME_KEY = "dsc-diner-name";

export default function DinerMenu({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const router = useRouter();
  const { lang, setLang, t } = useLang();
  const cart = useCart(token);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [table, setTable] = useState<TableInfo | null | undefined>(undefined);
  const [loadError, setLoadError] = useState("");
  const [cartOpen, setCartOpen] = useState(false);
  const [allergenOpen, setAllergenOpen] = useState(false);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [myOrders, setMyOrders] = useState<string[]>([]);
  const [activeCat, setActiveCat] = useState<string>("");

  async function load() {
    try {
      const [tb, m] = await Promise.all([api.getTable(token), api.getMenu()]);
      setTable(tb);
      setMenu(m);
      setActiveCat((c) => c || m.categories[0]?.id || "");
      return m;
    } catch (e) {
      setLoadError(friendlyError(e, lang));
      return null;
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial y pedidos guardados en el móvil
    load();
    setMyOrders(getMyOrders(token));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const productsById = useMemo(() => new Map(menu?.products.map((p) => [p.id, p]) ?? []), [menu]);

  // Quitar del carrito lo que ya no existe en la carta.
  useEffect(() => {
    if (!menu || !cart.loaded) return;
    for (const l of cart.lines) if (!productsById.has(l.product_id)) cart.removeProduct(l.product_id);
  }, [menu, cart, productsById]);

  if (loadError) return <Shell><div className="p-6"><ErrorBox>{loadError}</ErrorBox></div></Shell>;
  if (!menu || table === undefined) return <Loading label="" />;

  if (table === null) {
    return (
      <Shell>
        <div className="flex min-h-dvh flex-col items-center justify-center gap-3 px-8 text-center">
          <div className="text-5xl">🍽️</div>
          <h1 className="font-display text-2xl font-semibold">{t.invalidTable}</h1>
          <p className="text-muted">{t.invalidTableHint}</p>
        </div>
      </Shell>
    );
  }

  const canOrder = table.ordering_enabled && menu.settings.ordering_enabled;
  const visible = (p: Product) => !excluded.some((a) => p.allergens.includes(a));
  const count = cart.lines.reduce((s, l) => s + l.quantity, 0);
  const total = cart.lines.reduce((s, l) => s + (productsById.get(l.product_id)?.price_cents ?? 0) * l.quantity, 0);
  const qtyOf = (id: string) => cart.lines.filter((l) => l.product_id === id).reduce((s, l) => s + l.quantity, 0);

  return (
    <Shell>
      <header className="sticky top-0 z-30 border-b border-line bg-cream">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 pt-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element -- logo pequeño y estático */}
            <img src="/sello-don-simon.webp" alt="" width={48} height={48} className="size-12 shrink-0 drop-shadow-[0_2px_4px_rgb(59_36_23/0.2)]" />
            <div className="min-w-0">
              <h1 className="truncate font-display text-xl font-semibold">{menu.settings.name}</h1>
              <p className="text-xs text-muted">
                {t.table} {table.number}
                {table.label ? ` · ${table.label}` : ""}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {myOrders.length > 0 && (
              <Link href={`/m/${token}/pedido/${myOrders[0]}`} className="btn-secondary px-3 py-1.5 text-xs">
                {t.myOrders}
              </Link>
            )}
            <LangSwitch lang={lang} setLang={setLang} />
          </div>
        </div>
        <CategoryTabs menu={menu} lang={lang} active={activeCat} onPick={setActiveCat} />
      </header>

      <main className="mx-auto max-w-2xl px-4 pb-32 pt-3">
        <div className="mb-3 space-y-2">
          {!canOrder && <div className="rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">{t.closed}</div>}
          <button onClick={() => setAllergenOpen(true)} className="btn-ghost -ml-2 px-2 py-1 text-xs">
            ⚠️ {t.allergens}
            {excluded.length > 0 && <span className="chip bg-brand text-white">{excluded.length}</span>}
          </button>
        </div>

        {menu.categories.map((c) => {
          const items = menu.products.filter((p) => p.category_id === c.id && visible(p));
          if (!items.length) return null;
          return (
            <section key={c.id} id={`cat-${c.id}`} data-cat={c.id} className="scroll-mt-28 pb-4">
              <h2 className="mb-2 mt-4 font-display text-lg font-semibold">{pick(lang, c.name_es, c.name_en)}</h2>
              {c.description_es && <p className="-mt-1 mb-2 text-sm text-muted">{pick(lang, c.description_es, c.description_en)}</p>}
              <ul className="grid gap-2.5">
                {items.map((p) => (
                  <ProductCard
                    key={p.id}
                    p={p}
                    lang={lang}
                    t={t}
                    allergens={menu.allergens}
                    qty={qtyOf(p.id)}
                    canOrder={canOrder}
                    onAdd={() => cart.add(p.id)}
                    onRemove={() => {
                      const i = cart.lines.findIndex((l) => l.product_id === p.id);
                      if (i >= 0) cart.setQty(i, cart.lines[i].quantity - 1);
                    }}
                  />
                ))}
              </ul>
            </section>
          );
        })}
        <p className="mt-6 text-center text-xs text-muted">{t.vatIncluded}</p>
      </main>

      {canOrder && count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button onClick={() => setCartOpen(true)} className="btn-primary mx-auto flex w-full max-w-2xl justify-between rounded-2xl py-4 text-base shadow-lg">
            <span className="flex items-center gap-2">
              <span className="grid size-6 place-items-center rounded-full bg-white/20 text-sm">{count}</span>
              {t.viewCart}
            </span>
            <span>{money(total)}</span>
          </button>
        </div>
      )}

      <AllergenFilter open={allergenOpen} onClose={() => setAllergenOpen(false)} allergens={menu.allergens} lang={lang} t={t} excluded={excluded} setExcluded={setExcluded} />

      <CartSheet
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        t={t}
        lang={lang}
        cart={cart}
        productsById={productsById}
        total={total}
        onSubmit={async (method, note, name) => {
          const res = await api.createOrder(token, method, cart.lines, note, name);
          rememberOrder(token, res.order_id);
          setMyOrders(getMyOrders(token));
          cart.clear();
          // Next deja esta página montada (oculta) al navegar: si el carrito se
          // quedara abierto, al volver con «Pedir algo más» tapaba la carta y
          // bloqueaba el segundo pedido.
          setCartOpen(false);
          router.push(`/m/${token}/pedido/${res.order_id}`);
        }}
        onStale={load}
      />
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh">{children}</div>;
}

function CategoryTabs({ menu, lang, active, onPick }: { menu: Menu; lang: Lang; active: string; onPick: (id: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // Marcar la categoría visible al hacer scroll.
  useEffect(() => {
    const sections = document.querySelectorAll<HTMLElement>("[data-cat]");
    const io = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) onPick((top.target as HTMLElement).dataset.cat!);
      },
      { rootMargin: "-120px 0px -60% 0px" },
    );
    sections.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, [menu, onPick]);
  useEffect(() => {
    ref.current?.querySelector(`[data-tab="${active}"]`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [active]);
  return (
    <div ref={ref} className="mx-auto flex max-w-2xl gap-1.5 overflow-x-auto px-4 py-2.5 [scrollbar-width:none]">
      {menu.categories.map((c) => (
        <button
          key={c.id}
          data-tab={c.id}
          onClick={() => {
            onPick(c.id);
            document.getElementById(`cat-${c.id}`)?.scrollIntoView({ behavior: "smooth" });
          }}
          className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition ${active === c.id ? "bg-ink text-white" : "bg-paper text-ink ring-1 ring-line"}`}
        >
          {pick(lang, c.name_es, c.name_en)}
        </button>
      ))}
    </div>
  );
}

function ProductCard(props: {
  p: Product; lang: Lang; t: Dict; allergens: Allergen[]; qty: number; canOrder: boolean; onAdd: () => void; onRemove: () => void;
}) {
  const { p, lang, t, allergens, qty, canOrder } = props;
  const soldOut = !p.available;
  const names = allergens.filter((a) => p.allergens.includes(a.code)).map((a) => pick(lang, a.name_es, a.name_en));
  return (
    <li className={`card flex gap-3 p-3 ${soldOut ? "opacity-55" : ""}`}>
      {p.image_url && (
        // eslint-disable-next-line @next/next/no-img-element -- imágenes de Storage, tamaño libre
        <img src={p.image_url} alt="" loading="lazy" className="size-20 shrink-0 rounded-xl object-cover" />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold leading-snug">{pick(lang, p.name_es, p.name_en)}</h3>
          <span className="shrink-0 font-semibold">{money(p.price_cents)}</span>
        </div>
        {p.description_es && <p className="mt-0.5 text-sm text-muted">{pick(lang, p.description_es, p.description_en)}</p>}
        {names.length > 0 && (
          <p className="mt-1.5 flex flex-wrap gap-1">
            {names.map((n) => (
              <span key={n} className="chip bg-cream text-muted ring-1 ring-line">{n}</span>
            ))}
          </p>
        )}
        <div className="mt-2 flex items-center justify-end">
          {soldOut ? (
            <span className="chip bg-black/5 text-muted">{t.soldOut}</span>
          ) : !canOrder ? null : qty > 0 ? (
            <Stepper qty={qty} onMinus={props.onRemove} onPlus={props.onAdd} />
          ) : (
            <button onClick={props.onAdd} className="btn-secondary px-3 py-1.5">+ {t.add}</button>
          )}
        </div>
      </div>
    </li>
  );
}

export function Stepper({ qty, onMinus, onPlus }: { qty: number; onMinus: () => void; onPlus: () => void }) {
  return (
    <div className="flex items-center rounded-xl border border-line bg-paper">
      <button onClick={onMinus} className="grid size-9 place-items-center text-lg font-semibold" aria-label="Menos">−</button>
      <span className="w-7 text-center font-semibold tabular-nums">{qty}</span>
      <button onClick={onPlus} className="grid size-9 place-items-center text-lg font-semibold text-brand" aria-label="Más">+</button>
    </div>
  );
}

function AllergenFilter(props: { open: boolean; onClose: () => void; allergens: Allergen[]; lang: Lang; t: Dict; excluded: string[]; setExcluded: (x: string[]) => void }) {
  const { allergens, lang, t, excluded, setExcluded } = props;
  return (
    <Modal open={props.open} onClose={props.onClose} title={t.allergens}>
      <p className="mb-3 text-sm text-muted">{t.allergensInfo}</p>
      <p className="mb-2 text-sm font-semibold">{lang === "es" ? "Ocultar platos que contengan:" : "Hide dishes containing:"}</p>
      <div className="flex flex-wrap gap-2">
        {allergens.map((a) => {
          const on = excluded.includes(a.code);
          return (
            <button
              key={a.code}
              onClick={() => setExcluded(on ? excluded.filter((x) => x !== a.code) : [...excluded, a.code])}
              className={`chip px-3 py-1.5 text-sm ${on ? "bg-brand text-white" : "bg-cream ring-1 ring-line"}`}
            >
              {pick(lang, a.name_es, a.name_en)}
            </button>
          );
        })}
      </div>
      <button onClick={props.onClose} className="btn-primary mt-5 w-full">{t.close}</button>
    </Modal>
  );
}

function CartSheet(props: {
  open: boolean; onClose: () => void; t: Dict; lang: Lang; cart: ReturnType<typeof useCart>;
  productsById: Map<string, Product>; total: number;
  onSubmit: (method: PaymentMethod, note: string, name: string) => Promise<void>; onStale: () => Promise<Menu | null>;
}) {
  const { t, lang, cart, productsById } = props;
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [note, setNote] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // El nombre se recuerda en este móvil para el siguiente pedido.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- dato guardado en el navegador, se lee tras montar
    setName(localStorage.getItem(NAME_KEY) ?? "");
  }, []);
  const nameMissing = method === "card" && !cleanName(name);

  async function submit() {
    if (!method || nameMissing) return;
    setBusy(true);
    setError("");
    try {
      const clean = cleanName(name);
      if (clean) localStorage.setItem(NAME_KEY, clean);
      await props.onSubmit(method, note, clean);
      // Pedido enviado: dejar el carrito listo para el siguiente pedido de la
      // misma mesa (antes se quedaba en «Enviando…» y el botón desactivado).
      setBusy(false);
      setNote("");
    } catch (e) {
      setError(friendlyError(e, lang));
      // Si algo se agotó, recargar la carta y quitarlo del carrito.
      if (String((e as Error).message).startsWith("PRODUCT_UNAVAILABLE")) {
        const m = await props.onStale();
        m?.products.filter((p) => !p.available).forEach((p) => cart.removeProduct(p.id));
      }
      setBusy(false);
    }
  }

  return (
    <Modal open={props.open} onClose={props.onClose} title={t.cart}>
      {cart.lines.length === 0 ? (
        <p className="text-muted">{t.empty}</p>
      ) : (
        <div className="space-y-4">
          <ul className="divide-y divide-line">
            {cart.lines.map((l, i) => {
              const p = productsById.get(l.product_id);
              if (!p) return null;
              return (
                <li key={`${l.product_id}-${i}`} className="py-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{pick(lang, p.name_es, p.name_en)}</p>
                      <p className="text-sm text-muted">{money(p.price_cents * l.quantity)}</p>
                    </div>
                    <Stepper qty={l.quantity} onMinus={() => cart.setQty(i, l.quantity - 1)} onPlus={() => cart.setQty(i, l.quantity + 1)} />
                  </div>
                  <input
                    className="input mt-2 py-2 text-sm"
                    placeholder={t.notes}
                    value={l.notes}
                    maxLength={200}
                    onChange={(e) => cart.setNotes(i, e.target.value)}
                  />
                </li>
              );
            })}
          </ul>
          <textarea className="input" rows={2} maxLength={500} placeholder={t.orderNote} value={note} onChange={(e) => setNote(e.target.value)} />

          <div>
            <p className="mb-2 text-sm font-semibold">{t.howPay}</p>
            <div className="grid gap-2">
              <PayOption selected={method === "cash"} onClick={() => setMethod("cash")} icon="💶" title={t.cash} hint={t.cashHint} />
              {CARD_ENABLED && <PayOption selected={method === "card"} onClick={() => setMethod("card")} icon="📱" title={t.card} hint={t.cardHint} />}
            </div>
          </div>

          <div>
            <label htmlFor="customer-name" className="mb-1 block text-sm font-semibold">
              {t.nameLabel}
              {method !== "card" && <span className="ml-1 font-normal text-muted">({t.nameOptional})</span>}
            </label>
            <input
              id="customer-name"
              className={`input ${nameMissing ? "border-brand ring-2 ring-brand/20" : ""}`}
              placeholder={t.namePlaceholder}
              autoComplete="given-name"
              autoCapitalize="words"
              enterKeyHint="done"
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={nameMissing}
              aria-describedby="customer-name-hint"
            />
            <p id="customer-name-hint" className={`mt-1 text-xs ${nameMissing ? "font-semibold text-brand" : "text-muted"}`}>
              {nameMissing ? t.nameRequiredCard : t.nameHint}
            </p>
          </div>

          <ErrorBox>{error}</ErrorBox>

          <div className="flex items-center justify-between border-t border-line pt-3">
            <span className="text-sm text-muted">{t.total} <span className="text-xs">({t.vatIncluded})</span></span>
            <span className="text-xl font-bold">{money(props.total)}</span>
          </div>
          <button onClick={submit} disabled={!method || nameMissing || busy} className="btn-primary w-full py-4 text-base">
            {busy ? (<><Spinner className="size-4" /> {t.sending}</>) : t.send}
          </button>
        </div>
      )}
    </Modal>
  );
}

function PayOption({ selected, onClick, icon, title, hint }: { selected: boolean; onClick: () => void; icon: string; title: string; hint: string }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={selected}
      className={`flex items-center gap-3 rounded-2xl border-2 p-3 text-left transition ${selected ? "border-brand bg-brand-soft" : "border-line bg-paper"}`}
    >
      <span className="text-2xl">{icon}</span>
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
    </button>
  );
}
