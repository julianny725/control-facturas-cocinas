import { AHORA_DEMO } from "./demo-data";

const DIA = 86400000;
const OFFSET_RD = -4 * 3600000; // República Dominicana: UTC-4 sin horario de verano

/** Inicio (lunes 00:00, hora RD) de la semana que contiene `t`. */
export function inicioSemana(t: number) {
  const local = t + OFFSET_RD;
  const dia = Math.floor(local / DIA);
  const dow = (new Date(dia * DIA).getUTCDay() + 6) % 7; // 0 = lunes
  return (dia - dow) * DIA - OFFSET_RD;
}

export function inicioMes(t: number, delta = 0) {
  const d = new Date(t + OFFSET_RD);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + delta, 1) - OFFSET_RD;
}

export type ClavePeriodo = "semana" | "semana-anterior" | "mes" | "trimestre" | "anio" | "12m";

export const PERIODOS: { clave: ClavePeriodo; etiqueta: string }[] = [
  { clave: "semana", etiqueta: "Semana vigente" },
  { clave: "semana-anterior", etiqueta: "Semana anterior" },
  { clave: "mes", etiqueta: "Este mes" },
  { clave: "trimestre", etiqueta: "Últimos 3 meses" },
  { clave: "anio", etiqueta: "Este año" },
  { clave: "12m", etiqueta: "Últimos 12 meses" },
];

export function rangoPeriodo(clave: ClavePeriodo, ahora = AHORA_DEMO.getTime()): [number, number] {
  const sem = inicioSemana(ahora);
  switch (clave) {
    case "semana": return [sem, ahora];
    case "semana-anterior": return [sem - 7 * DIA, sem];
    case "mes": return [inicioMes(ahora), ahora];
    case "trimestre": return [inicioMes(ahora, -2), ahora];
    case "anio": {
      const y = new Date(ahora + OFFSET_RD).getUTCFullYear();
      return [Date.UTC(y, 0, 1) - OFFSET_RD, ahora];
    }
    case "12m": return [ahora - 365 * DIA, ahora];
  }
}

/** Rango anterior equivalente, para comparar variaciones. */
export function rangoAnterior([a, b]: [number, number]): [number, number] {
  return [a - (b - a), a];
}

export const SEMANA_MS = 7 * DIA;

/** Hora actual del servidor (separada para que los componentes no llamen a Date.now() al renderizar). */
export const ahoraServidor = () => Date.now();

/** Fecha de hoy en República Dominicana (AAAA-MM-DD). */
export const hoyRD = (t = Date.now()) => new Date(t + OFFSET_RD).toISOString().slice(0, 10);
