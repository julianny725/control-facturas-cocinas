import "server-only";
import ExcelJS from "exceljs";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { agrupar, construirMovimientos, filtrar, productos, sumar, type FacturaGasto, type Filtros, type NotaGasto } from "@/lib/gastos-calculo";
import type { Cocina } from "@/lib/cocinas";
import { fmtRD } from "@/lib/formato";

type Datos = { cocinas: Cocina[]; facturas: FacturaGasto[]; notas: NotaGasto[]; filtros: Filtros; generado: string; usuario: string };
const ESTADO: Record<string, string> = {
  aprobada: "Aprobada", pendiente_revision: "Pendiente de revisión", rnc_no_coincide: "RNC no coincide", fuera_del_corte: "Fuera del corte",
  posible_duplicado: "Posible duplicado", documento_ilegible: "Documento ilegible", datos_incompletos: "Datos incompletos", rechazada: "Rechazada",
};

function calcular(d: Datos) {
  const base = construirMovimientos(d.facturas, d.notas);
  const movs = filtrar(base.movs, d.filtros);
  const excl = filtrar(base.excluidas, d.filtros);
  const nombre = (id: string) => d.cocinas.find((c) => c.id === id)?.nombreCorto ?? "?";
  const orden = (a: { neto: number; pendiente: number; observado: number }, b: typeof a) => b.neto + b.pendiente + b.observado - (a.neto + a.pendiente + a.observado);
  const idsFact = new Set(movs.filter((m) => m.estado !== "credito").map((m) => m.facturaId));
  return {
    total: sumar(movs),
    porCocina: d.cocinas.filter((c) => !d.filtros.cocinas.length || d.filtros.cocinas.includes(c.id)).map((c) => ({ clave: c.nombreCorto, ...sumar(movs.filter((m) => m.cocinaId === c.id)) })),
    porCategoria: agrupar(movs, (m) => m.categoria).sort(orden),
    porSuplidor: agrupar(movs, (m) => m.proveedor).sort(orden),
    productos: productos(d.facturas, d.filtros),
    facturas: d.facturas.filter((f) => idsFact.has(f.id)).sort((a, b) => a.fecha.localeCompare(b.fecha)),
    notas: d.notas.filter((n) => movs.some((m) => m.estado === "credito" && m.facturaId === n.facturaId && m.fecha === n.fecha)),
    excluidas: excl,
    nombre,
  };
}

const describirFiltros = (d: Datos) => [
  `Período: ${d.filtros.desde} a ${d.filtros.hasta} (fecha de emisión)`,
  `Cocinas: ${d.filtros.cocinas.length ? d.filtros.cocinas.map((id) => d.cocinas.find((c) => c.id === id)?.nombreCorto).join(", ") : "todas"}`,
  d.filtros.categoria ? `Categoría: ${d.filtros.categoria}` : "",
  d.filtros.proveedor ? `Suplidor: ${d.filtros.proveedor}` : "",
].filter(Boolean);

