/**
 * Cuentas por pagar: qué se debe, a quién y cuándo vence. Sin acceso a datos, para poder probarlo.
 * - Se debe = total aprobado − notas de crédito aprobadas − pagos no anulados. Debe dar lo mismo que app.saldo_factura().
 * - Vence = fecha puesta a mano; si no hay, fecha de la factura + días de crédito del suplidor.
 * - La fecha de vencimiento leída de la foto NO se usa sola: suele ser la del NCF (31 de diciembre), no la del pago.
 */
export type Situacion = "vencida" | "por_vencer" | "al_dia" | "sin_fecha" | "pagada" | "a_favor";
export type Pago = {
  id: string; facturaId: string; fecha: string; monto: number; metodo: string; referencia: string | null;
  registradoPor: string | null; anulado: boolean; motivoAnulacion: string | null;
};
export type FacturaBase = {
  id: string; codigo: string; cocinaId: string; proveedor: string; rnc: string | null; ncf: string | null;
  emision: string | null; fechaLeida: string | null; total: number; creditos: number;
};
export type Cuenta = Omit<FacturaBase, "fechaLeida"> & {
  clave: string; pagado: number; saldo: number; vence: string | null; origenVence: "manual" | "plazo" | null; sugerida: string | null;
  dias: number | null; situacion: Situacion; pagos: Pago[];
};
export type CuentaSuplidor = { clave: string; nombre: string; rnc: string | null; plazo: number | null; facturas: number; saldo: number; vencido: number; proxima: string | null };

export const DIAS_AVISO = 7;
const r2 = (n: number) => Math.round(n * 100) / 100;
const ms = (d: string) => Date.parse(`${d}T12:00:00Z`);
export const sumarDias = (d: string, n: number) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
export const diasEntre = (a: string, b: string) => Math.round((ms(b) - ms(a)) / 86400000);
export const claveSuplidor = (rnc: string | null, nombre: string) => rnc ?? `nombre:${nombre.trim().toLowerCase()}`;

/** Fecha leída que sí parece de pago: posterior a la factura, a no más de 120 días y distinta del 31 de diciembre. */
export function fechaSugerida(emision: string | null, leida: string | null) {
  if (!emision || !leida || leida.endsWith("-12-31")) return null;
  const d = diasEntre(emision, leida);
  return d > 0 && d <= 120 ? leida : null;
}

export function construirCuentas(facturas: FacturaBase[], pagos: Pago[], plazos: Map<string, number>, manuales: Map<string, string>, hoy: string): Cuenta[] {
  const porFactura = new Map<string, Pago[]>();
  for (const p of pagos) porFactura.set(p.facturaId, [...(porFactura.get(p.facturaId) ?? []), p]);
  return facturas.map(({ fechaLeida, ...f }) => {
    const suyos = porFactura.get(f.id) ?? [];
    const pagado = r2(suyos.reduce((s, p) => s + (p.anulado ? 0 : p.monto), 0));
    const saldo = r2(f.total - f.creditos - pagado);
    const manual = manuales.get(f.id) ?? null;
    const plazo = f.rnc ? plazos.get(f.rnc) : undefined;
    const vence = manual ?? (f.emision && plazo !== undefined ? sumarDias(f.emision, plazo) : null);
    const dias = vence ? diasEntre(hoy, vence) : null;
    const situacion: Situacion = saldo < 0 ? "a_favor" : saldo === 0 ? "pagada"
      : dias === null ? "sin_fecha" : dias < 0 ? "vencida" : dias <= DIAS_AVISO ? "por_vencer" : "al_dia";
    return {
      ...f, clave: claveSuplidor(f.rnc, f.proveedor), pagado, saldo, vence, origenVence: manual ? "manual" as const : vence ? "plazo" as const : null,
      sugerida: vence ? null : fechaSugerida(f.emision, fechaLeida), dias, situacion, pagos: suyos,
    };
  }).sort((a, b) => (a.vence ?? "9999").localeCompare(b.vence ?? "9999") || (a.emision ?? "9999").localeCompare(b.emision ?? "9999") || a.codigo.localeCompare(b.codigo));
}

export const seDebe = (c: Cuenta) => c.saldo > 0;

export function totales(cuentas: Cuenta[]) {
  const t = { deuda: 0, facturas: 0, vencido: 0, vencidas: 0, pronto: 0, prontas: 0, sinFecha: 0, sinFechas: 0 };
  for (const c of cuentas) {
    if (!seDebe(c)) continue;
    t.deuda += c.saldo; t.facturas++;
    if (c.situacion === "vencida") { t.vencido += c.saldo; t.vencidas++; }
    if (c.situacion === "por_vencer") { t.pronto += c.saldo; t.prontas++; }
    if (c.situacion === "sin_fecha") { t.sinFecha += c.saldo; t.sinFechas++; }
  }
  return { ...t, deuda: r2(t.deuda), vencido: r2(t.vencido), pronto: r2(t.pronto), sinFecha: r2(t.sinFecha) };
}

/** Suplidores a los que se les debe, del que más al que menos. */
export function porSuplidor(cuentas: Cuenta[], plazos: Map<string, number>): CuentaSuplidor[] {
  const m = new Map<string, CuentaSuplidor>();
  for (const c of cuentas) {
    if (!seDebe(c)) continue;
    const s = m.get(c.clave) ?? { clave: c.clave, nombre: c.proveedor, rnc: c.rnc, plazo: c.rnc ? plazos.get(c.rnc) ?? null : null, facturas: 0, saldo: 0, vencido: 0, proxima: null };
    s.facturas++; s.saldo = r2(s.saldo + c.saldo);
    if (c.situacion === "vencida") s.vencido = r2(s.vencido + c.saldo);
    if (c.vence && (!s.proxima || c.vence < s.proxima)) s.proxima = c.vence;
    m.set(c.clave, s);
  }
  return [...m.values()].sort((a, b) => b.saldo - a.saldo || a.nombre.localeCompare(b.nombre));
}
