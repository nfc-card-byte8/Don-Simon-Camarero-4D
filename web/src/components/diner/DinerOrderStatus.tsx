"use client";
import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { friendlyError } from "@/lib/errors";
import { money, time } from "@/lib/format";
import { useLang, type Dict } from "@/lib/i18n";
import { getMyOrders } from "@/lib/diner-store";
import type { DinerOrder, OrderStatus } from "@/lib/types";
import { ErrorBox, Loading } from "@/components/ui";
import { LangSwitch } from "./LangSwitch";
import CardPayment from "./CardPayment";

const STEPS: OrderStatus[] = ["pending", "confirmed", "ready", "served"];

export default function DinerOrderStatus({ params }: { params: Promise<{ token: string; orderId: string }> }) {
  const { token, orderId } = use(params);
  const { lang, setLang, t } = useLang();
  const [order, setOrder] = useState<DinerOrder | null | undefined>(undefined);
  const [error, setError] = useState("");
  const [returnedPaid, setReturnedPaid] = useState(false);
  const [others, setOthers] = useState<string[]>([]);

  const refresh = useCallback(async () => {
    try {
      setOrder(await api.getOrderStatus(orderId, token));
      setError("");
    } catch (e) {
      setError(friendlyError(e, lang));
    }
  }, [orderId, token, lang]);

  useEffect(() => {
    // Vuelta desde Stripe (3-D Secure / redirección): ?redirect_status=succeeded
    const qs = new URLSearchParams(window.location.search);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- datos del navegador tras montar
    if (qs.get("redirect_status") === "succeeded") setReturnedPaid(true);
    setOthers(getMyOrders(token).filter((x) => x !== orderId));
  }, [token, orderId]);

  const finished = order?.status === "served" || order?.status === "cancelled";
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sondeo del estado del pedido
    refresh();
    if (finished) return;
    const fast = order?.status === "pending" && (returnedPaid || order.payment_method === "card");
    const id = setInterval(refresh, fast ? 2500 : 5000);
    const onVis = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refresh, finished, order?.status, order?.payment_method, returnedPaid]);

  if (order === undefined && !error) return <Loading label="" />;

  return (
    <div className="mx-auto min-h-dvh max-w-xl px-4 pb-16 pt-4">
      <div className="mb-4 flex items-center justify-between">
        <Link href={`/m/${token}`} className="btn-ghost -ml-2 px-2">← {t.backToMenu}</Link>
        <LangSwitch lang={lang} setLang={setLang} />
      </div>
      <ErrorBox>{error}</ErrorBox>
      {order === null && <ErrorBox>{lang === "es" ? "Pedido no encontrado." : "Order not found."}</ErrorBox>}
      {order && (
        <>
          <StatusHero order={order} t={t} returnedPaid={returnedPaid} />

          {order.status === "pending" && order.payment_method === "card" && !returnedPaid && (
            <div className="card mt-4 p-4">
              <CardPayment orderId={order.order_id} token={token} amount={order.total_cents} lang={lang} t={t} onPaid={() => { setReturnedPaid(true); refresh(); }} />
            </div>
          )}

          {order.status !== "cancelled" && <Progress status={order.status} t={t} />}

          <div className="card mt-4 p-4">
            <div className="mb-2 flex items-center justify-between text-sm text-muted">
              <span>{t.order} · {time(order.created_at)}{order.customer_name && <> · {t.forName} <strong className="text-ink">{order.customer_name}</strong></>}</span>
              {order.serial && <span>{t.serial} <strong className="text-ink">{order.serial}</strong></span>}
            </div>
            <ul className="divide-y divide-line">
              {order.items.map((i, k) => (
                <li key={k} className="flex justify-between gap-3 py-2 text-sm">
                  <span>
                    <strong>{i.quantity}×</strong> {i.product_name}
                    {i.notes && <span className="block text-xs text-muted">{i.notes}</span>}
                  </span>
                  <span className="tabular-nums">{money(i.unit_price_cents * i.quantity)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex justify-between border-t border-line pt-2 font-semibold">
              <span>{t.total}</span>
              <span>{money(order.total_cents)}</span>
            </div>
            <p className="mt-1 text-right text-xs text-muted">{t.vatIncluded}</p>
          </div>

          <Link href={`/m/${token}`} className="btn-secondary mt-4 w-full">{t.orderMore}</Link>
          {others.length > 0 && (
            <div className="mt-6">
              <p className="mb-2 text-sm font-semibold">{t.myOrders}</p>
              <div className="flex flex-wrap gap-2">
                {others.slice(0, 6).map((id, k) => (
                  <Link key={id} href={`/m/${token}/pedido/${id}`} className="btn-secondary px-3 py-1.5 text-xs">
                    {t.order} {others.length - k}
                  </Link>
                ))}
              </div>
            </div>
          )}
          {!finished && <p className="mt-6 text-center text-xs text-muted">{t.lastUpdate}</p>}
        </>
      )}
    </div>
  );
}

function StatusHero({ order, t, returnedPaid }: { order: DinerOrder; t: Dict; returnedPaid: boolean }) {
  const s = order.status;
  let icon = "🧾";
  let text = "";
  let tone = "bg-paper";
  if (s === "pending") {
    if (order.payment_method === "cash") { icon = "💶"; text = t.st_pending_cash; tone = "bg-warn-soft"; }
    else if (returnedPaid) { icon = "⏳"; text = t.paymentProcessing; tone = "bg-info-soft"; }
    else { icon = "💳"; text = t.st_pending_card; tone = "bg-warn-soft"; }
  } else if (s === "confirmed") { icon = "👨‍🍳"; text = t.st_confirmed; tone = "bg-info-soft"; }
  else if (s === "ready") { icon = "🛎️"; text = t.st_ready; tone = "bg-ok-soft"; }
  else if (s === "served") { icon = "😋"; text = t.st_served; tone = "bg-ok-soft"; }
  else { icon = "✖️"; text = returnedPaid ? t.refunded : t.st_cancelled; tone = "bg-red-50"; }
  return (
    <div className={`mt-3 rounded-3xl p-6 text-center ${tone}`}>
      <div className={`text-5xl ${s === "ready" ? "animate-bounce" : ""}`}>{icon}</div>
      <p className="mt-3 font-display text-xl font-semibold leading-snug">{text}</p>
      {order.serial && <p className="mt-2 text-sm text-muted">{t.serial} {order.serial}</p>}
    </div>
  );
}

function Progress({ status, t }: { status: OrderStatus; t: Dict }) {
  const idx = STEPS.indexOf(status);
  const labels: Record<string, string> = {
    pending: t.status_pending, confirmed: t.status_confirmed, ready: t.status_ready, served: t.status_served,
  };
  return (
    <ol className="mt-4 grid grid-cols-4 gap-1.5">
      {STEPS.map((s, i) => (
        <li key={s} className="text-center">
          <div className={`h-1.5 rounded-full ${i <= idx ? "bg-brand" : "bg-line"}`} />
          <span className={`mt-1 block text-[11px] leading-tight ${i === idx ? "font-semibold text-ink" : "text-muted"}`}>{labels[s]}</span>
        </li>
      ))}
    </ol>
  );
}
