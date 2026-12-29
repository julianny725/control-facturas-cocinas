/**
 * Formato 606 de la DGII (compras de bienes y servicios). Normas generales 07-2018 y 05-2019.
 * Cálculo puro compartido por la pantalla, el Excel y el TXT, para que den lo mismo.
 *
 * Regla: nada se inventa. Lo que no está en la factura queda pendiente y bloquea el TXT hasta que alguien lo complete.
 * Los montos salen del documento (total leído y corregido), no del total aprobado: la DGII los cruza con lo que reportó el suplidor.
 */

export const TIPOS_GASTO: Record<number, string> = {
  1: "Gastos de personal", 2: "Gastos por trabajos, suministros y servicios", 3: "Arrendamientos", 4: "Gastos de activos fijos",
  5: "Gastos de representación", 6: "Otras deducciones admitidas", 7: "Gastos financieros", 8: "Gastos extraordinarios",
  9: "Compras y gastos que forman parte del costo de venta", 10: "Adquisiciones de activos", 11: "Gastos de seguros",
};
export const FORMAS_PAGO: Record<number, string> = {
  1: "Efectivo", 2: "Cheque, transferencia o depósito", 3: "Tarjeta de crédito o débito", 4: "Compra a crédito", 5: "Permuta", 6: "Nota de crédito", 7: "Mixto",
};
export const TIPOS_ISR: Record<number, string> = {
  1: "Alquileres", 2: "Honorarios por servicios", 3: "Otras rentas", 4: "Otras rentas (rentas presuntas)", 5: "Intereses a personas jurídicas residentes",
  6: "Intereses a personas físicas residentes", 7: "Retención por proveedores del Estado", 8: "Juegos telefónicos", 9: "Ganadería de carne bovina",
};

/** Las 23 columnas, en el orden oficial. */
export const COLUMNAS_606 = [
  "RNC o cédula", "Tipo Id", "Tipo de bienes y servicios comprados", "NCF", "NCF o documento modificado", "Fecha comprobante", "Fecha pago",
  "Monto facturado en servicios", "Monto facturado en bienes", "Total monto facturado", "ITBIS facturado", "ITBIS retenido",
  "ITBIS sujeto a proporcionalidad (Art. 349)", "ITBIS llevado al costo", "ITBIS por adelantar", "ITBIS percibido en compras",
  "Tipo de retención en ISR", "Monto retención renta", "ISR percibido en compras", "Impuesto selectivo al consumo", "Otros impuestos/tasas",
  "Monto propina legal", "Forma de pago",
] as const;

/** Lo que completa administración (tabla datos_606). null = usar lo leído o lo sugerido. */
export type Datos606 = {
  tipo_gasto: number | null; forma_pago: number | null; fecha_pago: string | null; ncf_modificado: string | null;
  monto_base: number | null; monto_servicios: number | null; itbis: number | null; itbis_retenido: number | null; itbis_proporcionalidad: number | null;
  itbis_costo: number | null; isr_tipo: number | null; isr_monto: number | null; isc: number | null; otros_impuestos: number | null; propina: number | null;
};
export const CAMPOS_606: (keyof Datos606)[] = ["tipo_gasto", "forma_pago", "fecha_pago", "ncf_modificado", "monto_base", "monto_servicios", "itbis", "itbis_retenido",
  "itbis_proporcionalidad", "itbis_costo", "isr_tipo", "isr_monto", "isc", "otros_impuestos", "propina"];

export type Pago = { fecha: string; monto: number; metodo: string };
export type Fuente606 = {
  origen: "factura" | "nota"; id: string; facturaId: string; codigo: string; cocina: string; proveedor: string; estado: string;
  rnc: string | null; ncf: string | null; ncfModificado: string | null; fecha: string | null; moneda: string | null;
  total: number | null; totalAprobado: number | null; subtotal: number | null; descuentos: number | null; itbis: number | null; otros: number | null;
  categoria: string | null; lineas: { categoria: string | null; subtotal: number | null }[];
  datos: Partial<Datos606> | null;
  /** null = la plataforma no sabe si se pagó. */
  pagos: Pago[] | null;
};

