"use client";
import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { api } from "@/lib/api";
import { tableUrl } from "@/lib/config";
import { friendlyError } from "@/lib/errors";
import type { TableRow } from "@/lib/types";
import { ErrorBox, Loading, Modal, PageHeader, Toggle } from "@/components/ui";

function useQr(text: string) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    QRCode.toDataURL(text, { margin: 1, width: 360, errorCorrectionLevel: "M" }).then(setSrc, () => setSrc(""));
  }, [text]);
  return src;
}

export default function Mesas() {
  const [tables, setTables] = useState<TableRow[] | null>(null);
  const [name, setName] = useState("Don Simón");
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<Partial<TableRow> | null>(null);
  const [qr, setQr] = useState<TableRow | null>(null);

  const load = useCallback(async () => {
    try {
      setTables(await api.listTables());
    } catch (e) {
      setError(friendlyError(e));
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
    load();
    api.getSettings().then((s) => setName(s.name)).catch(() => {});
  }, [load]);

  async function run(fn: () => Promise<unknown>) {
    setError("");
    try {
      await fn();
      await load();
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  if (!tables) return <Loading />;
  const nextNumber = tables.length ? Math.max(...tables.map((t) => t.number)) + 1 : 1;

  return (
    <div>
      <PageHeader
        title="Mesas y códigos QR / NFC"
        subtitle="Cada mesa tiene un enlace secreto. Imprime el QR y graba el mismo enlace en la pegatina NFC."
        actions={
          <>
            <button
              className="btn-secondary"
              onClick={() => {
                document.body.classList.add("printing-ticket");
                window.print();
                document.body.classList.remove("printing-ticket");
              }}
            >
              🖨️ Imprimir todos los QR
            </button>
            <button className="btn-primary" onClick={() => setEdit({ number: nextNumber, label: "", active: true })}>+ Mesa</button>
          </>
        }
      />
      <ErrorBox>{error}</ErrorBox>
      <div className="card no-print overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase text-muted">
            <tr><th className="p-3">Mesa</th><th>Nombre</th><th>Enlace (QR / NFC)</th><th>Activa</th><th /></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {tables.map((t) => (
              <tr key={t.id} className={t.active ? "" : "opacity-50"}>
                <td className="p-3 font-display text-lg font-semibold">{t.number}</td>
                <td>{t.label}</td>
                <td className="max-w-xs truncate font-mono text-xs">
                  <a href={tableUrl(t.token)} target="_blank" rel="noreferrer" className="hover:underline">{tableUrl(t.token)}</a>
                </td>
                <td><Toggle checked={t.active} onChange={(v) => run(() => api.saveTable({ ...t, active: v }))} label="Activa" /></td>
                <td className="whitespace-nowrap p-2 text-right">
                  <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setQr(t)}>Ver QR</button>
                  <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setEdit(t)}>Editar</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Hoja imprimible con todas las mesas activas */}
      <div className="print-area hidden print:grid print:grid-cols-2 print:gap-4">
        {tables.filter((t) => t.active).map((t) => <QrCard key={t.id} t={t} name={name} />)}
      </div>

      {qr && (
        <Modal open onClose={() => setQr(null)} title={`Mesa ${qr.number}`}>
          <div className="flex flex-col items-center gap-3">
            <QrCard t={qr} name={name} />
            <CopyUrl url={tableUrl(qr.token)} />
            <p className="text-center text-xs text-muted">Para la pegatina NFC: con una app como «NFC Tools», escribe un registro de tipo URL con este enlace.</p>
          </div>
        </Modal>
      )}

      {edit && (
        <Modal open onClose={() => setEdit(null)} title={edit.id ? `Editar mesa ${edit.number}` : "Nueva mesa"}>
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await api.saveTable({ ...edit, number: Number(edit.number), label: edit.label || null });
                setEdit(null);
              });
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">Número</label><input type="number" min={1} required className="input" value={edit.number ?? ""} onChange={(e) => setEdit({ ...edit, number: Number(e.target.value) })} /></div>
              <div><label className="label">Nombre (opcional)</label><input className="input" placeholder="Terraza 1" value={edit.label ?? ""} onChange={(e) => setEdit({ ...edit, label: e.target.value })} /></div>
            </div>
            {edit.id && (
              <div className="rounded-xl bg-warn-soft p-3 text-sm text-warn">
                <p><strong>Cambiar el código</strong> invalida el QR y la pegatina NFC actuales (útil si alguien hizo una foto del QR y pide desde fuera).</p>
                <button
                  type="button"
                  className="btn-danger mt-2"
                  onClick={() => confirm("¿Generar un código nuevo? Habrá que reimprimir el QR y regrabar el NFC.") && run(async () => { await api.rotateTableToken(edit.id!); setEdit(null); })}
                >
                  Generar código nuevo
                </button>
              </div>
            )}
            <div className="mt-2 flex justify-between gap-2">
              {edit.id ? <button type="button" className="btn-danger" onClick={() => confirm("¿Borrar la mesa?") && run(async () => { await api.deleteTable(edit.id!); setEdit(null); })}>Borrar</button> : <span />}
              <div className="flex gap-2"><button type="button" className="btn-ghost" onClick={() => setEdit(null)}>Cancelar</button><button className="btn-primary">Guardar</button></div>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

function QrCard({ t, name }: { t: TableRow; name: string }) {
  const src = useQr(tableUrl(t.token));
  return (
    <div className="flex w-64 break-inside-avoid flex-col items-center rounded-2xl border border-line bg-white p-4 text-center text-black">
      <div className="font-display text-lg font-semibold">{name}</div>
      <div className="text-sm">Escanea para ver la carta y pedir</div>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={`QR mesa ${t.number}`} className="my-2 size-48" />
      ) : (
        <div className="my-2 size-48" />
      )}
      <div className="font-display text-2xl font-semibold">Mesa {t.number}</div>
      {t.label && <div className="text-sm">{t.label}</div>}
      <div className="mt-1 text-[10px] text-gray-500">Scan to see the menu and order · NFC</div>
    </div>
  );
}

function CopyUrl({ url }: { url: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      className="btn-secondary w-full font-mono text-xs"
      onClick={async () => {
        await navigator.clipboard.writeText(url);
        setOk(true);
        setTimeout(() => setOk(false), 1500);
      }}
    >
      {ok ? "¡Copiado!" : "Copiar enlace"}
    </button>
  );
}
