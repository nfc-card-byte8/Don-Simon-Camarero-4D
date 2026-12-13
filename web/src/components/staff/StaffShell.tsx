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
      <div className="staff min-h-dvh text-ink">
        <header className="no-print sticky top-0 z-30 border-b border-line bg-paper/80 shadow-[0_1px_0_rgb(255_255_255/0.6)_inset] backdrop-blur-md">
          <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 sm:gap-6">
            <BrandBadge />
            <nav className="flex flex-1 gap-1 overflow-x-auto py-3 [scrollbar-width:none]">
              {items.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  className={`shrink-0 rounded-full px-4 py-1.5 text-[15px] font-medium transition duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${isActive(n.href) ? "bg-ink text-cream shadow-[0_6px_14px_-6px_rgb(59_36_23/0.6)]" : "text-ink/70 hover:bg-gold-soft hover:text-ink"}`}
                >
                  {n.label}
                </Link>
              ))}
            </nav>
            <div className="hidden items-center gap-2.5 rounded-full border border-line bg-paper py-1 pl-1 pr-4 shadow-sm sm:flex">
              <span aria-hidden className="grid size-8 place-items-center rounded-full bg-gradient-to-br from-gold-soft to-brand-soft font-display text-lg font-bold text-brand-dark ring-1 ring-gold/40">
                {initial(session.name ?? session.email)}
              </span>
              <div className="text-xs leading-tight">
                <div className="font-semibold">{session.name ?? session.email}</div>
                <div className="text-muted">{roleName}</div>
              </div>
            </div>
            <button className="btn-ghost gap-1.5 rounded-full px-3 py-1.5 text-sm hover:bg-ember-soft hover:text-ember" onClick={() => api.signOut().then(() => router.replace("/login"))}>
              <LogoutIcon /> Salir
            </button>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 pb-8 pt-6 sm:pt-12">
          <div className="mb-3"><DemoBanner /></div>
          {children}
        </main>
      </div>
    </Ctx.Provider>
  );
}

/** Logo en tarjeta que "cuelga" de la cabecera, como en la carta NFC. */
function BrandBadge() {
  return (
    <Link
      href="/panel"
      className="group relative z-10 -mb-3 flex shrink-0 items-center gap-3 self-start rounded-b-3xl border border-t-0 border-line bg-paper px-2.5 py-2 shadow-[0_14px_30px_-14px_rgb(59_36_23/0.45)] transition hover:shadow-[0_18px_34px_-14px_rgb(59_36_23/0.5)] sm:-mb-8 sm:px-5 sm:py-3"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- logo pequeño y estático */}
      <img src="/logo-don-simon.webp" alt="" width={56} height={56} className="size-10 rounded-full bg-white ring-2 ring-gold/50 ring-offset-2 ring-offset-paper transition duration-500 group-hover:rotate-[-6deg] sm:size-14" />
      <span className="hidden leading-tight sm:block">
        <span className="block font-display text-[28px] font-bold leading-none">Don Simón</span>
        <span className="mt-1 block text-xs tracking-wide text-muted">Empanadas Criollas · Artesanal</span>
      </span>
      <span className="sr-only sm:hidden">Don Simón</span>
    </Link>
  );
}

function initial(name: string | null | undefined) {
  return (name ?? "?").trim().charAt(0).toUpperCase() || "?";
}

function LogoutIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 17 5-5-5-5" />
      <path d="M21 12H9" />
    </svg>
  );
}
