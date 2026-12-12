"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { api, type Session } from "@/lib/api";
import type { StaffRole } from "@/lib/types";
import { DemoBanner, Loading } from "@/components/ui";

const Ctx = createContext<Session | null>(null);
export const useStaff = () => useContext(Ctx)!;
export const isManager = (r: StaffRole | null | undefined) => r === "owner" || r === "admin";

const NAV: { href: string; label: string; roles: StaffRole[] }[] = [
  { href: "/panel", label: "Caja", roles: ["cashier", "owner", "admin"] },
  { href: "/panel/carta", label: "Carta", roles: ["cashier", "owner", "admin"] },
  { href: "/panel/mesas", label: "Mesas y QR", roles: ["owner", "admin"] },
  { href: "/panel/informes", label: "Informes", roles: ["owner", "admin"] },
  { href: "/panel/ajustes", label: "Ajustes", roles: ["owner", "admin"] },
  { href: "/admin", label: "Personal", roles: ["admin"] },
  { href: "/admin/sistema", label: "Sistema", roles: ["admin"] },
];

export function StaffShell({ children, roles }: { children: ReactNode; roles: StaffRole[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  const check = useCallback(async () => {
    const s = await api.getSession();
    setSession(s);
    if (!s) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [router, pathname]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- comprobar sesión al montar
    check();
    return api.onAuthChange(check);
  }, [check]);

  if (session === undefined || session === null) return <Loading />;
  if (!session.role || !roles.includes(session.role)) {
    return (
      <div className="mx-auto max-w-md px-6 py-20 text-center">
        <h1 className="font-display text-2xl font-semibold">Sin acceso</h1>
        <p className="mt-2 text-muted">
          {session.role ? "Tu usuario no tiene permiso para esta sección." : "Tu usuario no está dado de alta como personal del local (o está desactivado)."}
        </p>
        <div className="mt-6 flex justify-center gap-2">
          {session.role && <Link href="/panel" className="btn-secondary">Ir a la caja</Link>}
          <button className="btn-ghost" onClick={() => api.signOut().then(() => router.replace("/login"))}>Cerrar sesión</button>
        </div>
      </div>
    );
  }

  const items = NAV.filter((n) => n.roles.includes(session.role!));
  const roleName = { admin: "Administrador", owner: "Dueño", cashier: "Caja" }[session.role];
  const isActive = (href: string) => (href === "/panel" || href === "/admin" ? pathname === href : pathname.startsWith(href));

  return (
    <Ctx.Provider value={session}>
      <div className="min-h-dvh">
        <header className="no-print sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur">
          <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-2">
            <Link href="/panel" className="font-display text-lg font-semibold">Don Simón</Link>
            <nav className="flex flex-1 gap-1 overflow-x-auto [scrollbar-width:none]">
              {items.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium ${isActive(n.href) ? "bg-ink text-white" : "text-muted hover:bg-black/5"}`}
                >
                  {n.label}
                </Link>
              ))}
            </nav>
            <div className="hidden text-right text-xs leading-tight sm:block">
              <div className="font-semibold">{session.name ?? session.email}</div>
              <div className="text-muted">{roleName}</div>
            </div>
            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => api.signOut().then(() => router.replace("/login"))}>Salir</button>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-5">
          <div className="mb-3"><DemoBanner /></div>
          {children}
        </main>
      </div>
    </Ctx.Provider>
  );
}
