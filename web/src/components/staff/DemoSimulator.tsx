"use client";
import { useEffect, useState } from "react";
import { demoSimulateOrder, demoSimulatorTick } from "@/lib/api-demo";
import { Toggle } from "@/components/ui";

type Rate = "off" | "calm" | "normal" | "rush";
// segundos medios entre pedidos
const RATES: Record<Exclude<Rate, "off">, { label: string; every: number }> = {
  calm: { label: "Tranquilo (~1 cada 45 s)", every: 45 },
  normal: { label: "Normal (~1 cada 20 s)", every: 20 },
  rush: { label: "Hora punta (~1 cada 7 s)", every: 7 },
};

/** Sólo en modo demo: genera clientes pidiendo desde las 31 mesas para ver la caja bajo carga. */
export function DemoSimulator() {
  const [rate, setRate] = useState<Rate>("off");
  const [kitchen, setKitchen] = useState(true);

  useEffect(() => {
    const r = localStorage.getItem("dsc-sim-rate") as Rate | null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- preferencia guardada
    if (r) setRate(r);
    setKitchen(localStorage.getItem("dsc-sim-kitchen") !== "0");
  }, []);

  useEffect(() => {
    if (rate === "off") return;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      // intervalo aleatorio alrededor de la media (entre 0,3x y 1,7x)
      const ms = RATES[rate].every * 1000 * (0.3 + Math.random() * 1.4);
      timer = setTimeout(async () => {
        await demoSimulateOrder();
        schedule();
      }, ms);
    };
    demoSimulateOrder();
    schedule();
    return () => clearTimeout(timer);
  }, [rate]);

  useEffect(() => {
    if (rate === "off") return;
    const id = setInterval(() => demoSimulatorTick({ kitchen }), 10000);
    return () => clearInterval(id);
  }, [rate, kitchen]);

  return (
    <div className="no-print mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-warn/40 bg-paper px-4 py-3 text-sm">
      <span className="font-semibold">🧪 Simulador de clientes (demo, 31 mesas)</span>
      <select
        className="input w-auto py-1.5"
        value={rate}
        onChange={(e) => {
          const r = e.target.value as Rate;
          localStorage.setItem("dsc-sim-rate", r);
          setRate(r);
        }}
      >
        <option value="off">Apagado</option>
        {Object.entries(RATES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
      </select>
      <label className="flex items-center gap-2">
        <Toggle
          checked={kitchen}
          onChange={(v) => {
            localStorage.setItem("dsc-sim-kitchen", v ? "1" : "0");
            setKitchen(v);
          }}
          label="Simular cocina"
        />
        Cocina avisa sola (2-5 min)
      </label>
      {rate !== "off" && <span className="chip bg-ok-soft text-ok"><span className="size-2 animate-pulse rounded-full bg-ok" /> generando pedidos</span>}
    </div>
  );
}
