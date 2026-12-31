"use client";

import { useSyncExternalStore } from "react";

const EVENTO = "preferencia-cambiada";
const memoria = new Map<string, string>();

const leer = (clave: string) => {
  try { return localStorage.getItem(clave) ?? ""; } catch { return memoria.get(clave) ?? ""; }
};
const suscribir = (avisar: () => void) => {
  window.addEventListener(EVENTO, avisar);
  window.addEventListener("storage", avisar);
  return () => { window.removeEventListener(EVENTO, avisar); window.removeEventListener("storage", avisar); };
};

/** Preferencia de pantalla guardada solo en este navegador. */
export function usePreferencia(clave: string): [string, (v: string) => void] {
  const valor = useSyncExternalStore(suscribir, () => leer(clave), () => "");
  const guardar = (v: string) => {
    try { localStorage.setItem(clave, v); } catch { memoria.set(clave, v); }
    window.dispatchEvent(new Event(EVENTO));
  };
  return [valor, guardar];
}