// ---------------------------------------------------------------- Excel
export async function excelGastos(d: Datos) {
  const c = calcular(d);
  const wb = new ExcelJS.Workbook();
  wb.creator = "Control de facturas · seis cocinas";
  wb.created = new Date(d.generado);
  const MONEDA = '"RD$"#,##0.00;[Red]-"RD$"#,##0.00';
  const encabezado = (ws: ExcelJS.Worksheet) => {
    const f = ws.getRow(1);
    f.font = { bold: true, color: { argb: "FFFFFFFF" } };
    f.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0E5A6B" } };
    ws.views = [{ state: "frozen", ySplit: 1 }];
  };
  const hojaResumen = (nombre: string, etiqueta: string, filas: { clave: string; aprobado: number; creditos: number; neto: number; pendiente: number; observado: number; facturas: number }[]) => {
    const ws = wb.addWorksheet(nombre);
    ws.columns = [
      { header: etiqueta, key: "clave", width: 34 }, { header: "Aprobado", key: "aprobado", width: 16, style: { numFmt: MONEDA } },
      { header: "Notas de crédito", key: "creditos", width: 16, style: { numFmt: MONEDA } }, { header: "Aprobado neto", key: "neto", width: 16, style: { numFmt: MONEDA } },
      { header: "Pendiente (OCR)", key: "pendiente", width: 16, style: { numFmt: MONEDA } }, { header: "Observado (OCR)", key: "observado", width: 16, style: { numFmt: MONEDA } },
      { header: "Facturas", key: "facturas", width: 10 },
    ];
    ws.addRows(filas);
    const t = ws.addRow({ clave: "Total", aprobado: { formula: `SUM(B2:B${filas.length + 1})` }, creditos: { formula: `SUM(C2:C${filas.length + 1})` }, neto: { formula: `SUM(D2:D${filas.length + 1})` }, pendiente: { formula: `SUM(E2:E${filas.length + 1})` }, observado: { formula: `SUM(F2:F${filas.length + 1})` } });
    t.font = { bold: true };
    encabezado(ws);
  };

  const res = wb.addWorksheet("Resumen");
  res.columns = [{ width: 34 }, { width: 22 }];
  res.addRow(["Reporte de gastos"]).font = { bold: true, size: 14, color: { argb: "FF0F2A3D" } };
  for (const l of describirFiltros(d)) res.addRow([l]);
  res.addRow([`Generado: ${d.generado.slice(0, 16).replace("T", " ")} UTC por ${d.usuario}`]);
  res.addRow([]);
  for (const [k, v] of [["Aprobado", c.total.aprobado], ["Notas de crédito aprobadas", c.total.creditos], ["Aprobado neto", c.total.neto], ["Pendiente de revisión (leído por OCR)", c.total.pendiente], ["Observado (leído por OCR)", c.total.observado]] as const) {
    const r = res.addRow([k, v]); r.getCell(2).numFmt = MONEDA;
  }
  res.addRow(["Facturas incluidas", c.total.facturas]);
  res.addRow(["No sumadas (posibles duplicados y rechazadas)", c.excluidas.length]);
  res.addRow([]);
  res.addRow(["Lo pendiente y lo observado no es gasto aprobado. Los posibles duplicados y las rechazadas no se suman."]).font = { italic: true, color: { argb: "FF5B6B7C" } };

  hojaResumen("Por cocina", "Cocina", c.porCocina);
  hojaResumen("Por categoría", "Categoría", c.porCategoria);
  hojaResumen("Por suplidor", "Suplidor", c.porSuplidor);

  const wp = wb.addWorksheet("Por producto");
  wp.columns = [{ header: "Producto", key: "producto", width: 40 }, { header: "Unidad", key: "unidad", width: 10 }, { header: "Cantidad", key: "cantidad", width: 12 }, { header: "Importe aprobado", key: "monto", width: 18, style: { numFmt: MONEDA } }, { header: "Facturas", key: "facturas", width: 10 }];
  wp.addRows(c.productos); encabezado(wp);

  const wf = wb.addWorksheet("Facturas");
  wf.columns = [
    { header: "Código", key: "codigo", width: 12 }, { header: "Cocina", key: "cocina", width: 14 }, { header: "Fecha", key: "fecha", width: 12 }, { header: "Fecha estimada", key: "est", width: 10 },
    { header: "Suplidor", key: "proveedor", width: 30 }, { header: "RNC suplidor", key: "rnc", width: 14 }, { header: "NCF", key: "ncf", width: 16 }, { header: "Estado", key: "estado", width: 20 },
    { header: "Categoría", key: "categoria", width: 20 }, { header: "Total leído (OCR)", key: "ocr", width: 16, style: { numFmt: MONEDA } }, { header: "Total aprobado", key: "aprobado", width: 16, style: { numFmt: MONEDA } },
  ];
  wf.addRows(c.facturas.map((f) => ({ codigo: f.codigo, cocina: c.nombre(f.cocinaId), fecha: f.fecha, est: f.fechaEstimada ? "sí (recepción)" : "", proveedor: f.proveedor, rnc: f.rnc, ncf: f.ncf, estado: ESTADO[f.estado] ?? f.estado, categoria: f.categoria ?? "Sin clasificar", ocr: f.totalOcr, aprobado: f.totalAprobado })));
  wf.autoFilter = { from: "A1", to: "K1" }; encabezado(wf);

  const wn = wb.addWorksheet("Notas de crédito");
  wn.columns = [{ header: "Fecha", key: "fecha", width: 12 }, { header: "Cocina", key: "cocina", width: 14 }, { header: "Tipo", key: "tipo", width: 14 }, { header: "NCF", key: "ncf", width: 16 }, { header: "Factura original", key: "factura", width: 14 }, { header: "Monto", key: "monto", width: 16, style: { numFmt: MONEDA } }];
  wn.addRows(c.notas.map((n) => ({ fecha: n.fecha, cocina: c.nombre(n.cocinaId), tipo: n.tipo.replace("_", " "), ncf: n.ncf, factura: d.facturas.find((f) => f.id === n.facturaId)?.codigo, monto: n.monto }))); encabezado(wn);

  const we = wb.addWorksheet("No sumadas");
  we.columns = [{ header: "Código", key: "codigo", width: 12 }, { header: "Cocina", key: "cocina", width: 14 }, { header: "Fecha", key: "fecha", width: 12 }, { header: "Motivo", key: "motivo", width: 20 }, { header: "Total leído (OCR)", key: "monto", width: 16, style: { numFmt: MONEDA } }];
  we.addRows(c.excluidas.map((x) => ({ codigo: x.codigo, cocina: c.nombre(x.cocinaId), fecha: x.fecha, motivo: x.motivo === "rechazada" ? "Rechazada" : "Posible duplicado", monto: x.monto }))); encabezado(we);

  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ---------------------------------------------------------------- PDF
const A4: [number, number] = [595.28, 841.89];
const NOCHE = rgb(0.06, 0.16, 0.24), PETROLEO = rgb(0.05, 0.35, 0.42), SUAVE = rgb(0.36, 0.42, 0.49), LINEA = rgb(0.89, 0.92, 0.94), DORADO = rgb(0.79, 0.65, 0.36);
/** Helvetica estándar solo admite WinAnsi: se reemplazan los caracteres que no tiene. */
const seguro = (t: string) => t.replace(/[−–—]/g, "-").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");

class Hoja {
  doc: PDFDocument; f!: PDFFont; b!: PDFFont; page!: PDFPage; y = 0; paginas: PDFPage[] = [];
  constructor(doc: PDFDocument, readonly titulo: string) { this.doc = doc; }
  async iniciar() { this.f = await this.doc.embedFont(StandardFonts.Helvetica); this.b = await this.doc.embedFont(StandardFonts.HelveticaBold); this.nueva(); }
  nueva() {
    this.page = this.doc.addPage(A4); this.paginas.push(this.page);
    this.page.drawRectangle({ x: 0, y: A4[1] - 46, width: A4[0], height: 46, color: NOCHE });
    this.page.drawText("CONTROL DE FACTURAS · SEIS COCINAS", { x: 40, y: A4[1] - 28, size: 9, font: this.b, color: DORADO });
    this.page.drawText(seguro(this.titulo), { x: A4[0] - 40 - this.f.widthOfTextAtSize(seguro(this.titulo), 9), y: A4[1] - 28, size: 9, font: this.f, color: rgb(1, 1, 1) });
    this.y = A4[1] - 76;
  }
  espacio(h: number) { if (this.y - h < 50) this.nueva(); }
  texto(t: string, o: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; x?: number } = {}) {
    const size = o.size ?? 10;
    this.espacio(size + 6);
    this.page.drawText(seguro(t), { x: o.x ?? 40, y: this.y, size, font: o.bold ? this.b : this.f, color: o.color ?? NOCHE });
    this.y -= size + 6;
  }
  tabla(cabecera: string[], filas: string[][], anchos: number[], alinear: ("i" | "d")[]) {
    const fila = (celdas: string[], negrita: boolean, fondo?: ReturnType<typeof rgb>) => {
      this.espacio(18);
      if (fondo) this.page.drawRectangle({ x: 40, y: this.y - 5, width: A4[0] - 80, height: 17, color: fondo });
      let x = 44;
      celdas.forEach((c, i) => {
        let t = seguro(c);
        const fuente = negrita ? this.b : this.f;
        while (fuente.widthOfTextAtSize(t, 8.5) > anchos[i] - 6 && t.length > 1) t = t.slice(0, -2) + ".";
        const w = fuente.widthOfTextAtSize(t, 8.5);
        this.page.drawText(t, { x: alinear[i] === "d" ? x + anchos[i] - 8 - w : x, y: this.y, size: 8.5, font: fuente, color: negrita && fondo ? rgb(1, 1, 1) : NOCHE });
        x += anchos[i];
      });
      this.y -= 17;
      this.page.drawLine({ start: { x: 40, y: this.y + 11 }, end: { x: A4[0] - 40, y: this.y + 11 }, thickness: 0.5, color: LINEA });
    };
    fila(cabecera, true, PETROLEO);
    for (const f of filas) fila(f, false);
    this.y -= 8;
  }
}