export type Fila606 = {
  clave: string; fuente: Fuente606;
  rnc: string; tipoId: 1 | 2 | null; tipoGasto: number | null; ncf: string; ncfModificado: string | null; fecha: string; fechaPago: string | null;
  servicios: number | null; bienes: number | null; base: number | null; itbis: number | null; itbisRetenido: number | null; proporcionalidad: number | null;
  itbisCosto: number | null; itbisAdelantar: number | null; isrTipo: number | null; isrMonto: number | null; isc: number | null; otros: number | null; propina: number | null;
  formaPago: number | null;
  /** Campos que propuso la plataforma y nadie ha confirmado. */
  sugeridos: ("tipoGasto" | "formaPago")[];
  errores: string[]; avisos: string[];
};
export type Excluida606 = { clave: string; facturaId: string; codigo: string; cocina: string; proveedor: string; ncf: string | null; fecha: string | null; total: number | null; motivo: string; porResolver: boolean };

const r2 = (n: number) => Math.round(n * 100) / 100;
const cerca = (a: number, b: number) => Math.abs(a - b) <= 1; // RD$1 por redondeos
const clave = (t: string | null) => (t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

const COSTO_VENTA = new Set(["alimentos", "carnes", "pollo", "pescados", "vegetales", "frutas", "viveres", "arroz y granos", "aceites", "condimentos", "desechables"]);
const GASTO_GENERAL = new Set(["productos de limpieza", "fumigacion", "combustible", "materiales", "servicios", "mantenimiento"]);
const SERVICIOS = new Set(["servicios", "mantenimiento", "fumigacion"]);

/** Serie + tipo: B01 → "01", E31 → "31". */
const tipoNcf = (ncf: string) => ncf.slice(1, 3);
const CONSUMO = new Set(["02", "32"]);
const NO_ES_COMPRA = new Set(["12", "16", "46"]); // registro único de ingresos y exportaciones
const ES_CREDITO = new Set(["04", "34"]);
const ES_DEBITO = new Set(["03", "33"]);

export const mesValido = (m: string | null | undefined): m is string => !!m && /^20\d{2}-(0[1-9]|1[0-2])$/.test(m);
export function finDeMes(mes: string) {
  const [a, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}
export function mesAnterior(hoy: string) {
  const [a, m] = hoy.split("-").map(Number);
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
}

function motivoExclusion(f: Fuente606): { motivo: string; porResolver: boolean } | null {
  if (f.estado === "rechazada") return { motivo: "Rechazada por administración", porResolver: false };
  if (f.estado === "posible_duplicado") return { motivo: "Posible duplicado: decidir si se aprueba o se rechaza", porResolver: true };
  if (f.estado !== "aprobada") return { motivo: "Todavía no está aprobada", porResolver: true };
  if (f.origen === "nota" && !f.ncf) return { motivo: "Nota sin NCF: no se reporta", porResolver: false };
  if (!f.ncf) return { motivo: "Sin NCF: no se puede reportar", porResolver: true };
  const t = tipoNcf(f.ncf);
  if (CONSUMO.has(t)) return { motivo: "Factura de consumo: la DGII no la admite en el 606. Pida una de crédito fiscal al suplidor", porResolver: true };
  if (NO_ES_COMPRA.has(t)) return { motivo: `El comprobante tipo ${t} no corresponde a una compra: revise el NCF`, porResolver: true };
  if (f.origen === "factura" && ES_CREDITO.has(t)) return { motivo: "Es una nota de crédito: regístrela en «Notas de crédito»", porResolver: true };
  if (!f.fecha) return { motivo: "Sin fecha de emisión", porResolver: true };
  return null;
}

/** Categoría principal: la de la factura o, si no tiene, la de más importe entre sus líneas. */
function categoriaPrincipal(f: Fuente606) {
  if (f.categoria) return f.categoria;
  const m = new Map<string, number>();
  for (const l of f.lineas) if (l.categoria && (l.subtotal ?? 0) > 0) m.set(l.categoria, (m.get(l.categoria) ?? 0) + (l.subtotal ?? 0));
  return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

function parteServicios(f: Fuente606) {
  const lineas = f.lineas.filter((l) => (l.subtotal ?? 0) > 0);
  const total = lineas.reduce((s, l) => s + (l.subtotal ?? 0), 0);
  if (total > 0 && lineas.some((l) => l.categoria)) {
    return lineas.filter((l) => SERVICIOS.has(clave(l.categoria ?? f.categoria))).reduce((s, l) => s + (l.subtotal ?? 0), 0) / total;
  }
  return SERVICIOS.has(clave(f.categoria)) ? 1 : 0;
}

/** Forma y fecha de pago según los pagos registrados hasta el cierre del mes. Si faltan datos, no se propone nada. */
function pagoSugerido(f: Fuente606, fin: string): { forma: number | null; fecha: string | null } {
  if (!f.pagos?.length) return { forma: null, fecha: null };
  const delMes = f.pagos.filter((p) => p.fecha <= fin);
  if (!delMes.length) return { forma: 4, fecha: null }; // se pagó después: en el mes era a crédito
  const pagado = delMes.reduce((s, p) => s + p.monto, 0);
  if (pagado + 1 < (f.totalAprobado ?? f.total ?? Infinity)) return { forma: null, fecha: null };
  const cod: Record<string, number> = { efectivo: 1, transferencia: 2, cheque: 2, tarjeta: 3 };
  const formas = new Set(delMes.map((p) => cod[p.metodo] ?? 0));
  const fecha = delMes.map((p) => p.fecha).sort().at(-1) ?? null;
  if (formas.has(0)) return { forma: null, fecha };
  return { forma: formas.size > 1 ? 7 : [...formas][0], fecha };
}

function construirFila(f: Fuente606, fin: string): Fila606 {
  const d = f.datos ?? {};
  const errores: string[] = [], avisos: string[] = [], sugeridos: Fila606["sugeridos"] = [];

  // Montos del documento
  let itbis = f.itbis;
  const neto = f.subtotal === null ? null : r2(f.subtotal - (f.descuentos ?? 0));
  if (itbis === null && f.total !== null && ((neto !== null && Math.abs(neto - f.total) < 0.01) || (f.subtotal !== null && Math.abs(f.subtotal - f.total) < 0.01))) itbis = 0;
  let base = f.total !== null && itbis !== null ? r2(f.total - itbis - (f.otros ?? 0)) : null;
  if (d.itbis != null) { itbis = d.itbis; if (f.total !== null) base = r2(f.total - itbis - (f.otros ?? 0)); }
  if (d.monto_base != null) base = d.monto_base;
  const montoManual = d.monto_base != null;

  if (f.moneda && !/^(DOP|RD\$?|PESOS?)$/i.test(f.moneda.trim()) && !montoManual) errores.push(`La factura está en ${f.moneda}: escriba el monto y el ITBIS en pesos`);
  if (itbis === null) errores.push("No se leyó el ITBIS");
  if (base === null) { if (itbis !== null) errores.push("Falta el monto de la factura"); }
  else if (base <= 0) errores.push("El monto sin ITBIS debe ser mayor que cero");

  // Otros cargos: si equivalen al 10 % se proponen como propina legal
  const pareceP = !!f.otros && base !== null && cerca(f.otros, base * 0.1);
  const sinClasificar = d.isc == null && d.otros_impuestos == null && d.propina == null;
  const propina = d.propina ?? (sinClasificar && pareceP ? f.otros : null);
  const otros = d.otros_impuestos ?? (sinClasificar && f.otros && !pareceP ? f.otros : null);
  const isc = d.isc ?? null;
  if (sinClasificar && f.otros) avisos.push(`Otros cargos por RD$${f.otros.toFixed(2)}: confirme si son ${pareceP ? "propina legal" : "otros impuestos, selectivo al consumo o propina"}`);

  if (f.origen === "nota" && !montoManual && base !== null) avisos.push("El ITBIS de la nota se calculó en la misma proporción de la factura original: confírmelo con el documento");
  if (!montoManual && base !== null && f.subtotal !== null && f.origen === "factura" && !cerca(base, neto ?? 0) && !cerca(base, f.subtotal)) avisos.push(`El monto (RD$${base.toFixed(2)}) no coincide con el subtotal leído (RD$${f.subtotal.toFixed(2)})`);
  if (base !== null && itbis !== null) {
    if (itbis > base * 0.18 + 1) avisos.push("El ITBIS pasa del 18 % del monto: compárelo con la foto");
    const suma = r2(base + itbis + (isc ?? 0) + (otros ?? 0) + (propina ?? 0));
    if (f.total !== null && !cerca(suma, f.total)) avisos.push(`Los montos suman RD$${suma.toFixed(2)} y la factura dice RD$${f.total.toFixed(2)}`);
  }
  if (f.origen === "factura" && f.total !== null && f.totalAprobado !== null && !cerca(f.total, f.totalAprobado)) avisos.push(`Se aprobó RD$${f.totalAprobado.toFixed(2)}, distinto del total de la factura`);

  const servicios = base === null ? null : d.monto_servicios ?? r2(base * parteServicios(f));
  if (servicios !== null && base !== null && servicios > base) errores.push("El monto de servicios es mayor que el total");
  const itbisCosto = d.itbis_costo ?? null;
  if (itbisCosto !== null && itbis !== null && itbisCosto > itbis) errores.push("El ITBIS llevado al costo es mayor que el ITBIS facturado");
  if ((d.itbis_retenido ?? 0) > (itbis ?? Infinity)) errores.push("El ITBIS retenido es mayor que el facturado");
  if ((d.itbis_proporcionalidad ?? 0) > (itbis ?? Infinity)) errores.push("El ITBIS en proporcionalidad es mayor que el facturado");

  // Clasificación y pago
  const cat = clave(categoriaPrincipal(f));
  let tipoGasto = d.tipo_gasto ?? null;
  if (tipoGasto === null) {
    tipoGasto = COSTO_VENTA.has(cat) ? 9 : GASTO_GENERAL.has(cat) ? 2 : null;
    if (tipoGasto !== null) sugeridos.push("tipoGasto"); else errores.push("Falta el tipo de gasto");
  }
  const pago = f.origen === "nota" ? { forma: 6, fecha: null } : pagoSugerido(f, fin);
  let formaPago = d.forma_pago ?? null;
  if (formaPago === null) {
    formaPago = pago.forma;
    if (formaPago !== null) sugeridos.push("formaPago"); else errores.push("Falta la forma de pago");
  }
  const fechaPago = d.fecha_pago ?? (d.forma_pago == null ? pago.fecha : null);
  if (!fechaPago && formaPago !== null && [1, 2, 3, 7].includes(formaPago)) avisos.push("Falta la fecha de pago");
  if (fechaPago && f.fecha && fechaPago < f.fecha) avisos.push("La fecha de pago es anterior a la factura");
  const isrTipo = d.isr_tipo ?? null, isrMonto = d.isr_monto || null, itbisRetenido = d.itbis_retenido || null;
  if ((isrTipo === null) !== (isrMonto === null)) errores.push("La retención de ISR necesita tipo y monto");
  if ((isrMonto || itbisRetenido) && !fechaPago) errores.push("Con retenciones, la fecha de pago es obligatoria");

  const rnc = f.rnc ?? "";
  const tipoId = rnc.length === 9 ? 1 : rnc.length === 11 ? 2 : null;
  if (!tipoId) errores.push("Falta el RNC o la cédula del suplidor");
  const ncf = f.ncf ?? "";
  if (!/^(B\d{10}|E\d{12})$/.test(ncf)) errores.push("El NCF no tiene un formato válido");
  const modifica = ES_CREDITO.has(tipoNcf(ncf)) || ES_DEBITO.has(tipoNcf(ncf));
  const ncfModificado = modifica ? d.ncf_modificado ?? f.ncfModificado : null;
  if (modifica && !ncfModificado) errores.push("Falta el NCF de la factura que modifica esta nota");

  return {
    clave: `${f.origen}:${f.id}`, fuente: f, rnc, tipoId, tipoGasto, ncf, ncfModificado, fecha: f.fecha!, fechaPago,
    servicios, bienes: base === null || servicios === null ? null : r2(base - servicios), base, itbis, itbisRetenido, proporcionalidad: d.itbis_proporcionalidad || null,
    itbisCosto: itbisCosto || null, itbisAdelantar: itbis === null ? null : r2(itbis - (itbisCosto ?? 0)), isrTipo, isrMonto, isc: isc || null, otros: otros || null, propina: propina || null,
    formaPago, sugeridos, errores, avisos,
  };
}

export function construir606(fuentes: Fuente606[], mes: string) {
  const fin = finDeMes(mes);
  const filas: Fila606[] = [], excluidas: Excluida606[] = [];
  for (const f of fuentes) {
    const x = motivoExclusion(f);
    if (x) excluidas.push({ clave: `${f.origen}:${f.id}`, facturaId: f.facturaId, codigo: f.codigo, cocina: f.cocina, proveedor: f.proveedor, ncf: f.ncf, fecha: f.fecha, total: f.total, ...x });
    else filas.push(construirFila(f, fin));
  }
  const vistos = new Map<string, Fila606>();
  for (const f of filas) {
    const k = `${f.rnc}|${f.ncf}`;
    const otra = vistos.get(k);
    if (otra) { f.errores.push(`Mismo suplidor y NCF que ${otra.fuente.codigo}`); otra.errores.push(`Mismo suplidor y NCF que ${f.fuente.codigo}`); }
    else vistos.set(k, f);
  }
  filas.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.ncf.localeCompare(b.ncf));
  excluidas.sort((a, b) => Number(b.porResolver) - Number(a.porResolver) || (a.fecha ?? "").localeCompare(b.fecha ?? ""));
  // Las notas de crédito se reportan en positivo, pero restan en los totales que se muestran.
  const suma = (g: (f: Fila606) => number | null) => r2(filas.reduce((s, f) => s + (g(f) ?? 0) * (ES_CREDITO.has(tipoNcf(f.ncf)) ? -1 : 1), 0));
  return {
    filas, excluidas,
    totales: { base: suma((f) => f.base), itbis: suma((f) => f.itbis), retenido: suma((f) => f.itbisRetenido), isr: suma((f) => f.isrMonto) },
    conErrores: filas.filter((f) => f.errores.length).length,
    conAvisos: filas.filter((f) => !f.errores.length && f.avisos.length).length,
  };
}
export type Reporte606 = ReturnType<typeof construir606>;

const fechaTxt = (f: string | null) => (f ?? "").replaceAll("-", "");
const montoTxt = (n: number | null) => (n === null ? "" : n.toFixed(2));
const cod = (n: number | null) => (n === null ? "" : String(n).padStart(2, "0"));

/** Los 23 campos de una fila, en el orden oficial. Los campos 16 y 19 no están habilitados por la DGII. */
export const campos606 = (f: Fila606): string[] => [
  f.rnc, f.tipoId === null ? "" : String(f.tipoId), cod(f.tipoGasto), f.ncf, f.ncfModificado ?? "", fechaTxt(f.fecha), fechaTxt(f.fechaPago),
  montoTxt(f.servicios), montoTxt(f.bienes), montoTxt(f.base), montoTxt(f.itbis), montoTxt(f.itbisRetenido), montoTxt(f.proporcionalidad), montoTxt(f.itbisCosto),
  montoTxt(f.itbisAdelantar), "", cod(f.isrTipo), montoTxt(f.isrMonto), "", montoTxt(f.isc), montoTxt(f.otros), montoTxt(f.propina), cod(f.formaPago),
];

export const nombreTxt606 = (rnc: string, mes: string) => `DGII_F_606_${rnc}_${mes.replace("-", "")}.TXT`;

/** Archivo para la Oficina Virtual: encabezado y una línea por comprobante, separados por «|». */
export function txt606(rnc: string, mes: string, r: Reporte606) {
  if (!r.filas.length) throw new Error("No hay comprobantes para reportar en este mes.");
  if (r.filas.length > 10000) throw new Error("El 606 admite como máximo 10,000 comprobantes por mes.");
  if (r.conErrores) throw new Error(`Faltan datos en ${r.conErrores} comprobante(s). Complételos antes de generar el archivo.`);
  return [`606|${rnc}|${mes.replace("-", "")}|${r.filas.length}`, ...r.filas.map((f) => campos606(f).join("|"))].join("\r\n") + "\r\n";
}
