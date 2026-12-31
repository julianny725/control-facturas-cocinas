/** Una línea de la caja chica: dinero que entra o sale a mano, o una factura enviada por el encargado. */
export type MovimientoCaja = {
  id: string; cocinaId: string; tipo: "entrega" | "retiro" | "gasto" | "factura";
  /** Lo que de verdad suma o resta en la caja (0 si está anulado o la factura no cuenta). */
  monto: number;
  /** Lo que dice el papel; null si todavía no se leyó. */
  total: number | null;
  fecha: string; orden: string; detalle: string | null; motivoAnulacion: string | null;
  facturaId: string | null; documentoId: string | null;
  /** Situación de la factura en palabras; null en los demás movimientos. */
  situacion: string | null;
};
export type SaldoCaja = { cocinaId: string; fondo: number; saldo: number };
export type FilaFacturaCaja = {
  documento_id: string; cocina_id: string; factura_id: string | null; codigo: string | null; proveedor: string | null; estado: string | null;
  recibido_en: string; fecha: string; total: number | null; reemplazada: boolean; monto: number;
};

/** Queda poco cuando hay la quinta parte del fondo o menos. */
export const quedaPoco = (c: { fondo: number; saldo: number }) => c.saldo <= c.fondo * 0.2;
export const TIPO_CAJA = { entrega: "Dinero entregado", retiro: "Dinero retirado", gasto: "Gasto", factura: "Factura" } as const;
/** dd/mm/aaaa a partir de una fecha sin hora (no pasa por zonas horarias). */
export const fechaCorta = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
export const hoyRD = (ahora: number) => new Date(ahora - 4 * 3600000).toISOString().slice(0, 10);
/** ¿Resta de la caja? (la entrega suma) */
export const resta = (m: MovimientoCaja) => m.tipo !== "entrega";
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
