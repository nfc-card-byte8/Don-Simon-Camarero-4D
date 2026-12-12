"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { friendlyError } from "@/lib/errors";
import type { Settings } from "@/lib/types";
import { ErrorBox, Loading, PageHeader, Toggle } from "@/components/ui";
import { StaffManager } from "./StaffManager";
import { useStaff } from "./StaffShell";

export default function Ajustes() {
  const me = useStaff();
  return (
    <div>
      <PageHeader title="Ajustes del local" />
      <div className="grid gap-5 lg:grid-cols-2">
        <SettingsForm advanced={me.role === "admin"} />
        <StaffManager roles={me.role === "admin" ? ["cashier", "owner", "admin"] : ["cashier"]} />
      </div>
    </div>
  );
}

export function SettingsForm({ advanced }: { advanced?: boolean }) {
  const [s, setS] = useState<Settings | null>(null);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    api.getSettings().then(setS, (e) => setError(friendlyError(e)));
  }, []);
  if (!s) return error ? <ErrorBox>{error}</ErrorBox> : <Loading />;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const { name, ordering_enabled, vat_rate, day_cutoff_hour, card_order_ttl_minutes } = s!;
      await api.updateSettings(advanced ? { name, ordering_enabled, vat_rate, day_cutoff_hour, card_order_ttl_minutes } : { name, ordering_enabled });
      setMsg("Guardado");
      setTimeout(() => setMsg(""), 2000);
    } catch (x) {
      setError(friendlyError(x));
    }
  }

  return (
    <form onSubmit={save} className="card grid h-fit gap-4 p-4">
      <h2 className="font-semibold">Local</h2>
      <div><label className="label">Nombre del local</label><input className="input" value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} /></div>
      <label className="flex items-center justify-between gap-3 text-sm">
        <span><strong>Pedidos desde la mesa</strong><br /><span className="text-muted">Si lo apagas, los clientes ven la carta pero no pueden pedir.</span></span>
        <Toggle checked={s.ordering_enabled} onChange={(v) => setS({ ...s, ordering_enabled: v })} />
      </label>
      {advanced && (
        <div className="grid gap-3 border-t border-line pt-4 sm:grid-cols-3">
          <div><label className="label">IVA %</label><input type="number" step="0.01" min={0} className="input" value={s.vat_rate} onChange={(e) => setS({ ...s, vat_rate: Number(e.target.value) })} /></div>
          <div><label className="label">Cambio de día (hora)</label><input type="number" min={0} max={12} className="input" value={s.day_cutoff_hour} onChange={(e) => setS({ ...s, day_cutoff_hour: Number(e.target.value) })} /></div>
          <div><label className="label">Caducidad tarjeta (min)</label><input type="number" min={5} className="input" value={s.card_order_ttl_minutes} onChange={(e) => setS({ ...s, card_order_ttl_minutes: Number(e.target.value) })} /></div>
        </div>
      )}
      <ErrorBox>{error}</ErrorBox>
      <div className="flex items-center justify-end gap-3">
        {msg && <span className="text-sm text-ok">{msg}</span>}
        <button className="btn-primary">Guardar</button>
      </div>
    </form>
  );
}
