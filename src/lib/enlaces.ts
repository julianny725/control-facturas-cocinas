import "server-only";
import { createHash, randomBytes } from "node:crypto";

/** Token aleatorio de 256 bits para el enlace personal. Solo se guarda su hash. */
export function nuevoToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function urlBase() {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/** Número para wa.me: solo dígitos; los números dominicanos de 10 dígitos reciben el prefijo 1. */
export function numeroWhatsApp(n: string | null | undefined) {
  const d = (n ?? "").replace(/\D/g, "");
  if (d.length === 10 && /^(809|829|849)/.test(d)) return "1" + d;
  return d.length >= 11 ? d : "";
}
