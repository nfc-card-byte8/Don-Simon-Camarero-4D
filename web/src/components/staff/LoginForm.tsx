"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type Session } from "@/lib/api";
import { IS_DEMO } from "@/lib/config";
import type { StaffRole } from "@/lib/types";
import { DemoBanner, ErrorBox, Spinner } from "@/components/ui";

function home(s: Session): string {
  const next = new URLSearchParams(window.location.search).get("next");
  if (next && next.startsWith("/") && !next.startsWith("//")) return next;
  return s.role === "admin" ? "/admin" : "/panel";
}

export default function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.getSession().then((s) => s?.role && router.replace(home(s)));
  }, [router]);

  async function go(fn: () => Promise<Session>) {
    setBusy(true);
    setError("");
    try {
      const s = await fn();
      if (!s.role) {
        setError("Tu usuario no está dado de alta como personal del local.");
        await api.signOut();
        setBusy(false);
        return;
      }
      setBusy(false); // la página puede quedar montada (Activity) al navegar
      router.replace(home(s));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-6 py-12">
      <div>
        <p className="text-sm font-semibold uppercase tracking-widest text-brand">Personal</p>
        <h1 className="mt-1 font-display text-3xl font-semibold">Don Simón</h1>
      </div>
      <DemoBanner />
      {IS_DEMO && (
        <div className="card grid gap-2 p-4">
          <p className="text-sm font-semibold">Entrar en la demo como…</p>
          {([["cashier", "Caja (camarero)"], ["owner", "Dueño"], ["admin", "Administrador (nosotros)"]] as [StaffRole, string][]).map(([r, l]) => (
            <button key={r} disabled={busy} className="btn-secondary justify-start" onClick={() => go(() => api.demoSignIn!(r))}>{l}</button>
          ))}
        </div>
      )}
      <form
        className="card grid gap-3 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          go(() => api.signIn(email, password));
        }}
      >
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="username" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="password">Contraseña</label>
          <input id="password" type="password" autoComplete="current-password" required className="input" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <ErrorBox>{error}</ErrorBox>
        <button className="btn-primary" disabled={busy}>{busy ? <Spinner className="size-4" /> : "Entrar"}</button>
      </form>
    </main>
  );
}
