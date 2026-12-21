import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";

/** Piezas comunes de los PDF (reporte de gastos y expedientes): A4, colores de la marca y tablas. */
export const A4: [number, number] = [595.28, 841.89];
export const NOCHE = rgb(0.06, 0.16, 0.24), PETROLEO = rgb(0.05, 0.35, 0.42), SUAVE = rgb(0.36, 0.42, 0.49), LINEA = rgb(0.89, 0.92, 0.94), DORADO = rgb(0.79, 0.65, 0.36);
export const VERDE = rgb(0.13, 0.55, 0.33), CORAL = rgb(0.85, 0.38, 0.31), ROJO = rgb(0.75, 0.18, 0.2), FONDO = rgb(0.96, 0.97, 0.98);
/** Helvetica estándar solo admite WinAnsi: se reemplazan los caracteres que no tiene. */
export const seguro = (t: string) => t.replace(/[−–—]/g, "-").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, "...").replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");

/** Parte un texto en líneas que caben en `ancho`. */
export function partir(t: string, fuente: PDFFont, size: number, ancho: number) {
  const out: string[] = [];
  for (const parrafo of seguro(t).split(/\n/)) {
    let linea = "";
    for (const palabra of parrafo.split(/\s+/).filter(Boolean)) {
      const prueba = linea ? `${linea} ${palabra}` : palabra;
      if (fuente.widthOfTextAtSize(prueba, size) <= ancho) { linea = prueba; continue; }
      if (linea) out.push(linea);
      let p = palabra;
      while (fuente.widthOfTextAtSize(p, size) > ancho && p.length > 1) {
        let n = p.length - 1;
        while (n > 1 && fuente.widthOfTextAtSize(p.slice(0, n), size) > ancho) n--;
        out.push(p.slice(0, n)); p = p.slice(n);
      }
      linea = p;
    }
    out.push(linea);
  }
  return out;
}

export class Hoja {
  doc: PDFDocument; f!: PDFFont; b!: PDFFont; page!: PDFPage; y = 0; paginas: PDFPage[] = [];
  constructor(doc: PDFDocument, public titulo: string) { this.doc = doc; }
  async iniciar(nuevaPagina = true) {
    this.f = await this.doc.embedFont(StandardFonts.Helvetica); this.b = await this.doc.embedFont(StandardFonts.HelveticaBold);
    if (nuevaPagina) this.nueva();
  }
  nueva() {
    this.page = this.doc.addPage(A4); this.paginas.push(this.page);
    this.page.drawRectangle({ x: 0, y: A4[1] - 46, width: A4[0], height: 46, color: NOCHE });
    this.page.drawText("CONTROL DE FACTURAS · SEIS COCINAS", { x: 40, y: A4[1] - 28, size: 9, font: this.b, color: DORADO });
    let t = seguro(this.titulo);
    while (this.f.widthOfTextAtSize(t, 9) > 300 && t.length > 4) t = t.slice(0, -2) + ".";
    this.page.drawText(t, { x: A4[0] - 40 - this.f.widthOfTextAtSize(t, 9), y: A4[1] - 28, size: 9, font: this.f, color: rgb(1, 1, 1) });
    this.y = A4[1] - 76;
    return this.page;
  }
  espacio(h: number) { if (this.y - h < 50) this.nueva(); }
  texto(t: string, o: { size?: number; bold?: boolean; color?: RGB; x?: number } = {}) {
    const size = o.size ?? 10;
    this.espacio(size + 6);
    this.page.drawText(seguro(t), { x: o.x ?? 40, y: this.y, size, font: o.bold ? this.b : this.f, color: o.color ?? NOCHE });
    this.y -= size + 6;
  }
  parrafo(t: string, o: { size?: number; color?: RGB; x?: number; ancho?: number; bold?: boolean } = {}) {
    const size = o.size ?? 9.5, x = o.x ?? 40;
    for (const l of partir(t, o.bold ? this.b : this.f, size, o.ancho ?? A4[0] - x - 40)) {
      this.espacio(size + 4);
      this.page.drawText(l, { x, y: this.y, size, font: o.bold ? this.b : this.f, color: o.color ?? NOCHE });
      this.y -= size + 4;
    }
  }
  seccion(t: string) {
    this.espacio(70);
    this.y -= 4;
    this.page.drawRectangle({ x: 40, y: this.y - 3, width: 4, height: 17, color: DORADO });
    this.page.drawText(seguro(t), { x: 52, y: this.y, size: 14, font: this.b, color: PETROLEO });
    this.y -= 26;
  }
  tabla(cabecera: string[], filas: string[][], anchos: number[], alinear: ("i" | "d")[], colores?: (RGB | undefined)[][]) {
    const fila = (celdas: string[], negrita: boolean, fondo?: RGB, color?: (RGB | undefined)[]) => {
      this.espacio(18);
      if (fondo) this.page.drawRectangle({ x: 40, y: this.y - 5, width: A4[0] - 80, height: 17, color: fondo });
      let x = 44;
      celdas.forEach((c, i) => {
        let t = seguro(c);
        const fuente = negrita ? this.b : this.f;
        while (fuente.widthOfTextAtSize(t, 8.5) > anchos[i] - 6 && t.length > 1) t = t.slice(0, -2) + ".";
        const w = fuente.widthOfTextAtSize(t, 8.5);
        this.page.drawText(t, { x: alinear[i] === "d" ? x + anchos[i] - 8 - w : x, y: this.y, size: 8.5, font: fuente, color: negrita && fondo ? rgb(1, 1, 1) : color?.[i] ?? NOCHE });
        x += anchos[i];
      });
      this.y -= 17;
      this.page.drawLine({ start: { x: 40, y: this.y + 11 }, end: { x: A4[0] - 40, y: this.y + 11 }, thickness: 0.5, color: LINEA });
    };
    fila(cabecera, true, PETROLEO);
    filas.forEach((f, i) => {
      if (this.y - 18 < 50) { this.nueva(); fila(cabecera, true, PETROLEO); }
      fila(f, false, undefined, colores?.[i]);
    });
    this.y -= 8;
  }
}

/** Numera todas las páginas del documento: «texto · Página X de N». */
export function numerar(doc: PDFDocument, f: PDFFont, pie: string) {
  const paginas = doc.getPages();
  paginas.forEach((p, i) => {
    const { width } = p.getSize();
    const t = `Página ${i + 1} de ${paginas.length}`;
    let izq = seguro(pie);
    while (f.widthOfTextAtSize(izq, 7.5) > width - 160 && izq.length > 4) izq = izq.slice(0, -2) + ".";
    p.drawText(izq, { x: 40, y: 22, size: 7.5, font: f, color: SUAVE });
    p.drawText(t, { x: width - 40 - f.widthOfTextAtSize(t, 8), y: 22, size: 8, font: f, color: SUAVE });
  });
}
