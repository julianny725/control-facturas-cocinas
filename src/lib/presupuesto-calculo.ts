/**
 * Presupuesto semanal por cocina: reglas puras, compartidas por la pantalla y las alertas.
 * - Cuenta lo aprobado y lo que está por aprobar u observado (lo leído), para avisar a tiempo; las notas de crédito aprobadas restan.
 * - Rechazadas y posibles duplicados no cuentan.
 * - La semana va de lunes a domingo según la fecha de emisión (o la de recepción si no se leyó), igual que en Gastos.
 */
import { semanaDe } from "./gastos-calculo";

export const CLAVE_PRESUPUESTO = "presupuesto_cocinas";
export const AVISO_INICIAL = 80;
export const MONTO_MAXIMO = 100_000_000;

/** desde: lunes de la semana en que se fijó el monto. Un monto nuevo no juzga semanas anteriores. */
export type Limite = { monto: number; desde: string };
export type Presupuesto = { avisoPct: number; limites: Record<string, Limite> };

export type FacturaPresupuesto = { cocinaId: string; fecha: string; estado: string; totalOcr: number | null; totalAprobado: number | null };
export type NotaPresupuesto = { cocinaId: string; fecha: string; monto: number };
export type GastoSemana = { total: number; aprobado: number; porAprobar: number; creditos: number; facturas: number; sinTotal: number };
export type Nivel = "sin_limite" | "bien" | "cerca" | "superado";

const r2 = (n: number) => Math.round(n * 100) / 100;

export function leerPresupuesto(valor: unknown): Presupuesto {
  const v = (valor ?? {}) as { aviso_pct?: unknown; limites?: Record<string, { monto?: unknown; desde?: unknown }> };
  const limites: Record<string, Limite> = {};
  for (const [id, l] of Object.entries(v.limites ?? {})) {
    if (typeof l?.monto === "number" && l.monto > 0 && typeof l.desde === "string") limites[id] = { monto: l.monto, desde: l.desde };
  }
  return { avisoPct: typeof v.aviso_pct === "number" ? v.aviso_pct : AVISO_INICIAL, limites };
}

/** Aplica los montos escritos en la pantalla (null = sin límite). Lo que no cambió conserva su fecha de inicio. */
export function cambiarLimites(actual: Presupuesto, avisoPct: number, montos: Record<string, number | null>, semana: string): Presupuesto {
  const limites = { ...actual.limites };
  for (const [id, monto] of Object.entries(montos)) {
    if (monto === null) delete limites[id];
    else if (limites[id]?.monto !== monto) limites[id] = { monto, desde: semana };
  }
  return { avisoPct, limites };
}

export function sumarDias(fecha: string, dias: number) {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function gastoSemana(facturas: FacturaPresupuesto[], notas: NotaPresupuesto[], cocinaId: string, semana: string): GastoSemana {
  const g: GastoSemana = { total: 0, aprobado: 0, porAprobar: 0, creditos: 0, facturas: 0, sinTotal: 0 };
  for (const f of facturas) {
    if (f.cocinaId !== cocinaId || f.estado === "rechazada" || f.estado === "posible_duplicado" || semanaDe(f.fecha) !== semana) continue;
    const monto = f.estado === "aprobada" ? f.totalAprobado : f.totalOcr;
    g.facturas++;
    if (monto === null) g.sinTotal++;
    else if (f.estado === "aprobada") g.aprobado += monto;
    else g.porAprobar += monto;
  }
  for (const n of notas) if (n.cocinaId === cocinaId && semanaDe(n.fecha) === semana) g.creditos += n.monto;
  return { ...g, aprobado: r2(g.aprobado), porAprobar: r2(g.porAprobar), creditos: r2(g.creditos), total: r2(g.aprobado + g.porAprobar - g.creditos) };
}

export function nivelDe(total: number, monto: number | undefined, avisoPct: number): Nivel {
  if (!monto) return "sin_limite";
  if (total > monto) return "superado";
  return total >= (monto * avisoPct) / 100 ? "cerca" : "bien";
}
