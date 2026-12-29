import "server-only";
import sharp from "sharp";
import { PDFDocument, rgb, type PDFPage } from "pdf-lib";
import { agrupar, construirMovimientos, sumar } from "@/lib/gastos-calculo";
import { fmtHora, fmtRD, fmtRD2 } from "@/lib/formato";
import { A4, CORAL, DORADO, FONDO, Hoja, LINEA, NOCHE, PETROLEO, ROJO, SUAVE, VERDE, numerar, partir, seguro } from "@/lib/reportes/pdf-base";
import type { DatosExpediente, DocExpediente } from "./datos";

export type TipoExpediente = "completo" | "aprobadas" | "observadas" | "resumen" | "impresion";
export const TIPOS_EXPEDIENTE: Record<Exclude<TipoExpediente, "impresion">, string> = {
  completo: "Expediente completo", aprobadas: "Facturas aprobadas", observadas: "Facturas observadas", resumen: "Resumen ejecutivo",
};

export const ESTADO: Record<string, string> = {
  aprobada: "Aprobada", pendiente_revision: "Pendiente de revisión", rnc_no_coincide: "RNC no coincide", fuera_del_corte: "Fuera del corte",
  posible_duplicado: "Posible duplicado", documento_ilegible: "Documento ilegible", datos_incompletos: "Datos incompletos", rechazada: "Rechazada",
};
export const OBSERVADAS = new Set(["rnc_no_coincide", "fuera_del_corte", "documento_ilegible", "datos_incompletos", "posible_duplicado"]);
const colorEstado = (e: string | undefined) => (e === "aprobada" ? VERDE : e === "rechazada" ? ROJO : e && OBSERVADAS.has(e) ? CORAL : undefined);

