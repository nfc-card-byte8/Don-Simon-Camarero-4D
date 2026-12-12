"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { friendlyError } from "@/lib/errors";
import { dateTime } from "@/lib/format";
import type { NewStaff, StaffMember, StaffRole } from "@/lib/types";
import { ErrorBox, Modal, Spinner, Toggle } from "@/components/ui";
import { useStaff } from "./StaffShell";

export const ROLE_ES: Record<StaffRole, string> = { admin: "Administrador", owner: "Dueño", cashier: "Caja" };

/** Alta y gestión del personal. El dueño sólo gestiona cajeros (lo impone también la base de datos). */
export function StaffManager({ roles }: { roles: StaffRole[] }) {
  const me = useStaff();
  const [list, setList] = useState<StaffMember[] | null>(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      setList(await api.listStaff());
    } catch (e) {
      setError(friendlyError(e));
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
    load();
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

  return (
    <section className="card overflow-hidden">
      <header className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="font-semibold">Personal</h2>
        <button className="btn-primary py-1.5" onClick={() => setCreating(true)}>+ Alta</button>
      </header>
      <div className="p-4 pb-0"><ErrorBox>{error}</ErrorBox></div>
      {!list ? <div className="p-6"><Spinner /></div> : (
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase text-muted"><tr><th className="px-4 py-2">Nombre</th><th>Rol</th><th>Alta</th><th>Activo</th></tr></thead>
          <tbody className="divide-y divide-line">
            {list.map((s) => {
              const editable = roles.includes(s.role) && s.user_id !== me.userId;
              return (
                <tr key={s.user_id} className={s.active ? "" : "opacity-50"}>
                  <td className="px-4 py-2 font-medium">{s.full_name}{s.user_id === me.userId && <span className="text-muted"> (tú)</span>}</td>
                  <td>
                    {editable && roles.length > 1 ? (
                      <select className="input w-auto py-1" value={s.role} onChange={(e) => run(() => api.updateStaff(s.user_id, { role: e.target.value as StaffRole }))}>
                        {roles.map((r) => <option key={r} value={r}>{ROLE_ES[r]}</option>)}
                      </select>
                    ) : ROLE_ES[s.role]}
                  </td>
                  <td className="text-muted">{dateTime(s.created_at)}</td>
                  <td>{editable ? <Toggle checked={s.active} onChange={(v) => run(() => api.updateStaff(s.user_id, { active: v }))} label="Activo" /> : s.active ? "Sí" : "No"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="px-4 py-3 text-xs text-muted">Desactivar a alguien le quita el acceso al momento, sin borrar su historial.</p>
      {creating && <CreateStaff roles={roles} onClose={() => setCreating(false)} onCreate={(s) => run(async () => { await api.createStaff(s); setCreating(false); })} />}
    </section>
  );
}

function CreateStaff({ roles, onClose, onCreate }: { roles: StaffRole[]; onClose: () => void; onCreate: (s: NewStaff) => Promise<void> }) {
  const [s, setS] = useState<NewStaff>({ email: "", password: "", full_name: "", role: roles.includes("cashier") ? "cashier" : roles[0] });
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onClose={onClose} title="Alta de personal">
      <form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onCreate(s); setBusy(false); }}>
        <div><label className="label">Nombre</label><input required className="input" value={s.full_name} onChange={(e) => setS({ ...s, full_name: e.target.value })} /></div>
        <div><label className="label">Email (para entrar)</label><input required type="email" className="input" value={s.email} onChange={(e) => setS({ ...s, email: e.target.value })} /></div>
        <div><label className="label">Contraseña inicial</label><input required minLength={8} type="text" className="input font-mono" value={s.password} onChange={(e) => setS({ ...s, password: e.target.value })} /></div>
        <div>
          <label className="label">Rol</label>
          <select className="input" value={s.role} onChange={(e) => setS({ ...s, role: e.target.value as StaffRole })}>
            {roles.map((r) => <option key={r} value={r}>{ROLE_ES[r]}</option>)}
          </select>
        </div>
        <div className="mt-2 flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={busy}>{busy ? <Spinner className="size-4" /> : "Dar de alta"}</button>
        </div>
      </form>
    </Modal>
  );
}
