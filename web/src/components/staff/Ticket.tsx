"use client";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import { methodLabel, money, placeLabel, time } from "@/lib/format";
import type { Order, Ticket } from "@/lib/types";

export function orderToTicket(o: Order): Ticket {
  return {
    serial: o.serial ?? "(sin número)",
    channel: o.channel ?? "table",
    table_number: o.table_number,
    table_label: o.table_label,
    customer_name: o.customer_name ?? null,
    payment_method: o.payment_method,
    total_cents: o.total_cents,
    customer_note: o.customer_note,
    confirmed_at: o.confirmed_at,
    items: o.items,
  };
}

/** Comanda en formato ticket (impresora térmica de 80 mm). */
export function TicketView({ ticket, reprint, name = "Don Simón" }: { ticket: Ticket; reprint?: boolean; name?: string }) {
  return (
    <div className="w-[72mm] bg-white p-1 font-mono text-[13px] leading-snug text-black">
      <div className="text-center text-[15px] font-bold uppercase">{name}</div>
      <div className="text-center font-bold">COMANDA {ticket.serial}</div>
      {reprint && <div className="text-center font-bold">** REIMPRESIÓN **</div>}
      <div className="mt-1 flex justify-between border-b border-dashed border-black pb-1">
        <span className="text-[18px] font-bold uppercase">{placeLabel(ticket)}</span>
        <span className="self-end">{time(ticket.confirmed_at)}</span>
      </div>
      {(ticket.channel ?? "table") === "table" && ticket.table_label && <div>{ticket.table_label}</div>}
      {ticket.customer_name && (
        <div className="border-b border-dashed border-black py-0.5 text-[16px] font-bold uppercase">CLIENTE: {ticket.customer_name}</div>
      )}
      <ul className="my-1 border-b border-dashed border-black pb-1">
        {ticket.items.map((i, k) => (
          <li key={k} className="py-0.5">
            <div className="flex gap-2">
              <span className="w-7 shrink-0 text-right font-bold">{i.quantity}x</span>
              <span className="font-bold">{i.product_name}</span>
            </div>
            {i.notes && <div className="pl-9">&gt; {i.notes}</div>}
          </li>
        ))}
      </ul>
      {ticket.customer_note && <div className="border-b border-dashed border-black pb-1">NOTA: {ticket.customer_note}</div>}
      <div className="mt-1 flex justify-between">
        <span className="uppercase">{methodLabel(ticket.payment_method)} · PAGADO</span>
        <span className="font-bold">{money(ticket.total_cents)}</span>
      </div>
    </div>
  );
}

/**
 * Impresión desde el navegador. Renderiza los tickets en un área oculta y abre el
 * diálogo de impresión. Con Chrome en modo `--kiosk-printing` imprime directamente
 * en la impresora predeterminada, sin diálogo (impresión automática sin coste).
 */
export function usePrinter(name?: string) {
  const [batch, setBatch] = useState<{ ticket: Ticket; reprint: boolean }[] | null>(null);
  const resolver = useRef<(() => void) | null>(null);

  const print = useCallback((tickets: { ticket: Ticket; reprint: boolean }[]) => {
    return new Promise<void>((resolve) => {
      resolver.current = resolve;
      setBatch(tickets);
    });
  }, []);

  useEffect(() => {
    if (!batch) return;
    const id = requestAnimationFrame(() => {
      document.body.classList.add("printing-ticket");
      try {
        window.print();
      } finally {
        document.body.classList.remove("printing-ticket");
        setBatch(null);
        resolver.current?.();
        resolver.current = null;
      }
    });
    return () => cancelAnimationFrame(id);
  }, [batch]);

  const node =
    batch && typeof document !== "undefined"
      ? createPortal(
          <div className="print-area fixed -left-[9999px] top-0">
            {batch.map((b, i) => (
              <div key={i} style={{ breakAfter: "page" }}>
                <TicketView ticket={b.ticket} reprint={b.reprint} name={name} />
              </div>
            ))}
          </div>,
          document.body,
        )
      : null;

  return { print, node, printing: !!batch };
}
