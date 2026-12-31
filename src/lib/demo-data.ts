/**
 * DATOS DE DEMOSTRACIÓN — FASE 1
 * ------------------------------------------------------------
 * Este módulo genera datos ficticios y deterministas solo para
 * mostrar el diseño del dashboard mientras no exista la base de
 * datos. En la FASE 2 se reemplaza por consultas reales a Supabase
 * a través de la misma forma de datos (ver `tipos` abajo).
 * Ningún suplidor, RNC, NCF ni encargado de este archivo es real.
 */
import { COCINAS, CATEGORIAS_GASTO, type EstadoDocumento } from "./cocinas";

export const ES_DEMO = true;

/** Momento de referencia fijo para que el servidor y el navegador coincidan. */
export const AHORA_DEMO = new Date("2026-12-21T10:30:00-04:00");

function generador(semilla: number) {
  let a = semilla;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const azar = generador(20261221);
const elegir = <T,>(arr: readonly T[]) => arr[Math.floor(azar() * arr.length)];
const entre = (min: number, max: number) => min + azar() * (max - min);

export type Encargado = { id: string; nombre: string; cocinaId: string; activo: boolean; /** Desde cuándo está registrado (ISO); sin dato, desde siempre. */ registro?: string };
/** Una entrega con archivos, aunque todavía no se hayan leído. */
export type Entrega = { encargadoId: string; recibido: string; tarde: boolean };
export type Suplidor = { id: string; nombre: string; rnc: string; categoria: (typeof CATEGORIAS_GASTO)[number] };

export type Factura = {
  id: string;
  cocinaId: string;
  encargadoId: string;
  suplidorId: string;
  ncf: string;
  categoria: string;
  totalOCR: number;
  totalAprobado: number | null;
  estado: EstadoDocumento;
  fechaEmision: string;
  fechaRecepcion: string;
  archivos: number;
};

export type Alerta = {
  id: string;
  tipo: string;
  prioridad: "Alta" | "Media" | "Baja";
  cocinaId: string;
  encargadoId: string;
  documento: string;
  facturaId?: string | null;
  motivo: string;
  accion: string;
  fecha: string;
  estado: "Nueva" | "Revisada" | "Justificada" | "Resuelta" | "Escalada";
};

export type Actividad = { id: string; fecha: string; cocinaId: string; texto: string; tipo: "envio" | "sistema" | "ocr" | "ia" | "admin" };

const NOMBRES = [
  "Ana Martínez", "Luis Peña", "Carmen Rosario", "José Almonte", "Yolanda Castillo",
  "Ramón Guerrero", "Patricia Báez", "Miguel Santana", "Rosa Cedeño", "Félix Mercedes",
  "Daniela Rijo", "Pedro Ozuna",
];

export const ENCARGADOS: Encargado[] = COCINAS.flatMap((c, i) => [
  { id: `enc-${c.codigo}-1`, nombre: NOMBRES[i * 2], cocinaId: c.id, activo: true },
  { id: `enc-${c.codigo}-2`, nombre: NOMBRES[i * 2 + 1], cocinaId: c.id, activo: i !== 4 },
]);

export const SUPLIDORES: Suplidor[] = [
  { id: "s1", nombre: "Distribuidora La Garza (demo)", rnc: "101000011", categoria: "Arroz y granos" },
  { id: "s2", nombre: "Avícola del Este (demo)", rnc: "101000022", categoria: "Pollo" },
  { id: "s3", nombre: "Carnes Selectas (demo)", rnc: "101000033", categoria: "Carnes" },
  { id: "s4", nombre: "Agro Verde (demo)", rnc: "101000044", categoria: "Vegetales" },
  { id: "s5", nombre: "Limpiezas Caribe (demo)", rnc: "101000055", categoria: "Productos de limpieza" },
  { id: "s6", nombre: "Combustibles del Sur (demo)", rnc: "101000066", categoria: "Combustible" },
  { id: "s7", nombre: "Víveres Don Tito (demo)", rnc: "101000077", categoria: "Víveres" },
  { id: "s8", nombre: "Pescadería Costa (demo)", rnc: "101000088", categoria: "Pescados" },
  { id: "s9", nombre: "Desechables Quisqueya (demo)", rnc: "101000099", categoria: "Desechables" },
  { id: "s10", nombre: "Aceites y Más (demo)", rnc: "101000100", categoria: "Aceites" },
  { id: "s11", nombre: "Frutería Tropical (demo)", rnc: "101000111", categoria: "Frutas" },
  { id: "s12", nombre: "Fumigadora Insular (demo)", rnc: "101000122", categoria: "Fumigación" },
];

const RANGO_MONTO: Partial<Record<(typeof CATEGORIAS_GASTO)[number], [number, number]>> = {
  Carnes: [12000, 48000], Pollo: [9000, 36000], Pescados: [7000, 28000],
  "Arroz y granos": [8000, 30000], Combustible: [6000, 22000], Fumigación: [4000, 9000],
};

const DIA = 86400000;
const estadoSegunAntiguedad = (dias: number): EstadoDocumento => {
  const r = azar();
  if (dias > 14) {
    if (r < 0.86) return "Aprobada";
    if (r < 0.9) return "Rechazada";
    if (r < 0.94) return "Fuera del corte";
    if (r < 0.97) return "RNC no coincide";
    return "Posible duplicado";
  }
  if (r < 0.42) return "Aprobada";
  if (r < 0.68) return "Pendiente de revisión";
  if (r < 0.75) return "Posible duplicado";
  if (r < 0.81) return "RNC no coincide";
  if (r < 0.87) return "Fuera del corte";
  if (r < 0.92) return "Documento ilegible";
  if (r < 0.97) return "Datos incompletos";
  return "Rechazada";
};

function generarFacturas(): Factura[] {
  const out: Factura[] = [];
  let n = 1;
  const inicio = AHORA_DEMO.getTime() - 365 * DIA;
  for (let t = inicio; t <= AHORA_DEMO.getTime(); t += DIA) {
    for (const c of COCINAS) {
      const peso = { SDV: 1.15, VRN: 1, HLT: 0.9, NSP: 0.8, ONG: 0.7, GBC: 0.95 }[c.codigo] ?? 1;
      const porDia = azar() < 0.55 * peso ? 1 + Math.floor(azar() * 2) : 0;
      for (let k = 0; k < porDia; k++) {
        const sup = elegir(SUPLIDORES);
        const [mn, mx] = RANGO_MONTO[sup.categoria] ?? [2500, 15000];
        const estacional = 1 + 0.12 * Math.sin((t - inicio) / (365 * DIA) * Math.PI * 2);
        const totalOCR = Math.round(entre(mn, mx) * estacional * peso);
        const dias = (AHORA_DEMO.getTime() - t) / DIA;
        const estado = estadoSegunAntiguedad(dias);
        const recepcion = new Date(t + entre(0.2, 2.5) * DIA);
        if (recepcion > AHORA_DEMO) recepcion.setTime(AHORA_DEMO.getTime() - entre(0.05, 0.4) * DIA);
        const encs = ENCARGADOS.filter((e) => e.cocinaId === c.id);
        out.push({
          id: `FAC-${String(n).padStart(6, "0")}`,
          cocinaId: c.id,
          encargadoId: elegir(encs).id,
          suplidorId: sup.id,
          ncf: `B01${String(10000000 + n * 37).slice(-8)}`,
          categoria: sup.categoria,
          totalOCR,
          totalAprobado: estado === "Aprobada" ? totalOCR : null,
          estado,
          fechaEmision: new Date(t).toISOString(),
          fechaRecepcion: recepcion.toISOString(),
          archivos: 1 + Math.floor(azar() * 3),
        });
        n++;
      }
    }
  }
  return out;
}

export const FACTURAS: Factura[] = generarFacturas();

/** Historial de precios unitarios (RD$) de productos de referencia, por semana. */
export const PRODUCTOS_PRECIO = [
  { id: "arroz", nombre: "Arroz (lb)", base: 34 },
  { id: "aceite", nombre: "Aceite (galón)", base: 610 },
  { id: "pollo", nombre: "Pollo (lb)", base: 72 },
  { id: "habichuelas", nombre: "Habichuelas (lb)", base: 88 },
] as const;

export const HISTORIAL_PRECIOS = Array.from({ length: 16 }, (_, i) => {
  const semana = 16 - i;
  const fila: Record<string, number | string> = { semana: `S-${semana}` };
  for (const p of PRODUCTOS_PRECIO) {
    const tendencia = p.id === "aceite" ? 1 + i * 0.012 : p.id === "pollo" ? 1 + i * 0.006 : 1 + i * 0.002;
    fila[p.id] = Math.round(p.base * tendencia * (1 + (azar() - 0.5) * 0.04) * 100) / 100;
  }
  return fila;
}).map((f, i, arr) => ({ ...f, semana: i === arr.length - 1 ? "Actual" : `S-${arr.length - 1 - i}` }));

const TIPOS_ALERTA: { tipo: string; prioridad: Alerta["prioridad"]; motivo: string; accion: string }[] = [
  { tipo: "RNC diferente al autorizado", prioridad: "Alta", motivo: "El RNC del comprador no figura entre las entidades autorizadas para esta cocina.", accion: "Verificar con el encargado y solicitar factura corregida." },
  { tipo: "Posible duplicado", prioridad: "Alta", motivo: "Mismo NCF, RNC de suplidor y total que una factura recibida anteriormente.", accion: "Comparar ambos documentos antes de aprobar." },
  { tipo: "Factura fuera del corte", prioridad: "Media", motivo: "La fecha de emisión corresponde a una semana anterior ya cerrada.", accion: "Registrar como excepción o asignar al período correcto." },
  { tipo: "Aumento de precios", prioridad: "Media", motivo: "Precio unitario del aceite 14 % superior al promedio de las últimas 4 semanas.", accion: "Consultar con el suplidor y comparar con otras cocinas." },
  { tipo: "Factura ilegible", prioridad: "Media", motivo: "Confianza de la lectura inferior al 60 % en total e ITBIS.", accion: "Solicitar una nueva fotografía al encargado." },
  { tipo: "Encargado sin entregar documentos", prioridad: "Baja", motivo: "No se han recibido envíos en la semana vigente.", accion: "Enviar recordatorio por WhatsApp." },
  { tipo: "Importe inusual", prioridad: "Media", motivo: "Total 2,3 veces mayor que el promedio del suplidor.", accion: "Revisar detalle de artículos." },
  { tipo: "Factura incompleta", prioridad: "Baja", motivo: "La fotografía no muestra el pie de la factura (totales).", accion: "Solicitar fotografía completa." },
];

export const ALERTAS: Alerta[] = Array.from({ length: 24 }, (_, i) => {
  const t = elegir(TIPOS_ALERTA);
  const c = COCINAS[i % 6];
  const enc = ENCARGADOS.filter((e) => e.cocinaId === c.id)[i % 2];
  const fecha = new Date(AHORA_DEMO.getTime() - i * 0.31 * DIA - entre(0, 0.2) * DIA);
  const estados: Alerta["estado"][] = ["Nueva", "Nueva", "Nueva", "Revisada", "Justificada", "Resuelta", "Escalada"];
  return {
    id: `ALR-${String(240 - i).padStart(4, "0")}`,
    ...t,
    cocinaId: c.id,
    encargadoId: enc.id,
    documento: `FAC-${String(Math.floor(entre(1000, FACTURAS.length))).padStart(6, "0")}`,
    fecha: fecha.toISOString(),
    estado: i < 9 ? "Nueva" : elegir(estados),
  };
});

const PLANTILLAS_ACT: { tipo: Actividad["tipo"]; t: (enc: string, cocina: string) => string }[] = [
  { tipo: "envio", t: (e, c) => `${e} (${c}) envió ${2 + Math.floor(azar() * 6)} fotografías.` },
  { tipo: "sistema", t: (_, c) => `El sistema recibió los documentos de ${c}.` },
  { tipo: "ocr", t: (_, c) => `Se leyeron ${1 + Math.floor(azar() * 5)} facturas de ${c}.` },
  { tipo: "ia", t: (_, c) => `IA detectó un posible documento duplicado en ${c}.` },
  { tipo: "admin", t: (_, c) => `Administración aprobó 3 facturas de ${c}.` },
];

export const ACTIVIDAD: Actividad[] = Array.from({ length: 14 }, (_, i) => {
  const c = COCINAS[(i * 5) % 6];
  const enc = ENCARGADOS.filter((e) => e.cocinaId === c.id)[i % 2];
  const p = PLANTILLAS_ACT[i % PLANTILLAS_ACT.length];
  return {
    id: `act-${i}`,
    fecha: new Date(AHORA_DEMO.getTime() - i * 11 * 60000).toISOString(),
    cocinaId: c.id,
    texto: p.t(enc.nombre, c.nombreCorto),
    tipo: p.tipo,
  };
});

/** Paquete completo de datos de demostración para el dashboard. */
export const DATOS_DEMO = {
  ahora: AHORA_DEMO.getTime(),
  cocinas: COCINAS,
  facturas: FACTURAS,
  encargados: ENCARGADOS,
  alertas: ALERTAS,
  actividad: ACTIVIDAD,
  entregas: FACTURAS.map((f): Entrega => ({ encargadoId: f.encargadoId, recibido: f.fechaRecepcion, tarde: false })),
  historialPrecios: HISTORIAL_PRECIOS as Record<string, number | string>[],
  productosPrecio: PRODUCTOS_PRECIO.map((p) => ({ id: p.id as string, nombre: p.nombre as string })),
};

/** Vista previa del portal del encargado (solo demostración). */
export const PORTAL_DEMO = (() => {
  const enc = ENCARGADOS[0];
  const c = COCINAS[0];
  const propias = FACTURAS.filter((f) => f.encargadoId === enc.id).slice(-12).reverse();
  const ESTADO_BD: Record<string, string> = { "Aprobada": "aprobada", "Pendiente de revisión": "pendiente_revision", "RNC no coincide": "rnc_no_coincide", "Fuera del corte": "fuera_del_corte", "Posible duplicado": "posible_duplicado", "Documento ilegible": "documento_ilegible", "Datos incompletos": "datos_incompletos", "Rechazada": "rechazada" };
  return {
    nombre: enc.nombre, cocina: c.nombre, provincia: c.provincia,
    caja: { cocinaId: c.id, fondo: 5000, saldo: 3350, aviso: 1000, cierres: [], movimientos: [
      { id: "m3", cocinaId: c.id, tipo: "factura" as const, monto: 450, total: 450, fecha: "2026-12-20", orden: "2026-12-20T15:00:00Z", detalle: "Hielo del Este (demo)", motivoAnulacion: null, facturaId: "f3", documentoId: "m3", situacion: "Por revisar" },
      { id: "m2", cocinaId: c.id, tipo: "factura" as const, monto: 1200, total: 1200, fecha: "2026-12-18", orden: "2026-12-18T15:00:00Z", detalle: "Transporte Romana (demo)", motivoAnulacion: null, facturaId: "f2", documentoId: "m2", situacion: "Aprobada" },
      { id: "m1", cocinaId: c.id, tipo: "entrega" as const, monto: 5000, total: 5000, fecha: "2026-12-15", orden: "2026-12-15T15:00:00Z", detalle: null, motivoAnulacion: null, facturaId: null, documentoId: null, situacion: null },
    ] },
    periodo: { apertura: "2026-12-21T04:00:00.000Z", cierre: "2026-12-28T03:59:00.000Z" },
    ahora: AHORA_DEMO.getTime(),
    stats: { enviosSemana: 2, documentosSemana: 5, facturasSemana: 4, pendientes: 3 },
    observaciones: [
      { id: "o1", texto: "La foto de la factura de Carnes Selectas está cortada en el total. Por favor envíela completa.", creado: "2026-12-20T15:10:00.000Z", mia: false, respuestaA: null, leida: false, correccion: true, documento: "IMG_2041.jpg", documentoId: "d-demo", envioId: "e3" },
      { id: "o2", texto: "Recuerde enviar las facturas de combustible de la semana.", creado: "2026-12-17T13:00:00.000Z", mia: false, respuestaA: null, leida: true, correccion: false, documento: null, documentoId: null, envioId: null },
      { id: "o3", texto: "Enviadas hoy en la tarde.", creado: "2026-12-17T20:00:00.000Z", mia: true, respuestaA: "o2", leida: true, correccion: false, documento: null, documentoId: null, envioId: null },
    ],
    envios: [
      { id: "e1", recibido: "2026-12-21T13:42:00.000Z", archivos: 3, estado: "en_cola", fueraDePlazo: false, corrige: false },
      { id: "e2", recibido: "2026-12-21T12:05:00.000Z", archivos: 2, estado: "procesado", fueraDePlazo: false, corrige: false },
      { id: "e3", recibido: "2026-12-20T22:15:00.000Z", archivos: 4, estado: "procesado", fueraDePlazo: false, corrige: false },
      { id: "e4", recibido: "2026-12-15T14:30:00.000Z", archivos: 1, estado: "procesado", fueraDePlazo: true, corrige: true },
    ],
    documentos: propias.map((f, i) => ({ id: f.id, nombre: `IMG_${2050 - i}.jpg`, tipo: "image/jpeg", tamano: 1800000 + i * 90000, subido: f.fechaRecepcion, envioId: "e1", estado: ESTADO_BD[f.estado], esCorreccion: false, originalId: null, suplidor: SUPLIDORES.find((s) => s.id === f.suplidorId)?.nombre ?? null, motivo: f.estado === "Rechazada" ? "La factura es de otra empresa." : null })),
  };
})();
