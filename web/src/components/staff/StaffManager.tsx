"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { friendlyError } from "@/lib/errors";
import { dateTime } from "@/lib/format";
import type { NewStaff, StaffMember, StaffRole } from "@/lib/types";
import { ErrorBox, Modal, Spinner, Toggle } from "@/components/ui";
import { useStaff } from "./StaffShell";

export const ROLE_ES: Record<StaffRole, string> = { admin: "Soporte técnico", owner: "Administrador", cashier: "Caja" };

/** Alta y gestión del personal. El dueño sólo gestiona cajeros (lo impone también la base de datos). */
export function StaffManager({ roles }: { roles: StaffRole[] }) {
  const me = useStaff();
  const [list, setList] = useState<StaffMember[] | null>(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [changing, setChanging] = useState<StaffMember | null>(null);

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
          <thead className="text-left text-xs uppercase text-muted"><tr><th className="px-4 py-2">Nombre</th><th>Rol</th><th>Clave / PIN</th><th>Alta</th><th>Activo</th></tr></thead>
          <tbody className="divide-y divide-line">
            {list.map((s) => {
              const editable = roles.includes(s.role) && s.user_id !== me.userId;
              const canSetSecret = roles.includes(s.role) || s.user_id === me.userId;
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
                  <td>
                    {s.has_secret ? "Puesta" : <span className="text-red-700">Sin clave</span>}
                    {canSetSecret && <button className="btn-ghost ml-1 px-2 py-1 text-xs" onClick={() => setChanging(s)}>Cambiar</button>}
                  </td>
                  <td className="text-muted">{dateTime(s.created_at)}</td>
                  <td>{editable ? <Toggle checked={s.active} onChange={(v) => run(() => api.updateStaff(s.user_id, { active: v }))} label="Activo" /> : s.active ? "Sí" : "No"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="px-4 py-3 text-xs text-muted">
        Nadie usa correo: los camareros eligen su nombre y entran con su PIN; administrador y soporte técnico, con su clave.
        Desactivar a alguien le quita el acceso al momento, sin borrar su historial.
      </p>
      {changing && (
        <ChangeSecret
          member={changing}
          onClose={() => setChanging(null)}
          onSave={(secret) => run(async () => { await api.setStaffSecret(changing.user_id, secret); setChanging(null); })}
        />
      )}
      {creating && <CreateStaff roles={roles} onClose={() => setCreating(false)} onCreate={(s) => run(async () => { await api.createStaff(s); setCreating(false); })} />}
    </section>
  );
}

function CreateStaff({ roles, onClose, onCreate }: { roles: StaffRole[]; onClose: () => void; onCreate: (s: NewStaff) => Promise<void> }) {
  const [s, setS] = useState<NewStaff>({ full_name: "", secret: "", role: roles.includes("cashier") ? "cashier" : roles[0] });
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onClose={onClose} title="Alta de personal">
      <form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onCreate(s); setBusy(false); }}>
        <div><label className="label">Nombre</label><input required className="input" value={s.full_name} onChange={(e) => setS({ ...s, full_name: e.target.value })} /></div>
        <div>
          <label className="label">Rol</label>
          <select className="input" value={s.role} onChange={(e) => setS({ ...s, role: e.target.value as StaffRole })}>
            {roles.map((r) => <option key={r} value={r}>{ROLE_ES[r]}</option>)}
          </select>
        </div>
        <SecretField role={s.role} value={s.secret} onChange={(v) => setS({ ...s, secret: v })} />
        <div className="mt-2 flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={busy}>{busy ? <Spinner className="size-4" /> : "Dar de alta"}</button>
        </div>
      </form>
    </Modal>
  );
}

/** PIN de 4-8 cifras para camareros; clave de 6+ caracteres para dueño y admin. */
function SecretField({ role, value, onChange }: { role: StaffRole; value: string; onChange: (v: string) => void }) {
  const pin = role === "cashier";
  return (
    <div>
      <label className="label">{pin ? "PIN (4 a 8 cifras, distinto para cada camarero)" : "Clave (6 caracteres o más)"}</label>
      <input
        required
        type="text"
        autoComplete="off"
        inputMode={pin ? "numeric" : undefined}
        pattern={pin ? "[0-9]{4,8}" : undefined}
        minLength={pin ? 4 : 6}
        maxLength={pin ? 8 : 72}
        className="input font-mono"
        value={value}
        onChange={(e) => onChange(pin ? e.target.value.replace(/\D/g, "") : e.target.value)}
      />
    </div>
  );
}

function ChangeSecret({ member, onClose, onSave }: { member: StaffMember; onClose: () => void; onSave: (secret: string) => Promise<void> }) {
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onClose={onClose} title={`${member.role === "cashier" ? "PIN" : "Clave"} de ${member.full_name}`}>
      <form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onSave(secret); setBusy(false); }}>
        <SecretField role={member.role} value={secret} onChange={setSecret} />
        <p className="text-xs text-muted">La anterior deja de valer al momento. Apúntala y dásela en persona.</p>
        <div className="mt-2 flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={busy}>{busy ? <Spinner className="size-4" /> : "Guardar"}</button>
        </div>
      </form>
    </Modal>
  );
}
