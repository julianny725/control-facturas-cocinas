import type { Lectura } from "./esquema";

/** Valores listos para guardar en la tabla facturas, más las verificaciones aritméticas. */
export type Verificacion = { regla: string; resultado: "coincide" | "no_coincide" | "sin_datos"; detalle: string };

export type FacturaNormalizada = {
  nombre_proveedor: string | null;
  razon_social_proveedor: string | null;
  rnc_proveedor: string | null;
  razon_social_comprador: string | null;
  rnc_comprador: string | null;
  ncf: string | null;
  numero_factura: string | null;
  tipo_comprobante: string | null;
  fecha_emision: string | null;
  fecha_vencimiento: string | null;
  subtotal: number | null;
  descuentos: number | null;
  itbis: number | null;
  total_ocr: number | null;
  confianza_ocr: number | null;
  lineas: {
    linea: number; descripcion: string | null; cantidad: number | null; unidad: string | null;
    precio_unitario: number | null; descuento: number | null; itbis: number | null; subtotal: number | null; confianza: number | null; categoria_id?: string | null;
  }[];
  verificaciones: Verificacion[];
  avisos: string[];
  faltantes: string[];
};

const limpiar = (v: string | null | undefined) => {
  const t = v?.replace(/\s+/g, " ").trim();
  return t ? t : null;
};
const conf = (c: number | undefined) => (typeof c === "number" && Number.isFinite(c) ? Math.max(0, Math.min(100, Math.round(c))) : null);
const dinero = (n: number | null | undefined) => (typeof n === "number" && Number.isFinite(n) ? Math.round(n * 100) / 100 : null);

export function soloDigitos(v: string | null) {
  const d = v?.replace(/\D/g, "") ?? "";
  return d || null;
}
export const rncValido = (v: string | null) => v === null || /^(\d{9}|\d{11})$/.test(v);
export const ncfValido = (v: string | null) => v === null || /^(B\d{10}|E\d{12})$/.test(v);

export function normalizarNcf(v: string | null) {
  const t = v?.toUpperCase().replace(/[\s-]/g, "") ?? "";
  return t || null;
}

