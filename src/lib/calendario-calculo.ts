/**
 * Calendario de pagos: reparte por día lo que todavía se debe. Sin acceso a datos, para poder probarlo.
 * - Solo cuenta el saldo pendiente de facturas aprobadas que tienen fecha límite.
 * - Las semanas van de lunes a domingo y se suman completas, aunque parte caiga en otro mes.
 */
import { seDebe, sumarDias, type Cuenta } from "@/lib/cuentas-calculo";
import { semanaDe } from "@/lib/gastos-calculo";

export type Grupo = { monto: number; cuentas: Cuenta[] };
export type Dia = Grupo & { fecha: string; delMes: boolean };
export type Semana = Grupo & { desde: string; hasta: string; actual: boolean; dias: Dia[] };

const agrupar = (cuentas: Cuenta[]): Grupo => ({ cuentas, monto: Math.round(cuentas.reduce((s, c) => s + c.saldo, 0) * 100) / 100 });

/** Mes (AAAA-MM) que queda n meses antes o después. */
export function moverMes(mes: string, n: number) {
  const total = Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)) - 1 + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

/** Lo pendiente que vence entre dos fechas, ambas incluidas. */
export const venceEntre = (cuentas: Cuenta[], desde: string, hasta: string) =>
  agrupar(cuentas.filter((c) => seDebe(c) && c.vence !== null && c.vence >= desde && c.vence <= hasta));

export function semanasDelMes(cuentas: Cuenta[], mes: string, hoy: string): Semana[] {
  const semanas: Semana[] = [];
  const siguiente = `${moverMes(mes, 1)}-01`;
  for (let desde = semanaDe(`${mes}-01`); desde < siguiente; desde = sumarDias(desde, 7)) {
    const hasta = sumarDias(desde, 6);
    const dias = Array.from({ length: 7 }, (_, i) => {
      const fecha = sumarDias(desde, i);
      return { fecha, delMes: fecha.startsWith(mes), ...venceEntre(cuentas, fecha, fecha) };
    });
    semanas.push({ desde, hasta, actual: desde <= hoy && hoy <= hasta, dias, ...venceEntre(cuentas, desde, hasta) });
  }
  return semanas;
}

/** Dinero que hace falta: lo vencido de semanas anteriores se suma a lo que vence en la semana actual. */
export function resumenCalendario(cuentas: Cuenta[], mes: string, hoy: string) {
  const lunes = semanaDe(hoy);
  return {
    semana: venceEntre(cuentas, "0000-01-01", sumarDias(lunes, 6)),
    atrasado: venceEntre(cuentas, "0000-01-01", sumarDias(lunes, -1)),
    vencido: venceEntre(cuentas, "0000-01-01", sumarDias(hoy, -1)),
    mes: venceEntre(cuentas, `${mes}-01`, `${mes}-31`),
    sinFecha: agrupar(cuentas.filter((c) => seDebe(c) && c.vence === null)),
  };
}
