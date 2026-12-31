import "server-only";
import { createHash, randomBytes } from "node:crypto";

/** Token aleatorio de 256 bits para el enlace personal. Solo se guarda su hash. */
export function nuevoToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Convierte lo que haya en una variable de entorno en un origen https válido, o null si no sirve en un teléfono. */
function origenPublico(valor: string | undefined) {
  const v = valor?.trim();
  if (!v) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    return /^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(url.hostname) ? null : url.origin;
  } catch {
    return null;
  }
}

/**
 * Dirección pública de la app para los enlaces que se envían a otras personas.
 * En Vercel manda el dominio de producción que informa la propia plataforma: así un
 * NEXT_PUBLIC_APP_URL ausente o mal escrito no produce enlaces a localhost.
 */
export function urlBase() {
  return origenPublico(process.env.VERCEL_PROJECT_PRODUCTION_URL)
    ?? origenPublico(process.env.NEXT_PUBLIC_APP_URL)
    ?? "http://localhost:3000";
}

/** Número para wa.me: solo dígitos; los números dominicanos de 10 dígitos reciben el prefijo 1. */
export function numeroWhatsApp(n: string | null | undefined) {
  const d = (n ?? "").replace(/\D/g, "");
  if (d.length === 10 && /^(809|829|849)/.test(d)) return "1" + d;
  return d.length >= 11 ? d : "";
}
