import type { Cocina } from "./cocinas";

/** Tipos compartidos entre servidor y navegador para el módulo de facturas. */

export type FilaFactura = {
  id: string;
  codigo: string;
  cocinaId: string;
  estado: string;              // valor de la base: pendiente_revision, aprobada…
  proveedor: string | null;
  rnc: string | null;
  ncf: string | null;
  total: number | null;
  emision: string | null;      // AAAA-MM-DD
  recibido: string;            // ISO
  confianza: number | null;
  encargado: string;
  categoria: string | null;
};

export type DocumentoSinFactura = {
  id: string;
  nombre: string;
  cocinaId: string;
  recibido: string;
  encargado: string;
  lectura: { estado: string; error: string | null; intento: number; iniciado: string } | null;
};

export type CampoOcr = { valor: string | number | null; confianza: number | null };
export type Verificacion = { regla: string; resultado: "coincide" | "no_coincide" | "sin_datos"; detalle: string };

export type LineaDetalle = {
  linea: number; descripcion: string | null; cantidad: number | null; unidad: string | null;
  precio_unitario: number | null; subtotal: number | null; itbis: number | null; descuento: number | null; anulada: boolean; confianza: number | null;
};

export type Hallazgo = { codigo: string; gravedad: "alta" | "media" | "baja" | "ok"; grupo: "rnc" | "fecha" | "ncf" | "duplicado" | "monto"; mensaje: string; relacionada?: string };
export type Auditoria = { semaforo: "verde" | "amarillo" | "rojo"; sugerido: string; hallazgos: Hallazgo[]; explicacion: string | null; fecha: string };

export const GRUPO_HALLAZGO: Record<Hallazgo["grupo"], string> = { rnc: "RNC", fecha: "Fechas", ncf: "NCF", duplicado: "Duplicados", monto: "Montos" };

export type DetalleFactura = {
  id: string;
  codigo: string;
  estado: string;
  cocinaId: string;
  cocinaNombre: string;
  /** Solo en compras de Betaagro: para qué cocina fue y entre cuáles elegir. */
  compra: { paraCocina: string | null; cocinas: Cocina[] } | null;
  encargado: string;
  /** false: la subió administración. */
  deEncargado: boolean;
  recibido: string;
  fueraDePlazo: boolean;
  documento: { id: string; nombre: string; tipo: string; url: string | null };
  valores: {
    nombre_proveedor: string | null; razon_social_proveedor: string | null; rnc_proveedor: string | null;
    razon_social_comprador: string | null; rnc_comprador: string | null; ncf: string | null; numero_factura: string | null;
    tipo_comprobante: string | null; fecha_emision: string | null; fecha_vencimiento: string | null;
    subtotal: number | null; descuentos: number | null; itbis: number | null; total_ocr: number | null; categoria_id: string | null;
  };
  totalAprobado: number | null;
  confianza: number | null;
  ocr: {
    motor: string | null; respaldo: boolean; leidoEn: string | null; tipoDocumento: string | null; legible: boolean | null; motivoIlegible: string | null;
    moneda: string | null; otrosCargos: number | null; campos: Record<string, CampoOcr>; verificaciones: Verificacion[]; avisos: string[];
    faltantes: string[]; observaciones: string[]; duplicadoDe: string | null;
  };
  lineas: LineaDetalle[];
  correcciones: { campo: string; linea: number | null; valorOcr: string | null; anterior: string | null; nuevo: string | null; motivo: string; usuario: string; fecha: string }[];
  decisiones: { anterior: string; nuevo: string; motivo: string | null; total: number | null; usuario: string; fecha: string }[];
  lecturas: { estado: string; motor: string; intento: number; error: string | null; iniciado: string; terminado: string | null }[];
  observaciones: { texto: string; fecha: string; autor: string; esRespuesta: boolean }[];
  reemplazaA: { id: string; codigo: string } | null;
  reemplazadaPor: { id: string; codigo: string } | null;
  categorias: { id: string; nombre: string }[];
  auditoria: Auditoria | null;
  /** A dónde va: caja chica del encargado o suplidores. Null si falta la actualización de la base de datos. */
  destino: "caja_chica" | "suplidor" | null;
  permisos: { corregir: boolean; revisar: boolean; aprobar: boolean; procesar: boolean; excepcion: boolean; destino: boolean };
  /** La semana de la factura ya se cerró: cualquier decisión es una excepción autorizada. */
  semanaCerrada: boolean;
  /** La próxima factura sin decisión, en el orden de la lista, y cuántas faltan sin contar esta. */
  siguiente: { id: string; codigo: string } | null;
  porRevisar: number;
};

export const ETIQUETA_CAMPO: Record<string, string> = {
  nombre_proveedor: "Suplidor (nombre comercial)",
  razon_social_proveedor: "Razón social del suplidor",
  rnc_proveedor: "RNC del suplidor",
  razon_social_comprador: "Comprador (razón social)",
  rnc_comprador: "RNC del comprador",
  ncf: "NCF",
  numero_factura: "Número de factura",
  tipo_comprobante: "Tipo de comprobante",
  fecha_emision: "Fecha de emisión",
  fecha_vencimiento: "Fecha de vencimiento",
  subtotal: "Subtotal",
  descuentos: "Descuentos",
  itbis: "ITBIS",
  total_ocr: "Total de la factura",
  categoria_id: "Categoría de gasto",
  descripcion: "Descripción",
  cantidad: "Cantidad",
  unidad: "Unidad",
  precio_unitario: "Precio unitario",
  anulada: "Anulada",
  linea_agregada: "Línea agregada",
};

export const TIPO_DOCUMENTO: Record<string, string> = {
  factura_credito_fiscal: "Factura de crédito fiscal",
  factura_consumo: "Factura de consumo",
  factura_sin_comprobante: "Factura sin comprobante fiscal",
  nota_credito: "Nota de crédito",
  nota_debito: "Nota de débito",
  recibo: "Recibo",
  conduce: "Conduce",
  cotizacion: "Cotización",
  otro: "Otro documento",
};
