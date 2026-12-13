"use client";
import { use, useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { friendlyError } from "@/lib/errors";
import { dateTime, methodLabel, money, placeWithName } from "@/lib/format";
import { pdfOrder } from "@/lib/pdf";
import type { Order } from "@/lib/types";
import { ErrorBox, Loading, PageHeader, StatusChip } from "@/components/ui";
import { orderToTicket, TicketView } from "./Ticket";

export default function Comanda({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [order, setOrder] = useState<Order | null | undefined>(undefined);
  const [name, setName] = useState("Don Simón");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api.getOrder(id).then(setOrder, (e) => setError(friendlyError(e)));
    api.getSettings().then((s) => setName(s.name)).catch(() => {});
  }, [id]);

  if (error) return <ErrorBox>{error}</ErrorBox>;
  if (order === undefined) return <Loading />;
  if (!order) return <ErrorBox>Comanda no encontrada.</ErrorBox>;

  return (
    <div>
      <PageHeader
        title={`Comanda ${order.serial ?? "(sin cobrar)"}`}
        subtitle={<>{placeWithName(order, true)} · {methodLabel(order.payment_method)} · {money(order.total_cents)} · <StatusChip status={order.status} /></>}
        actions={
          <>
            <Link href="/panel" className="btn-ghost">← Caja</Link>
            <button
              className="btn-secondary"
              onClick={() => {
                document.body.classList.add("printing-ticket");
                window.print();
                document.body.classList.remove("printing-ticket");
              }}
            >
              🖨️ Imprimir
            </button>
            {order.serial && (
              <button
                className="btn-secondary"
                onClick={async () => {
                  await api.requestReprint(order.id);
                  setMsg("Enviada a la cola de impresión.");
                }}
              >
                Reimprimir por cola
              </button>
            )}
            <button className="btn-primary" onClick={() => pdfOrder(order, name)}>Descargar PDF</button>
          </>
        }
      />
      {msg && <p className="no-print mb-3 text-sm text-ok">{msg}</p>}
      <div className="grid gap-6 md:grid-cols-[auto_1fr]">
        <div className="print-area card w-fit p-3">
          <TicketView ticket={orderToTicket(order)} name={name} />
        </div>
        <dl className="no-print card grid h-fit grid-cols-[auto_1fr] gap-x-6 gap-y-2 p-4 text-sm">
          <dt className="text-muted">Cliente</dt><dd>{order.customer_name || "—"}</dd>
          <dt className="text-muted">Pedido</dt><dd>{dateTime(order.created_at)}</dd>
          <dt className="text-muted">Cobrado</dt><dd>{dateTime(order.confirmed_at) || "—"}</dd>
          <dt className="text-muted">Listo</dt><dd>{dateTime(order.ready_at) || "—"}</dd>
          <dt className="text-muted">Servido</dt><dd>{dateTime(order.served_at) || "—"}</dd>
          {order.cancelled_at && (<><dt className="text-muted">Anulado</dt><dd>{dateTime(order.cancelled_at)} {order.cancel_reason}</dd></>)}
          <dt className="text-muted">IVA</dt><dd>{order.vat_rate}% incluido</dd>
        </dl>
      </div>
    </div>
  );
}
