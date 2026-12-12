"use client";
import { useCallback, useEffect, useState } from "react";
import type { CartLine } from "./types";

/** Carrito por mesa, guardado en el móvil (sobrevive a recargas). */
export function useCart(token: string) {
  const key = `dsc-cart-${token}`;
  const [lines, setLines] = useState<CartLine[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- hidratar desde localStorage
      setLines(JSON.parse(localStorage.getItem(key) ?? "[]"));
    } catch {}
    setLoaded(true);
  }, [key]);

  useEffect(() => {
    if (loaded) localStorage.setItem(key, JSON.stringify(lines));
  }, [key, lines, loaded]);

  const add = useCallback((product_id: string, notes = "") => {
    setLines((ls) => {
      const i = ls.findIndex((l) => l.product_id === product_id && l.notes === notes);
      if (i >= 0) return ls.map((l, j) => (j === i ? { ...l, quantity: Math.min(50, l.quantity + 1) } : l));
      return [...ls, { product_id, quantity: 1, notes }];
    });
  }, []);
  const setQty = useCallback((index: number, quantity: number) => {
    setLines((ls) => (quantity <= 0 ? ls.filter((_, j) => j !== index) : ls.map((l, j) => (j === index ? { ...l, quantity: Math.min(50, quantity) } : l))));
  }, []);
  const setNotes = useCallback((index: number, notes: string) => {
    setLines((ls) => ls.map((l, j) => (j === index ? { ...l, notes: notes.slice(0, 200) } : l)));
  }, []);
  const clear = useCallback(() => setLines([]), []);
  const removeProduct = useCallback((product_id: string) => setLines((ls) => ls.filter((l) => l.product_id !== product_id)), []);

  return { lines, loaded, add, setQty, setNotes, clear, removeProduct };
}

/** Pedidos hechos desde este móvil en esta mesa (para "Mis pedidos"). */
export function getMyOrders(token: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(`dsc-orders-${token}`) ?? "[]");
  } catch {
    return [];
  }
}
export function rememberOrder(token: string, orderId: string) {
  const xs = getMyOrders(token).filter((x) => x !== orderId);
  localStorage.setItem(`dsc-orders-${token}`, JSON.stringify([orderId, ...xs].slice(0, 20)));
}
