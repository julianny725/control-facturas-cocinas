export const BUCKET_ESPERA = "por-asignar";
export const MAXIMO_POR_TANDA = 30;

/** Archivo que todavía no llega a una cocina. */
export type SubidaPendiente = {
  id: string; nombre: string; creado: string; estado: "en_cola" | "leyendo" | "por_asignar" | "error"; motivo: string | null; sugerida: string | null;
  suplidor: string | null; categoria: string | null; total: number | null;
};
/** Factura ya dirigida. factura = null mientras se termina de crear. */
export type SubidaDirigida = {
  id: string; nombre: string; creado: string; cocinaId: string;
  /** Compra de Betaagro: para qué cocina fue. */
  paraCocina: string | null;
  factura: { id: string; codigo: string; estado: string; duplicada: boolean; suplidor: string | null; rnc: string | null; categoria: string | null; total: number | null; fecha: string | null } | null;
};
