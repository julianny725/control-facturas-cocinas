/** Movimiento de caja chica. Los anulados se muestran tachados y no cuentan en el saldo. */
export type MovimientoCaja = {
  id: string; cocinaId: string; tipo: "entrega" | "retiro" | "gasto"; monto: number; fecha: string; detalle: string | null;
  tieneFoto: boolean; persona: string | null; motivoAnulacion: string | null;
};
export type SaldoCaja = { cocinaId: string; fondo: number; saldo: number };
export const BUCKET_CAJA = "caja-chica";
/** Queda poco cuando hay la quinta parte del fondo o menos. */
export const quedaPoco = (c: { fondo: number; saldo: number }) => c.saldo <= c.fondo * 0.2;
export const TIPO_CAJA = { entrega: "Dinero entregado", retiro: "Dinero retirado", gasto: "Gasto" } as const;
/** dd/mm/aaaa a partir de una fecha sin hora (no pasa por zonas horarias). */
export const fechaCorta = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
export const hoyRD = (ahora: number) => new Date(ahora - 4 * 3600000).toISOString().slice(0, 10);
