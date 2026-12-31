/** Una línea de la caja chica: dinero que entra o sale a mano, o una factura enviada por el encargado. */
export type MovimientoCaja = {
  id: string; cocinaId: string; tipo: "entrega" | "retiro" | "gasto" | "sobrante" | "faltante" | "factura";
  /** Lo que de verdad suma o resta en la caja (0 si está anulado o la factura no cuenta). */
  monto: number;
  /** Lo que dice el papel; null si todavía no se leyó. */
  total: number | null;
  fecha: string; orden: string; detalle: string | null; motivoAnulacion: string | null;
  facturaId: string | null; documentoId: string | null;
  /** Situación de la factura en palabras; null en los demás movimientos. */
  situacion: string | null;
};
export type SaldoCaja = { cocinaId: string; fondo: number; saldo: number; aviso: number };
/** Conteo de efectivo que manda el encargado. */
export type CierreCaja = {
  id: string; cocinaId: string; contado: number; esperado: number; tieneFoto: boolean; nota: string | null; creado: string;
  revisado: boolean; ajustado: boolean; notaRevision: string | null;
  /** Facturas de antes del conteo que aún no se leen o deciden: el resultado puede cambiar. */
  pendientes: number;
};
export type FilaCierre = {
  id: string; cocina_id: string; contado: number; esperado: number; ruta_foto: string | null; nota: string | null; creado_en: string;
  revisado_en: string | null; ajustado: boolean; nota_revision: string | null; pendientes: number;
};
export const COLUMNAS_CIERRE = "id, cocina_id, contado, esperado, ruta_foto, nota, creado_en, revisado_en, ajustado, nota_revision, pendientes";
export const deCierre = (c: FilaCierre): CierreCaja => ({
  id: c.id, cocinaId: c.cocina_id, contado: Number(c.contado), esperado: Number(c.esperado), tieneFoto: !!c.ruta_foto, nota: c.nota, creado: c.creado_en,
  revisado: !!c.revisado_en, ajustado: c.ajustado, notaRevision: c.nota_revision, pendientes: Number(c.pendientes),
});
/** Más de cero: sobra dinero. Menos de cero: falta. */
export const diferencia = (c: { contado: number; esperado: number }) => Math.round((c.contado - c.esperado) * 100) / 100;
/** Los centavos no se cuentan: por menos de un peso se da por cuadrada. */
export const cuadra = (c: { contado: number; esperado: number }) => Math.abs(diferencia(c)) < 1;
/** Lo que hay que entregar para completar el fondo (0 si está completo). */
export const porReponer = (c: { fondo: number; saldo: number }) => Math.max(0, Math.round((c.fondo - c.saldo) * 100) / 100);
export const BUCKET_CAJA = "caja-chica";
export type FilaFacturaCaja = {
  documento_id: string; cocina_id: string; factura_id: string | null; codigo: string | null; proveedor: string | null; estado: string | null;
  recibido_en: string; fecha: string; total: number | null; reemplazada: boolean; monto: number;
};

/** La caja está por reponer cuando llega al monto del aviso (si no se fija, la quinta parte del fondo). */
export const quedaPoco = (c: { saldo: number; aviso: number }) => c.saldo <= c.aviso;
export const TIPO_CAJA = { entrega: "Dinero entregado", retiro: "Dinero retirado", gasto: "Gasto", sobrante: "Sobró en el cierre", faltante: "Faltó en el cierre", factura: "Factura" } as const;
/** dd/mm/aaaa a partir de una fecha sin hora (no pasa por zonas horarias). */
export const fechaCorta = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
export const hoyRD = (ahora: number) => new Date(ahora - 4 * 3600000).toISOString().slice(0, 10);
/** ¿Resta de la caja? */
export const resta = (m: MovimientoCaja) => m.tipo !== "entrega" && m.tipo !== "sobrante";
/** Anulado, o factura que no descuenta: se muestra tachado. */
export const noCuenta = (m: MovimientoCaja) => !!m.motivoAnulacion || (m.tipo === "factura" && m.total !== null && m.monto === 0 && m.total !== 0);
export const esGasto = (m: MovimientoCaja) => m.tipo === "gasto" || m.tipo === "factura";

export function deFactura(f: FilaFacturaCaja): MovimientoCaja {
  const total = f.total === null ? null : Number(f.total);
  const situacion = !f.factura_id ? "La foto se está leyendo: todavía no se descuenta"
    : f.estado === "rechazada" ? "Rechazada: no se descuenta"
    : f.reemplazada ? "Se envió una foto nueva: esta no se descuenta"
    : f.estado === "posible_duplicado" ? "Posible duplicado: no se descuenta hasta revisarla"
    : total === null ? "No se pudo leer el total: falta ponerlo"
    : f.estado === "aprobada" ? "Aprobada" : "Por revisar";
  return {
    id: f.documento_id, cocinaId: f.cocina_id, tipo: "factura", monto: Number(f.monto), total, fecha: f.fecha, orden: f.recibido_en,
    detalle: f.proveedor ?? f.codigo ?? "Factura nueva", motivoAnulacion: null, facturaId: f.factura_id, documentoId: f.documento_id, situacion,
  };
}
/** Lo más reciente primero. */
export const ordenar = (l: MovimientoCaja[]) => l.sort((a, b) => b.fecha.localeCompare(a.fecha) || Date.parse(b.orden) - Date.parse(a.orden));
