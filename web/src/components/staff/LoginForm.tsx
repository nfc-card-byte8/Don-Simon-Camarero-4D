"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type Session } from "@/lib/api";
import { IS_DEMO } from "@/lib/config";
import type { LoginStaff, StaffRole } from "@/lib/types";
import { DemoBanner, ErrorBox, Spinner } from "@/components/ui";

function home(s: Session): string {
  const next = new URLSearchParams(window.location.search).get("next");
  if (next && next.startsWith("/") && !next.startsWith("//")) return next;
  return s.role === "admin" ? "/admin" : "/panel";
}

const TABS: [StaffRole, string][] = [["cashier", "Camarero"], ["owner", "Dueño"], ["admin", "Administrador"]];

/**
 * Acceso del personal SIN correo:
 *  · Camarero: elige su nombre y teclea su PIN.
 *  · Dueño / Administrador: sólo su clave.
 */
export default function LoginForm() {
  const router = useRouter();
  const [kind, setKind] = useState<StaffRole>("cashier");
  const [staff, setStaff] = useState<LoginStaff[] | null>(null);
  const [who, setWho] = useState<LoginStaff | null>(null);
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const secretRef = useRef<HTMLInputElement>(null);
  const [keys, setKeys] = useState<ReturnType<NonNullable<typeof api.demoKeys>>>();

  useEffect(() => {
    api.getSession().then((s) => s?.role && router.replace(home(s)));
    api.listLoginStaff().then(setStaff).catch((e) => setError((e as Error).message));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage: sólo en el navegador
    if (IS_DEMO) setKeys(api.demoKeys?.());
  }, [router]);

  function pick(k: StaffRole) {
    setKind(k);
    setWho(null);
    setSecret("");
    setError("");
  }

  async function submit() {
    if (!secret || (kind === "cashier" && !who)) return;
    setBusy(true);
    setError("");
    try {
      const s = await api.staffLogin(kind, secret, who?.user_id);
      setBusy(false); // la página puede quedar montada (Activity) al navegar
      router.replace(home(s));
    } catch (e) {
      setError((e as Error).message);
      setSecret("");
      setBusy(false);
      secretRef.current?.focus();
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-6 py-12">
      <div>
        <p className="text-sm font-semibold uppercase tracking-widest text-brand">Personal</p>
        <h1 className="mt-1 font-display text-3xl font-semibold">Don Simón</h1>
      </div>
      <DemoBanner />

      <div className="grid grid-cols-3 gap-2" role="tablist" aria-label="Tipo de acceso">
        {TABS.map(([k, l]) => (
          <button
            key={k}
            role="tab"
            aria-selected={kind === k}
            className={kind === k ? "btn-primary px-2" : "btn-secondary px-2"}
            onClick={() => pick(k)}
          >
            {l}
          </button>
        ))}
      </div>

      {kind === "cashier" && !who ? (
        <div className="card grid gap-2 p-4">
          <p className="text-sm font-semibold">¿Quién eres?</p>
          {!staff ? <Spinner /> : staff.length === 0 ? (
            <p className="text-sm text-muted">Aún no hay camareros con PIN. El dueño los da de alta en Ajustes → Personal.</p>
          ) : staff.map((s) => (
            <button key={s.user_id} className="btn-secondary justify-start" onClick={() => { setWho(s); setError(""); }}>
              {s.full_name}
            </button>
          ))}
          <ErrorBox>{error}</ErrorBox>
        </div>
      ) : (
        <form
          className="card grid gap-3 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {kind === "cashier" && who && (
            <div className="flex items-center justify-between">
              <p className="font-semibold">{who.full_name}</p>
              <button type="button" className="btn-ghost py-1 text-sm" onClick={() => { setWho(null); setSecret(""); setError(""); }}>Cambiar</button>
            </div>
          )}
          <div>
            <label className="label" htmlFor="secret">{kind === "cashier" ? "Tu PIN" : kind === "owner" ? "Clave del dueño" : "Clave de administrador"}</label>
            <input
              id="secret"
              ref={secretRef}
              type="password"
              autoFocus
              autoComplete="current-password"
              inputMode={kind === "cashier" ? "numeric" : undefined}
              pattern={kind === "cashier" ? "[0-9]*" : undefined}
              maxLength={kind === "cashier" ? 8 : 72}
              required
              className={kind === "cashier" ? "input text-center font-mono text-2xl tracking-[0.5em]" : "input"}
              value={secret}
              onChange={(e) => setSecret(kind === "cashier" ? e.target.value.replace(/\D/g, "") : e.target.value)}
            />
          </div>
          {kind === "cashier" && (
            <div className="grid grid-cols-3 gap-2" aria-hidden>
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0", "OK"].map((d) => (
                <button
                  key={d}
                  type={d === "OK" ? "submit" : "button"}
                  tabIndex={-1}
                  disabled={busy}
                  className={d === "OK" ? "btn-primary py-3 text-lg" : "btn-secondary py-3 text-lg"}
                  onClick={d === "OK" ? undefined : () => setSecret((v) => (d === "⌫" ? v.slice(0, -1) : (v + d).slice(0, 8)))}
                >
                  {d}
                </button>
              ))}
            </div>
          )}
          <ErrorBox>{error}</ErrorBox>
          {kind !== "cashier" && (
            <button className="btn-primary" disabled={busy}>{busy ? <Spinner className="size-4" /> : "Entrar"}</button>
          )}
          {kind === "cashier" && busy && <Spinner className="mx-auto size-5" />}
        </form>
      )}

      {keys && (
        <div className="card grid gap-1 p-4 text-sm">
          <p className="font-semibold">Claves de la demo</p>
          <p>Administrador: <code className="font-mono">{keys.admin}</code></p>
          <p>Dueño: <code className="font-mono">{keys.owner}</code></p>
          {keys.cashiers.map((c) => (
            <p key={c.name}>{c.name}: PIN <code className="font-mono">{c.pin}</code></p>
          ))}
        </div>
      )}
    </main>
  );
}
