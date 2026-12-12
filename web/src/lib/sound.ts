"use client";
// Sonidos de la caja con Web Audio (sin archivos). Los navegadores bloquean el
// audio hasta que la persona toca la página, así que hay que "desbloquearlo"
// con el primer clic/tecla; mientras tanto la caja muestra un aviso.

let ctx: AudioContext | null = null;
const listeners = new Set<() => void>();

function context(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    try {
      ctx = new AudioContext();
      ctx.onstatechange = () => listeners.forEach((l) => l());
    } catch {
      return null;
    }
  }
  return ctx;
}

export function audioUnlocked(): boolean {
  return context()?.state === "running";
}

/** Llamar desde un gesto del usuario (clic/tecla) para permitir el sonido. */
export function unlockAudio() {
  const c = context();
  if (c && c.state !== "running") c.resume().catch(() => {});
}

export function onAudioState(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function tone(freq: number, start: number, dur: number, peak: number, type: OscillatorType = "sine") {
  const c = context();
  if (!c || c.state !== "running") return;
  const t0 = c.currentTime + start;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  // ataque y caída suaves: suena a "campanita", no a alarma
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + 0.04);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

/** Aviso suave y corto para el pedido en efectivo (se repite en bucle desde la caja). */
export function softChime() {
  tone(659.25, 0, 1.1, 0.07); // mi
  tone(987.77, 0.22, 1.4, 0.05); // si
}

/** Aviso único: pago con tarjeta confirmado. */
export function paidChime() {
  tone(784, 0, 0.35, 0.12, "triangle");
  tone(1046.5, 0.16, 0.5, 0.1, "triangle");
}
