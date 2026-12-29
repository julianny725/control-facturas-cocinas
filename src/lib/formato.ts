/**
 * Formatos para República Dominicana. Se implementan a mano (sin Intl)
 * para que el servidor y el navegador produzcan exactamente el mismo texto.
 * Convención local: coma para miles y punto para decimales (RD$1,250.50).
 */
const miles = (n: number) => Math.round(Math.abs(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export const fmtN = (n: number) => (n < 0 ? "-" : "") + miles(n);
export const fmtRD = (n: number) => (n < 0 ? "-" : "") + "RD$" + miles(n);
export function fmtRDc(n: number) {
  const a = Math.abs(n);
  const s = n < 0 ? "-" : "";
  if (a >= 1e6) return `${s}RD$${(a / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, "")}M`;
  if (a >= 1e3) return `${s}RD$${Math.round(a / 1e3)}k`;
  return `${s}RD$${Math.round(a)}`;
}
export const fmtPct = (n: number, dec = 1) => `${n > 0 ? "+" : ""}${n.toFixed(dec)} %`;

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const OFFSET_RD = -4 * 3600000;
const local = (iso: string) => new Date(new Date(iso).getTime() + OFFSET_RD);
const dos = (n: number) => String(n).padStart(2, "0");

export const fmtFecha = (iso: string) => { const d = local(iso); return `${dos(d.getUTCDate())} ${MESES[d.getUTCMonth()]}`; };
export const fmtHora = (iso: string) => { const d = local(iso); const h = d.getUTCHours(); return `${h % 12 || 12}:${dos(d.getUTCMinutes())}\u00a0${h < 12 ? "a." : "p."}\u00a0m.`; };

/** Con centavos: RD$1,250.50 (para facturas individuales). */
export function fmtRD2(n: number) {
  const [ent, dec] = Math.abs(n).toFixed(2).split(".");
  return (n < 0 ? "-" : "") + "RD$" + ent.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + "." + dec;
}
/** Convierte lo que escribe el usuario ("1,180.50", "RD$ 1180") en número; null si está vacío o no es válido. */
export function leerMonto(t: string): number | null {
  const limpio = t.replace(/RD\$|\s|,/gi, "");
  if (!limpio) return null;
  const n = Number(limpio);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}