export async function pdfGastos(d: Datos) {
  const c = calcular(d);
  const doc = await PDFDocument.create();
  doc.setTitle("Reporte de gastos"); doc.setCreator("Control de facturas · seis cocinas"); doc.setCreationDate(new Date(d.generado));
  const h = new Hoja(doc, `Reporte de gastos · ${d.filtros.desde} a ${d.filtros.hasta}`);
  await h.iniciar();
  h.texto("Reporte de gastos", { size: 20, bold: true });
  for (const l of describirFiltros(d)) h.texto(l, { size: 9, color: SUAVE });
  h.texto(`Generado el ${d.generado.slice(0, 10)} por ${d.usuario}`, { size: 9, color: SUAVE });
  h.y -= 6;
  h.tabla(["Concepto", "Importe"], [
    ["Aprobado por administración", fmtRD(c.total.aprobado)], ["Notas de crédito aprobadas", `-${fmtRD(c.total.creditos)}`], ["Aprobado neto", fmtRD(c.total.neto)],
    ["Pendiente de revisión (leído por OCR, no aprobado)", fmtRD(c.total.pendiente)], ["Observado (leído por OCR, no aprobado)", fmtRD(c.total.observado)],
    ["Facturas incluidas", String(c.total.facturas)], ["No sumadas (posibles duplicados y rechazadas)", String(c.excluidas.length)],
  ], [380, 135], ["i", "d"]);
  const resumen = (titulo: string, etiqueta: string, filas: typeof c.porCocina) => {
    h.espacio(60); h.texto(titulo, { size: 13, bold: true, color: PETROLEO });
    h.tabla([etiqueta, "Aprobado neto", "Pendiente", "Observado", "Fact."], filas.map((r) => [r.clave, fmtRD(r.neto), fmtRD(r.pendiente), fmtRD(r.observado), String(r.facturas)]), [175, 95, 95, 95, 55], ["i", "d", "d", "d", "d"]);
  };
  resumen("Gastos por cocina", "Cocina", c.porCocina);
  resumen("Gastos por categoría", "Categoría", c.porCategoria);
  resumen("Principales suplidores", "Suplidor", c.porSuplidor.slice(0, 25));
  if (c.productos.length) {
    h.espacio(60); h.texto("Productos (facturas aprobadas)", { size: 13, bold: true, color: PETROLEO });
    h.tabla(["Producto", "Cantidad", "Importe", "Fact."], c.productos.slice(0, 30).map((p) => [p.producto, `${p.cantidad} ${p.unidad}`, fmtRD(p.monto), String(p.facturas)]), [235, 100, 125, 55], ["i", "d", "d", "d"]);
  }
  h.texto("Lo pendiente y lo observado es lo leído por OCR y no es gasto aprobado. Los posibles duplicados y las facturas rechazadas no se suman.", { size: 8, color: SUAVE });
  h.paginas.forEach((p, i) => {
    const t = `Página ${i + 1} de ${h.paginas.length}`;
    p.drawText(t, { x: A4[0] - 40 - h.f.widthOfTextAtSize(t, 8), y: 24, size: 8, font: h.f, color: SUAVE });
  });
  return Buffer.from(await doc.save());
}

export type { Datos as DatosReporte };
