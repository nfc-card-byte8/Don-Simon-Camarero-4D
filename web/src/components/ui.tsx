"use client";
import { useEffect, type ReactNode } from "react";
import { IS_DEMO } from "@/lib/config";
import type { OrderStatus } from "@/lib/types";

export function DemoBanner() {
  if (!IS_DEMO) return null;
  return (
    <div className="no-print rounded-xl bg-warn-soft px-3 py-2 text-xs text-warn">
      <strong>Modo demo:</strong> datos de ejemplo guardados en este navegador. Configura Supabase para usar datos reales.
    </div>
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      aria-label="Cargando"
      className={`inline-block size-5 animate-spin rounded-full border-2 border-current border-r-transparent align-middle ${className}`}
    />
  );
}

export function Loading({ label = "Cargando…" }: { label?: string }) {
  return (
    <div className="flex min-h-[40vh] items-center justify-center gap-3 text-muted">
      <Spinner /> <span>{label}</span>
    </div>
  );
}

export function ErrorBox({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{children}</div>;
}

const STATUS_STYLE: Record<OrderStatus, string> = {
  pending: "bg-warn-soft text-warn",
  confirmed: "bg-info-soft text-info",
  ready: "bg-ok-soft text-ok",
  served: "bg-black/5 text-muted",
  cancelled: "bg-red-50 text-red-700",
};
export const STATUS_ES: Record<OrderStatus, string> = {
  pending: "Pendiente de cobro",
  confirmed: "En cocina",
  ready: "Listo para llevar",
  served: "Servido",
  cancelled: "Anulado",
};
export function StatusChip({ status, label }: { status: OrderStatus; label?: string }) {
  return <span className={`chip ${STATUS_STYLE[status]}`}>{label ?? STATUS_ES[status]}</span>;
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="no-print fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl bg-paper p-5 shadow-xl sm:rounded-3xl ${wide ? "sm:max-w-2xl" : "sm:max-w-md"}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="font-display text-xl font-semibold">{title}</h2>
          <button onClick={onClose} className="btn-ghost -mr-2 px-2" aria-label="Cerrar">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition disabled:opacity-50 ${checked ? "bg-brand" : "bg-black/20"}`}
    >
      <span className={`inline-block size-5 rounded-full bg-white shadow transition ${checked ? "translate-x-5" : "translate-x-0.5"}`} />
    </button>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="no-print mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight">{title}</h1>
        {subtitle && <div className="mt-1 text-sm text-muted">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
