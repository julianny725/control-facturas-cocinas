export type Cocina = {
  id: string;
  codigo: string;
  nombre: string;
  nombreCorto: string;
  provincia: string;
  color: string;
  /** Compra para las cocinas pero no es una: Betaagro. */
  esEmpresa?: boolean;
};

/** Las seis unidades independientes del sistema. */
export const COCINAS: Cocina[] = [
  { id: "soy-de-villa", codigo: "SDV", nombre: "Cocina Soy de Villa", nombreCorto: "Soy de Villa", provincia: "La Romana", color: "#0095af" },
  { id: "grupo-verneti", codigo: "VRN", nombre: "Cocina Grupo Verneti", nombreCorto: "Verneti", provincia: "La Romana", color: "#c98616" },
  { id: "hiltan-investments", codigo: "HLT", nombre: "Cocina Hiltan Investments SRL", nombreCorto: "Hiltan", provincia: "San Pedro de Macorís", color: "#6f80ea" },
  { id: "nonspill-corporation", codigo: "NSP", nombre: "Cocina Nonspill Corporation SRL", nombreCorto: "Nonspill", provincia: "San Pedro de Macorís", color: "#d0609f" },
  { id: "oneal-green-services", codigo: "ONG", nombre: "Cocina O Neal Green Services SRL", nombreCorto: "O Neal Green", provincia: "Higüey, La Altagracia", color: "#8f6be6" },
  { id: "grupo-blanco-cab", codigo: "GBC", nombre: "Cocina Grupo Blanco CAB SRL", nombreCorto: "Blanco CAB", provincia: "Higüey, La Altagracia", color: "#00a596" },
];

export const CODIGO_BETAAGRO = "BTA";

export const cocinaPorId = (id: string) => COCINAS.find((c) => c.id === id);

export const CATEGORIAS_GASTO = [
  "Alimentos", "Carnes", "Pollo", "Pescados", "Vegetales", "Frutas", "Víveres",
  "Arroz y granos", "Aceites", "Condimentos", "Productos de limpieza", "Fumigación",
  "Combustible", "Materiales", "Desechables", "Servicios", "Mantenimiento", "Otros",
] as const;

export type EstadoDocumento =
  | "Aprobada"
  | "Pendiente de revisión"
  | "RNC no coincide"
  | "Fuera del corte"
  | "Posible duplicado"
  | "Documento ilegible"
  | "Datos incompletos"
  | "Rechazada";

export type Semaforo = "verde" | "amarillo" | "rojo";

export const SEMAFORO_POR_ESTADO: Record<EstadoDocumento, Semaforo> = {
  Aprobada: "verde",
  "Pendiente de revisión": "amarillo",
  "Datos incompletos": "amarillo",
  "Documento ilegible": "amarillo",
  "Fuera del corte": "amarillo",
  "Posible duplicado": "rojo",
  "RNC no coincide": "rojo",
  Rechazada: "rojo",
};

/** Correspondencia entre los valores de la base de datos y las etiquetas visibles. */
export const ESTADO_DESDE_BD: Record<string, EstadoDocumento> = {
  aprobada: "Aprobada",
  pendiente_revision: "Pendiente de revisión",
  rnc_no_coincide: "RNC no coincide",
  fuera_del_corte: "Fuera del corte",
  posible_duplicado: "Posible duplicado",
  documento_ilegible: "Documento ilegible",
  datos_incompletos: "Datos incompletos",
  rechazada: "Rechazada",
};

/** Color estable por código de cocina (paleta validada para daltonismo sobre el fondo oscuro). */
export const colorCocina = (codigo: string) => codigo === CODIGO_BETAAGRO ? "#b4c0cc" : COCINAS.find((c) => c.codigo === codigo)?.color ?? "#5b6b7c";
