import Link from "next/link";
import { IS_DEMO } from "@/lib/config";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 px-6 py-12">
      <div>
        {/* eslint-disable-next-line @next/next/no-img-element -- logo pequeño y estático */}
        <img src="/sello-don-simon.webp" alt="" width={112} height={112} className="mb-4 size-28 drop-shadow-[0_4px_10px_rgb(59_36_23/0.25)]" />
        <p className="text-sm font-semibold uppercase tracking-widest text-brand">Camarero 4D</p>
        <h1 className="mt-2 font-display text-4xl font-semibold">Don Simón</h1>
        <p className="mt-3 text-muted">
          Escanea el código QR o acerca el móvil a la pegatina NFC de tu mesa para ver la carta y pedir.
        </p>
      </div>
      <div className="grid gap-3">
        <Link href="/login" className="btn-secondary">Acceso personal</Link>
        <DemoLinks />
      </div>
    </main>
  );
}

function DemoLinks() {
  if (!IS_DEMO) return null;
  return (
    <div className="card p-4 text-sm">
      <p className="font-semibold">Probar la demo</p>
      <p className="mt-1 text-muted">Abre la mesa en una pestaña y la caja en otra para ver los pedidos llegar en directo.</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Link href="/m/demo-mesa-3" className="btn-primary">Mesa 3 (cliente)</Link>
        <Link href="/login" className="btn-secondary">Caja / administrador</Link>
      </div>
    </div>
  );
}