/** Acepta solo fechas reales AAAA-MM-DD entre 2000 y 2100. */
export function normalizarFecha(v: string | null) {
  const m = v?.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const [a, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const f = new Date(Date.UTC(a, mes - 1, d));
  if (a < 2000 || a > 2100 || f.getUTCMonth() !== mes - 1 || f.getUTCDate() !== d) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

const TOLERANCIA = 1; // RD$1 por redondeos

function comparar(regla: string, esperado: number | null, obtenido: number | null, detalle: (e: number, o: number) => string): Verificacion {
  if (esperado === null || obtenido === null) return { regla, resultado: "sin_datos", detalle: "Faltan datos para comparar." };
  const ok = Math.abs(esperado - obtenido) <= TOLERANCIA;
  return { regla, resultado: ok ? "coincide" : "no_coincide", detalle: detalle(esperado, obtenido) };
}

export function normalizarLectura(l: Lectura): FacturaNormalizada {
  const avisos: string[] = [];
  let rncProv = soloDigitos(l.proveedor.rnc.valor);
  let rncComp = soloDigitos(l.comprador.rnc.valor);
  if (!rncValido(rncProv)) { avisos.push(`RNC del suplidor con formato inválido (“${l.proveedor.rnc.valor}”); se deja vacío para revisión.`); rncProv = null; }
  if (!rncValido(rncComp)) { avisos.push(`RNC del comprador con formato inválido (“${l.comprador.rnc.valor}”); se deja vacío para revisión.`); rncComp = null; }
  if (rncProv && rncProv === rncComp) avisos.push("El RNC del suplidor y el del comprador son iguales: verificar en la foto cuál es cuál.");

  let ncf = normalizarNcf(l.ncf.valor);
  if (!ncfValido(ncf)) { avisos.push(`NCF con formato inválido (“${l.ncf.valor}”); se deja vacío para revisión.`); ncf = null; }

  const fe = normalizarFecha(l.fecha_emision.valor);
  if (l.fecha_emision.valor && !fe) avisos.push(`Fecha de emisión no válida (“${l.fecha_emision.valor}”).`);
  const fv = normalizarFecha(l.fecha_vencimiento.valor);
  if (l.fecha_vencimiento.valor && !fv) avisos.push(`Fecha de vencimiento no válida (“${l.fecha_vencimiento.valor}”).`);
  if (l.moneda.valor && !/^(DOP|RD\$?|PESOS?)$/i.test(l.moneda.valor.trim())) avisos.push(`La factura parece estar en ${l.moneda.valor}; los montos no se convirtieron.`);

  const lineas = l.lineas.map((x, i) => ({
    linea: i + 1, descripcion: limpiar(x.descripcion), cantidad: typeof x.cantidad === "number" ? x.cantidad : null, unidad: limpiar(x.unidad),
    precio_unitario: typeof x.precio_unitario === "number" ? x.precio_unitario : null, descuento: dinero(x.descuento), itbis: dinero(x.itbis),
    subtotal: dinero(x.importe), confianza: conf(x.confianza),
  }));

  const subtotal = dinero(l.subtotal.valor), descuentos = dinero(l.descuentos.valor), itbis = dinero(l.itbis.valor);
  const otros = dinero(l.otros_cargos.valor), total = dinero(l.total.valor);

  // Comparación de valores: solo con números leídos, nunca rellenando faltantes.
  const verificaciones: Verificacion[] = [];
  const importes = lineas.map((x) => x.subtotal);
  if (lineas.length > 0) {
    const suma = importes.every((v) => v !== null) ? dinero(importes.reduce((a, b) => a + (b ?? 0), 0)) : null;
    verificaciones.push(comparar("Suma de líneas = subtotal", subtotal, suma,
      (e, o) => `Líneas suman RD$${o.toFixed(2)}; subtotal impreso RD$${e.toFixed(2)}.`));
    for (const x of lineas) {
      if (x.cantidad !== null && x.precio_unitario !== null && x.subtotal !== null) {
        const calc = dinero(x.cantidad * x.precio_unitario - (x.descuento ?? 0));
        const v = comparar(`Línea ${x.linea}: cantidad × precio`, x.subtotal, calc, (e, o) => `${x.cantidad} × ${x.precio_unitario} = RD$${o.toFixed(2)}; importe impreso RD$${e.toFixed(2)}.`);
        // el importe puede incluir ITBIS
        if (v.resultado === "no_coincide" && x.itbis !== null && calc !== null && Math.abs(calc + x.itbis - x.subtotal) <= TOLERANCIA) v.resultado = "coincide";
        if (v.resultado === "no_coincide") verificaciones.push(v);
      }
    }
  }
  if (subtotal !== null && itbis !== null && total !== null) {
    const calc = dinero(subtotal - (descuentos ?? 0) + itbis + (otros ?? 0));
    const directo = comparar("Subtotal − descuentos + ITBIS (+ otros) = total", total, calc, (e, o) => `Cálculo RD$${o.toFixed(2)}; total impreso RD$${e.toFixed(2)}.`);
    // Algunas facturas imprimen el subtotal ya con el descuento aplicado
    if (directo.resultado === "no_coincide" && descuentos) {
      const alt = dinero(subtotal + itbis + (otros ?? 0));
      if (alt !== null && Math.abs(alt - total) <= TOLERANCIA) directo.resultado = "coincide";
    }
    verificaciones.push(directo);
  } else {
    verificaciones.push({ regla: "Subtotal − descuentos + ITBIS (+ otros) = total", resultado: "sin_datos", detalle: "Faltan subtotal, ITBIS o total." });
  }

  const clave = [l.proveedor.rnc, l.ncf, l.fecha_emision, l.total, l.comprador.rnc].map((c) => conf(c.confianza) ?? 0);
  const confianza = l.legible ? Math.round(clave.reduce((a, b) => a + b, 0) / clave.length) : 0;

  const faltantes: string[] = [];
  if (!rncProv) faltantes.push("RNC del suplidor");
  if (!rncComp) faltantes.push("RNC del comprador");
  if (!ncf) faltantes.push("NCF");
  if (!fe) faltantes.push("fecha de emisión");
  if (total === null) faltantes.push("total");

  return {
    nombre_proveedor: limpiar(l.proveedor.nombre_comercial.valor) ?? limpiar(l.proveedor.razon_social.valor),
    razon_social_proveedor: limpiar(l.proveedor.razon_social.valor),
    rnc_proveedor: rncProv, razon_social_comprador: limpiar(l.comprador.razon_social.valor), rnc_comprador: rncComp,
    ncf, numero_factura: limpiar(l.numero_factura.valor), tipo_comprobante: limpiar(l.tipo_comprobante.valor),
    fecha_emision: fe, fecha_vencimiento: fv, subtotal, descuentos, itbis, total_ocr: total, confianza_ocr: confianza,
    lineas, verificaciones, avisos, faltantes,
  };
}

/**
 * Estado inicial que propone la lectura. No aprueba nada: solo clasifica para revisión.
 * La aprobación final la da administración con decidir_factura().
 */
export function estadoInicial(l: Lectura, n: FacturaNormalizada): "documento_ilegible" | "datos_incompletos" | "pendiente_revision" {
  if (!l.legible) return "documento_ilegible";
  if (n.faltantes.length > 0) return "datos_incompletos";
  return "pendiente_revision";
}