// ---- Fechas en hora de República Dominicana (UTC-4, sin horario de verano)
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const rd = (iso: string) => new Date(new Date(iso).getTime() - 4 * 3600000);
const dos = (n: number) => String(n).padStart(2, "0");
export const fechaHora = (iso: string) => { const d = rd(iso); return `${dos(d.getUTCDate())}/${dos(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${fmtHora(iso).replaceAll("\u00a0", " ")}`; };
export const diaLargo = (iso: string) => { const d = rd(iso); return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`; };
const fechaCorta = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}`;
export const rangoSemana = (apertura: string, cierre: string) => `${diaLargo(apertura)} al ${diaLargo(cierre)}`;

export type OpcionesPdf = {
  tipo: TipoExpediente;
  /** Ej.: "Cocina Soy de Villa" o "Consolidado de las seis cocinas". */
  ambito: string;
  usuario: string;
  generado: string;
  /** Lee un original del almacenamiento privado; null si no se pudo. */
  leerOriginal: (ruta: string) => Promise<Uint8Array | null>;
  /** Título para impresiones sin período (ej. "Facturas de diciembre 2026"). */
  titulo?: string;
  /** Solo los originales con su ficha (impresión de una factura). */
  soloOriginales?: boolean;
};

type Entrada = { titulo: string; pagina: number; nivel: 0 | 1 };

export async function generarPdf(d: DatosExpediente, o: OpcionesPdf) {
  const docs = d.documentos.filter((x) =>
    o.tipo === "aprobadas" ? x.factura?.estado === "aprobada" : o.tipo === "observadas" ? !!x.factura && OBSERVADAS.has(x.factura.estado) : true);
  const varias = d.cocinas.length > 1;
  const nombre = (id: string | null) => d.cocinas.find((c) => c.id === id)?.nombreCorto ?? "General";
  const periodoTxt = d.periodo ? rangoSemana(d.periodo.apertura, d.periodo.cierre) : "";
  const titulo = o.titulo ?? (o.tipo === "impresion" ? "Impresión de facturas" : TIPOS_EXPEDIENTE[o.tipo]);

  const pdf = await PDFDocument.create();
  pdf.setTitle(seguro(`${titulo} · ${o.ambito}${periodoTxt ? ` · ${periodoTxt}` : ""}`));
  pdf.setCreator("Control de facturas · seis cocinas"); pdf.setCreationDate(new Date(o.generado));
  const h = new Hoja(pdf, `${o.ambito}${d.periodo ? ` · Semana ${fechaCorta(rd(d.periodo.apertura).toISOString().slice(0, 10))}` : ""}`);
  await h.iniciar(false);
  const pagActual = () => pdf.getPages().indexOf(h.page) + 1;

  const conSecciones = o.tipo === "completo" || o.tipo === "resumen";
  const conOriginales = o.tipo !== "resumen";
  const facturas = docs.flatMap((x) => (x.factura ? [x.factura] : []));
  const base = construirMovimientos(facturas, d.notas);
  const total = sumar(base.movs);

  // ---- Secciones previstas (para reservar las páginas del índice)
  const secciones: string[] = [];
  if (conSecciones) secciones.push("Resumen de recepción", "Totales del período", "Consolidado de gastos", "Relación de suplidores");
  secciones.push("Relación de documentos");
  if (conSecciones) secciones.push("Observaciones de la IA", "Historial de encargados", "Informe de incidencias");
  const cocinasConDocs = d.cocinas.filter((c) => docs.some((x) => x.cocinaId === c.id));
  if (conOriginales && docs.length) secciones.push("Facturas originales", ...(varias ? cocinasConDocs.map((c) => `  ${c.nombreCorto}`) : []));
  const indice: Entrada[] = [];
  const marcar = (t: string, nivel: 0 | 1 = 0) => indice.push({ titulo: t, pagina: pagActual(), nivel });

  // ---- 1. Portada
  const resumido = !!o.soloOriginales;
  if (!resumido) dibujarPortada(pdf.addPage(A4), h, { titulo, ambito: o.ambito, periodoTxt, d, total, docs: docs.length, facturas: facturas.length, usuario: o.usuario, generado: o.generado, tipo: o.tipo });

  // ---- 2. Índice (páginas reservadas; se llenan al final)
  const porPagina = 30;
  const paginasIndice = resumido ? [] : Array.from({ length: Math.max(1, Math.ceil(secciones.length / porPagina)) }, () => h.nueva());

  // ---- 3. Contenido
  if (conSecciones) {
    h.nueva(); h.seccion("Resumen de recepción"); marcar("Resumen de recepción");
    const filas = d.cocinas.map((c) => {
      const env = d.envios.filter((e) => e.cocinaId === c.id);
      const dc = docs.filter((x) => x.cocinaId === c.id);
      const encs = d.encargadosActivos.filter((e) => e.cocinaId === c.id).length;
      const sin = d.sinEnvio.filter((e) => e.cocinaId === c.id).length;
      return [c.nombreCorto, String(encs), String(encs - sin), String(env.length), String(env.reduce((s, e) => s + e.archivos, 0)), String(dc.length),
        String(dc.filter((x) => x.fueraDePlazo).length), String(dc.filter((x) => !x.factura).length), String(dc.filter((x) => x.factura).length)];
    });
    h.tabla(["Cocina", "Encarg.", "Enviaron", "Envíos", "Archivos", "Docs.", "Fuera plazo", "Sin leer", "Facturas"], filas, [105, 50, 52, 48, 52, 48, 60, 50, 50], ["i", "d", "d", "d", "d", "d", "d", "d", "d"]);
    if (d.sinEnvio.length) {
      h.texto("Encargados que no enviaron documentos en el período", { size: 10, bold: true, color: CORAL });
      h.parrafo(d.sinEnvio.map((e) => `${e.nombre} (${nombre(e.cocinaId)})`).join(" · "));
    } else if (d.encargadosActivos.length) h.texto("Todos los encargados activos enviaron documentos en el período.", { size: 9.5, color: VERDE });
    h.parrafo("Fuera de plazo: documentos recibidos después de la hora de cierre. Sin leer: documentos que la lectura automática aún no ha convertido en factura.", { size: 8, color: SUAVE });

    h.seccion("Totales del período"); marcar("Totales del período");
    h.tabla(["Concepto", "Importe"], [
      ["Total de documentos recibidos", String(docs.length)], ["Total de facturas", String(facturas.length)],
      ["Aprobado por administración", fmtRD2(total.aprobado)], ["Notas de crédito aprobadas", `-${fmtRD2(total.creditos)}`], ["Aprobado neto", fmtRD2(total.neto)],
      ["Observado (leído automáticamente, no aprobado)", fmtRD2(total.observado)], ["Pendiente de revisión (leído automáticamente, no aprobado)", fmtRD2(total.pendiente)],
      ["No sumadas: posibles duplicados y rechazadas", String(base.excluidas.length)],
    ], [380, 135], ["i", "d"]);
    if (d.periodo) estadoCierre(h, d);

    h.seccion("Consolidado de gastos"); marcar("Consolidado de gastos");
    if (varias) {
      h.texto("Por cocina", { size: 10.5, bold: true, color: PETROLEO });
      h.tabla(["Cocina", "Aprobado neto", "Observado", "Pendiente", "Fact."], d.cocinas.map((c) => { const s = sumar(base.movs.filter((m) => m.cocinaId === c.id)); return [c.nombreCorto, fmtRD(s.neto), fmtRD(s.observado), fmtRD(s.pendiente), String(s.facturas)]; }),
        [175, 95, 95, 95, 55], ["i", "d", "d", "d", "d"]);
    }
    h.texto("Por categoría de gasto", { size: 10.5, bold: true, color: PETROLEO });
    const porCat = agrupar(base.movs, (m) => m.categoria).sort((a, b) => b.neto + b.pendiente + b.observado - (a.neto + a.pendiente + a.observado));
    if (porCat.length) h.tabla(["Categoría", "Aprobado neto", "Observado", "Pendiente", "Fact."], porCat.map((r) => [r.clave, fmtRD(r.neto), fmtRD(r.observado), fmtRD(r.pendiente), String(r.facturas)]), [175, 95, 95, 95, 55], ["i", "d", "d", "d", "d"]);
    else h.texto("Sin facturas en el período.", { size: 9.5, color: SUAVE });

    h.seccion("Relación de suplidores"); marcar("Relación de suplidores");
    const porSup = agrupar(base.movs, (m) => m.proveedor).sort((a, b) => b.neto + b.pendiente + b.observado - (a.neto + a.pendiente + a.observado));
    const rncDe = new Map(facturas.map((f) => [f.proveedor, f.rnc ?? ""]));
    if (porSup.length) h.tabla(["Suplidor", "RNC", "Aprobado neto", "Observado + pend.", "Fact."], porSup.map((r) => [r.clave, rncDe.get(r.clave) ?? "", fmtRD(r.neto), fmtRD(r.observado + r.pendiente), String(r.facturas)]), [185, 85, 95, 100, 50], ["i", "i", "d", "d", "d"]);
    else h.texto("Sin suplidores en el período.", { size: 9.5, color: SUAVE });
  }

  // Relación de documentos
  if (!resumido) {
  if (!conSecciones) h.nueva();
  h.seccion(o.tipo === "aprobadas" ? "Relación de facturas aprobadas" : o.tipo === "observadas" ? "Relación de facturas observadas" : "Relación de documentos");
  marcar("Relación de documentos");
  if (docs.length) {
    const anch = varias ? [62, 62, 52, 120, 80, 70, 69] : [66, 60, 150, 88, 80, 71];
    const cab = varias ? ["Código", "Cocina", "Emisión", "Suplidor", "NCF", "Estado", "Total"] : ["Código", "Emisión", "Suplidor", "NCF", "Estado", "Total"];
    const filas: string[][] = [], colores: (ReturnType<typeof rgb> | undefined)[][] = [];
    for (const x of docs) {
      const f = x.factura;
      const totalTxt = f ? (f.estado === "aprobada" && f.totalAprobado !== null ? fmtRD2(f.totalAprobado) : f.totalOcr !== null ? `${fmtRD2(f.totalOcr)}*` : "—") : "—";
      const fila = [f?.codigo ?? "Sin leer", ...(varias ? [nombre(x.cocinaId)] : []), f ? fechaCorta(f.fecha) + (f.fechaEstimada ? "~" : "") : fechaHora(x.recibido).slice(0, 10),
        f?.proveedor ?? x.nombre, f?.ncf ?? "—", f ? ESTADO[f.estado] ?? f.estado : "Sin leer", totalTxt];
      filas.push(fila);
      colores.push(fila.map((_, i) => (i === fila.length - 2 ? colorEstado(f?.estado) : undefined)));
    }
    h.tabla(cab, filas, anch, varias ? ["i", "i", "i", "i", "i", "i", "d"] : ["i", "i", "i", "i", "i", "d"], colores);
    h.parrafo("* Total leído automáticamente, aún no aprobado. ~ Sin fecha de emisión legible: se muestra la fecha de recepción. Los totales aprobados los fija administración.", { size: 8, color: SUAVE });
  } else h.texto("No hay documentos en este apartado.", { size: 9.5, color: SUAVE });
  }

  if (conSecciones) {
    h.nueva(); h.seccion("Observaciones de la IA"); marcar("Observaciones de la IA");
    h.parrafo("La inteligencia artificial solo recomienda y explica. La decisión final corresponde a administración. Las posibles alteraciones son alertas para investigar, nunca una acusación.", { size: 8.5, color: SUAVE });
    h.y -= 4;
    const conHallazgos = facturas.filter((f) => f.auditoria && (f.auditoria.semaforo !== "verde" || f.auditoria.hallazgos.some((x) => x.gravedad !== "ok")));
    if (!conHallazgos.length) h.texto(facturas.length ? "La auditoría no encontró observaciones en las facturas de este período." : "Sin facturas auditadas en el período.", { size: 9.5, color: SUAVE });
    for (const f of conHallazgos) {
      h.espacio(40);
      const sem = f.auditoria!.semaforo;
      h.page.drawCircle({ x: 45, y: h.y + 3.5, size: 4, color: sem === "rojo" ? ROJO : sem === "amarillo" ? DORADO : VERDE });
      h.texto(`${f.codigo} · ${varias ? `${nombre(f.cocinaId)} · ` : ""}${f.proveedor} · ${ESTADO[f.estado] ?? f.estado}`, { size: 9.5, bold: true, x: 54 });
      for (const x of f.auditoria!.hallazgos.filter((x) => x.gravedad !== "ok")) h.parrafo(`- ${x.mensaje}`, { size: 8.5, x: 60 });
      if (f.auditoria!.explicacion) h.parrafo(f.auditoria!.explicacion, { size: 8.5, x: 60, color: SUAVE });
      h.y -= 4;
    }

    h.seccion("Historial de encargados"); marcar("Historial de encargados");
    if (d.envios.length) h.tabla(["Recibido", ...(varias ? ["Cocina"] : []), "Encargado", "Archivos", "Canal", "Plazo"],
      d.envios.map((e) => [fechaHora(e.recibido), ...(varias ? [nombre(e.cocinaId)] : []), e.encargado + (e.corrige ? " (corrección)" : ""), String(e.archivos), e.canal === "whatsapp" ? "WhatsApp" : "Portal", e.fueraDePlazo ? "Fuera de plazo" : "A tiempo"]),
      varias ? [85, 75, 150, 50, 60, 95] : [90, 205, 55, 65, 100], varias ? ["i", "i", "i", "d", "i", "i"] : ["i", "i", "d", "i", "i"],
      d.envios.map((e) => [undefined, ...(varias ? [undefined] : []), undefined, undefined, undefined, e.fueraDePlazo ? CORAL : VERDE]));
    else h.texto("No hubo envíos en el período.", { size: 9.5, color: SUAVE });

    h.seccion("Informe de incidencias"); marcar("Informe de incidencias");
    if (!d.alertas.length && !d.excepciones.length) h.texto("Sin alertas ni excepciones registradas en el período.", { size: 9.5, color: SUAVE });
    for (const a of d.alertas) {
      h.espacio(30);
      h.texto(`${fechaHora(a.fecha)} · ${nombre(a.cocinaId)} · Prioridad ${a.prioridad} · ${a.tipo.replace(/_/g, " ")}${a.factura ? ` · ${a.factura}` : ""} · ${a.estado}`, { size: 9, bold: true, color: a.prioridad === "alta" ? ROJO : NOCHE });
      h.parrafo(a.motivo, { size: 8.5, x: 48 });
      h.y -= 2;
    }
    if (d.excepciones.length) {
      h.texto("Excepciones autorizadas después del cierre", { size: 10.5, bold: true, color: PETROLEO });
      h.tabla(["Fecha", "Factura", "Cambio", "Autorizó", "Motivo"], d.excepciones.map((x) => [fechaHora(x.fecha), x.factura, `${ESTADO[x.anterior] ?? x.anterior} > ${ESTADO[x.nuevo] ?? x.nuevo}`, x.usuario, x.motivo]),
        [80, 60, 130, 90, 155], ["i", "i", "i", "i", "i"]);
    }
  }

  // ---- 4. Originales
  if (conOriginales && docs.length) {
    let primera = true;
    for (const c of d.cocinas) {
      const dc = docs.filter((x) => x.cocinaId === c.id);
      if (!dc.length) continue;
      for (const [i, x] of dc.entries()) {
        const bytes = await o.leerOriginal(x.ruta);
        const paginas = await agregarOriginal(pdf, h, x, bytes, c.nombreCorto);
        if (i === 0) {
          const p = pdf.getPages().indexOf(paginas[0]) + 1;
          if (primera) { indice.push({ titulo: "Facturas originales", pagina: p, nivel: 0 }); primera = false; }
          if (varias) indice.push({ titulo: c.nombreCorto, pagina: p, nivel: 1 });
        }
      }
    }
  }

  // ---- 5. Índice y numeración
  let k = 0;
  for (const pg of paginasIndice) {
    let y = A4[1] - 90;
    pg.drawText(k === 0 ? "Índice" : "Índice (continuación)", { x: 40, y, size: 18, font: h.b, color: NOCHE }); y -= 34;
    for (const e of indice.slice(k, k + porPagina)) {
      const x = e.nivel ? 62 : 40;
      const t = seguro(e.titulo), n = String(e.pagina);
      const fuente = e.nivel ? h.f : h.b;
      pg.drawText(t, { x, y, size: 10.5, font: fuente, color: NOCHE });
      const wT = fuente.widthOfTextAtSize(t, 10.5), wN = h.f.widthOfTextAtSize(n, 10.5);
      for (let px = x + wT + 6; px < A4[0] - 46 - wN; px += 4) pg.drawText(".", { x: px, y, size: 9, font: h.f, color: LINEA });
      pg.drawText(n, { x: A4[0] - 40 - wN, y, size: 10.5, font: h.f, color: NOCHE });
      y -= 21;
    }
    k += porPagina;
  }
  numerar(pdf, h.f, `${titulo} · ${o.ambito}${d.periodo ? ` · ${fechaHora(d.periodo.apertura).slice(0, 10)} a ${fechaHora(d.periodo.cierre).slice(0, 10)}` : ""} · Generado ${fechaHora(o.generado)}`);
  const bytes = await pdf.save();
  return { bytes, paginas: pdf.getPageCount(), facturas: facturas.length };
}

function estadoCierre(h: Hoja, d: DatosExpediente) {
  const p = d.periodo!;
  h.y -= 2;
  if (p.estado === "cerrado") {
    h.texto(`Semana cerrada el ${fechaHora(p.cerradoEn ?? p.cierre)}${p.cerradoPor ? ` por ${p.cerradoPor}` : ""}.`, { size: 9.5, bold: true, color: VERDE });
    if (p.conPendientes) h.parrafo(`Se cerró con documentos pendientes por autorización administrativa. Justificación: ${p.justificacion ?? "—"}`, { size: 9, color: CORAL });
  } else h.texto("Semana aún no cerrada: este documento es un borrador y sus cifras pueden cambiar.", { size: 9.5, bold: true, color: CORAL });
}

function dibujarPortada(pg: PDFPage, h: Hoja, a: {
  titulo: string; ambito: string; periodoTxt: string; d: DatosExpediente; total: ReturnType<typeof sumar>; docs: number; facturas: number; usuario: string; generado: string; tipo: TipoExpediente;
}) {
  const [W, H] = A4;
  pg.drawRectangle({ x: 0, y: H - 300, width: W, height: 300, color: NOCHE });
  pg.drawRectangle({ x: 56, y: H - 120, width: 70, height: 4, color: DORADO });
  pg.drawText("CONTROL DE FACTURAS · SEIS COCINAS", { x: 56, y: H - 96, size: 10, font: h.b, color: DORADO });
  let y = H - 165;
  for (const l of partir(a.titulo, h.b, 30, W - 112)) { pg.drawText(l, { x: 56, y, size: 30, font: h.b, color: rgb(1, 1, 1) }); y -= 36; }
  for (const l of partir(a.ambito, h.f, 16, W - 112)) { pg.drawText(l, { x: 56, y: y - 4, size: 16, font: h.f, color: rgb(1, 1, 1) }); y -= 22; }
  y = H - 345;
  if (a.periodoTxt) {
    pg.drawText("PERÍODO SEMANAL", { x: 56, y, size: 8.5, font: h.b, color: SUAVE }); y -= 18;
    for (const l of partir(a.periodoTxt.charAt(0).toUpperCase() + a.periodoTxt.slice(1), h.f, 13, W - 112)) { pg.drawText(l, { x: 56, y, size: 13, font: h.f, color: NOCHE }); y -= 18; }
    const p = a.d.periodo!;
    const est = p.estado === "cerrado" ? `Cerrada el ${fechaHora(p.cerradoEn ?? p.cierre)}${p.conPendientes ? " (con pendientes autorizados)" : ""}` : "Semana sin cerrar: borrador";
    pg.drawText(seguro(est), { x: 56, y: y - 2, size: 10, font: h.b, color: p.estado === "cerrado" ? VERDE : CORAL }); y -= 30;
  }
  // Cifras principales
  const cajas: [string, string][] = a.tipo === "impresion" ? [["Documentos", String(a.docs)], ["Facturas", String(a.facturas)]] : [
    ["Documentos", String(a.docs)], ["Facturas", String(a.facturas)], ["Aprobado neto", fmtRD(a.total.neto)], ["Observado", fmtRD(a.total.observado)], ["Pendiente", fmtRD(a.total.pendiente)],
  ];
  const ancho = (W - 112 - (cajas.length - 1) * 8) / cajas.length;
  cajas.forEach(([t, v], i) => {
    const x = 56 + i * (ancho + 8);
    pg.drawRectangle({ x, y: y - 58, width: ancho, height: 58, color: FONDO, borderColor: LINEA, borderWidth: 0.8 });
    pg.drawText(seguro(t.toUpperCase()), { x: x + 9, y: y - 18, size: 7, font: h.b, color: SUAVE });
    const s = seguro(v); let size = 14;
    while (h.b.widthOfTextAtSize(s, size) > ancho - 18 && size > 8) size -= 0.5;
    pg.drawText(s, { x: x + 9, y: y - 42, size, font: h.b, color: i === 2 ? VERDE : i === 3 ? CORAL : NOCHE });
  });
  y -= 92;
  if (a.tipo !== "impresion") {
    pg.drawText("CONTENIDO", { x: 56, y, size: 8.5, font: h.b, color: SUAVE }); y -= 16;
    const cont = a.tipo === "completo"
      ? ["Resumen de recepción y totales", "Consolidado de gastos y relación de suplidores", "Relación de documentos", "Observaciones de la IA", "Historial de encargados e informe de incidencias", "Facturas y documentos originales"]
      : a.tipo === "resumen" ? ["Resumen de recepción y totales", "Consolidado de gastos y relación de suplidores", "Relación de documentos", "Observaciones de la IA", "Historial de encargados e informe de incidencias"]
      : ["Relación de facturas", "Facturas originales"];
    for (const c of cont) { pg.drawText(seguro(`· ${c}`), { x: 60, y, size: 10, font: h.f, color: NOCHE }); y -= 15; }
  }
  pg.drawLine({ start: { x: 56, y: 92 }, end: { x: W - 56, y: 92 }, thickness: 0.6, color: LINEA });
  pg.drawText(seguro(`Generado el ${fechaHora(a.generado)} por ${a.usuario}`), { x: 56, y: 74, size: 9, font: h.f, color: SUAVE });
  pg.drawText(seguro("Los originales se reproducen sin recortes ni deformaciones. Ningún original se modifica ni se borra."), { x: 56, y: 60, size: 8, font: h.f, color: SUAVE });
}

/** Una o más páginas con el original (foto o PDF) a tamaño completo, sin deformar, con su ficha arriba. */
async function agregarOriginal(pdf: PDFDocument, h: Hoja, x: DocExpediente, bytes: Uint8Array | null, cocina: string): Promise<PDFPage[]> {
  const nuevas: PDFPage[] = [];
  const encabezado = (pg: PDFPage, parte?: string) => {
    const { width: W, height: H } = pg.getSize();
    pg.drawRectangle({ x: 0, y: H - 52, width: W, height: 52, color: FONDO });
    pg.drawRectangle({ x: 0, y: H - 52, width: 4, height: 52, color: colorEstado(x.factura?.estado) ?? PETROLEO });
    const f = x.factura;
    const l1 = seguro(`${f?.codigo ?? "Documento sin leer"} · ${cocina} · ${f?.proveedor ?? x.nombre}${parte ? ` · ${parte}` : ""}`);
    const l2 = seguro(f
      ? `NCF ${f.ncf ?? "—"} · Emisión ${f.fechaEstimada ? "—" : fechaCorta(f.fecha)} · Total ${f.estado === "aprobada" && f.totalAprobado !== null ? `${fmtRD2(f.totalAprobado)} aprobado` : f.totalOcr !== null ? `${fmtRD2(f.totalOcr)} (OCR)` : "—"} · ${ESTADO[f.estado] ?? f.estado}`
      : "La lectura automática aún no ha procesado este documento.");
    const l3 = seguro(`Recibido ${fechaHora(x.recibido)} de ${x.encargado}${x.fueraDePlazo ? " (fuera de plazo)" : ""} · Archivo: ${x.nombre}`);
    const corta = (t: string, fuente = h.f, size = 8) => { let s = t; while (fuente.widthOfTextAtSize(s, size) > W - 60 && s.length > 4) s = s.slice(0, -2) + "."; return s; };
    pg.drawText(corta(l1, h.b, 10), { x: 22, y: H - 18, size: 10, font: h.b, color: NOCHE });
    pg.drawText(corta(l2), { x: 22, y: H - 32, size: 8, font: h.f, color: NOCHE });
    pg.drawText(corta(l3), { x: 22, y: H - 44, size: 8, font: h.f, color: SUAVE });
  };
  const area = (pg: PDFPage) => { const { width: W, height: H } = pg.getSize(); return { x: 22, y: 38, w: W - 44, h: H - 52 - 8 - 38 }; };
  const aviso = (motivo: string) => {
    const pg = pdf.addPage(A4); nuevas.push(pg); encabezado(pg);
    pg.drawText(seguro(motivo), { x: 40, y: A4[1] / 2, size: 11, font: h.b, color: CORAL });
    pg.drawText(seguro("El original sigue guardado en la plataforma: ábralo desde la ficha de la factura."), { x: 40, y: A4[1] / 2 - 18, size: 9, font: h.f, color: SUAVE });
  };
  if (!bytes) { aviso("No se pudo leer el original del almacenamiento."); return nuevas; }

  if (x.tipo.startsWith("image/")) {
    try {
      // Respeta la orientación de la cámara (EXIF) y reduce a una resolución de impresión (≈ 240 ppp en A4) sin recortar.
      const { data, info } = await sharp(bytes).rotate().resize({ width: 2200, height: 2200, fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" }).jpeg({ quality: 85 }).toBuffer({ resolveWithObject: true });
      const img = await pdf.embedJpg(data);
      const horizontal = info.width > info.height * 1.15;
      const pg = pdf.addPage(horizontal ? [A4[1], A4[0]] : A4); nuevas.push(pg); encabezado(pg);
      const a = area(pg);
      const s = Math.min(a.w / info.width, a.h / info.height);
      const w = info.width * s, hh = info.height * s;
      pg.drawImage(img, { x: a.x + (a.w - w) / 2, y: a.y + (a.h - hh) / 2, width: w, height: hh });
    } catch {
      aviso("La imagen original no se pudo procesar (formato dañado).");
    }
    return nuevas;
  }
  if (x.tipo === "application/pdf") {
    try {
      const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const n = src.getPageCount();
      const embebidas = await pdf.embedPages(src.getPages());
      embebidas.forEach((e, i) => {
        const horizontal = e.width > e.height * 1.15;
        const pg = pdf.addPage(horizontal ? [A4[1], A4[0]] : A4); nuevas.push(pg); encabezado(pg, n > 1 ? `página ${i + 1} de ${n}` : undefined);
        const a = area(pg);
        const s = Math.min(a.w / e.width, a.h / e.height, 2);
        const w = e.width * s, hh = e.height * s;
        pg.drawPage(e, { x: a.x + (a.w - w) / 2, y: a.y + (a.h - hh) / 2, width: w, height: hh });
        pg.drawRectangle({ x: a.x + (a.w - w) / 2, y: a.y + (a.h - hh) / 2, width: w, height: hh, borderColor: LINEA, borderWidth: 0.6 });
      });
    } catch {
      aviso("El PDF original está protegido o dañado y no se pudo incrustar.");
    }
    return nuevas;
  }
  aviso("Tipo de archivo no imprimible.");
  return nuevas;
}
