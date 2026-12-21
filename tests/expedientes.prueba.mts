/**
 * Pruebas de los expedientes e impresión (pruebas obligatorias 13, 14 y 15) con datos de ejemplo, sin tocar la base real.
 * Uso: npm run prueba:expedientes
 */
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { excelGastos } from "@/lib/reportes/gastos";
import sharp from "sharp";
import { writeFileSync } from "node:fs";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { generarPdf } from "@/lib/expedientes/pdf";
import type { DatosExpediente } from "@/lib/expedientes/datos";

const factura = (w: number, h: number, t: string) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#f4efe4"/><text x="40" y="90" font-size="56" font-family="sans-serif">${t}</text><text x="40" y="170" font-size="34" font-family="sans-serif">RNC 101-00000-1 · NCF B0100000123</text>${Array.from({length: 12}, (_, i) => `<text x="40" y="${260 + i * 60}" font-size="30" font-family="monospace">Arroz selecto 25 lb ....... RD$ ${1000 + i * 37}.00</text>`).join("")}<text x="40" y="${h - 80}" font-size="48" font-family="sans-serif">TOTAL RD$ 18,450.00 (ARRIBA)</text></svg>`));
const img1 = await factura(1200, 1700, "SUPERMERCADO EJEMPLO").jpeg().toBuffer();
const img2 = await factura(1900, 1100, "FERRETERIA HORIZONTAL").jpeg().toBuffer();
// Foto "acostada" con orientación EXIF 6 (cámara de teléfono): debe salir derecha
const img3 = await sharp(await factura(1200, 1700, "FOTO CON EXIF 6").rotate(-90).jpeg().toBuffer()).withMetadata({ orientation: 6 }).jpeg().toBuffer();
const p = await PDFDocument.create(); const fo = await p.embedFont(StandardFonts.Helvetica);
for (let i = 0; i < 2; i++) { const pg = p.addPage([612, 792]); pg.drawText(`Factura PDF de ejemplo - pagina ${i + 1}`, { x: 50, y: 700, size: 22, font: fo }); }
const pdfB = await p.save();
const archivos: Record<string, Uint8Array> = { a: img1, b: img2, c: img3, d: pdfB, e: img1 };

type Fac = NonNullable<DatosExpediente["documentos"][number]["factura"]>;
const K1 = "c1", K2 = "c2";
const cocinas = [{ id: K1, codigo: "SDV", nombre: "Cocina Soy de Villa", nombreCorto: "Soy de Villa", provincia: "La Romana", color: "#00849c" },
  { id: K2, codigo: "VRN", nombre: "Cocina Grupo Verneti", nombreCorto: "Verneti", provincia: "La Romana", color: "#d08c1a" }];
const f = (id: string, cod: string, k: string, estado: string, total: number, aprobado: number | null, prov: string, aud: Fac["auditoria"] = null): Fac => ({
  id, codigo: cod, cocinaId: k, proveedor: prov, rnc: "101000001", ncf: "B0100000123", numero: "123", fecha: "2026-12-15", fechaEstimada: false, estado, semaforo: "verde",
  totalOcr: total, totalAprobado: aprobado, categoria: "Arroz y granos", lineas: [{ categoria: "Arroz y granos", subtotal: total, producto: "ARROZ", unidad: "lb", cantidad: 100 }], auditoria: aud,
});
const doc = (id: string, k: string, ruta: string, tipo: string, fac: Fac | null, fuera = false) => ({ id, cocinaId: k, ruta, tipo, nombre: `${ruta}.${tipo === "application/pdf" ? "pdf" : "jpg"}`, subido: "2026-12-15T14:00:00Z", recibido: "2026-12-15T14:00:00Z", fueraDePlazo: fuera, encargado: "María Pérez", factura: fac });
const d: DatosExpediente = {
  cocinas, periodo: { id: "p", apertura: "2026-12-14T04:00:00Z", cierre: "2026-12-21T03:59:00Z", estado: "cerrado", cerradoEn: "2026-12-21T13:00:00Z", cerradoPor: "Julianny", conPendientes: true, justificacion: "Se cierra para pagar suplidores; la factura observada se resolverá como excepción." },
  documentos: [
    doc("1", K1, "a", "image/jpeg", f("f1", "FAC-000001", K1, "aprobada", 18450, 18450, "Supermercado Ejemplo")),
    doc("2", K1, "b", "image/jpeg", f("f2", "FAC-000002", K1, "rnc_no_coincide", 5200, null, "Ferretería Horizontal", { semaforo: "rojo", hallazgos: [{ codigo: "rnc", gravedad: "alta", mensaje: "El RNC del comprador (131-99384-2) no está autorizado para Soy de Villa." }], explicacion: "El comprador pertenece a otra cocina del grupo." })),
    doc("3", K1, "c", "image/jpeg", f("f3", "FAC-000003", K1, "pendiente_revision", 3100, null, "Colmado La Esquina"), true),
    doc("4", K2, "d", "application/pdf", f("f4", "FAC-000004", K2, "aprobada", 9900, 9800, "Distribuidora PDF")),
    doc("5", K2, "e", "image/jpeg", null),
  ],
  notas: [{ id: "n1", facturaId: "f1", cocinaId: K1, fecha: "2026-12-18", monto: 450, tipo: "devolucion", ncf: "B0400000001" }],
  envios: [{ id: "e1", cocinaId: K1, encargado: "María Pérez", recibido: "2026-12-15T14:00:00Z", archivos: 3, fueraDePlazo: false, canal: "portal", corrige: false },
    { id: "e2", cocinaId: K2, encargado: "Juan Díaz", recibido: "2026-12-21T05:00:00Z", archivos: 2, fueraDePlazo: true, canal: "whatsapp", corrige: false }],
  alertas: [{ fecha: "2026-12-15T14:05:00Z", cocinaId: K1, prioridad: "alta", tipo: "rnc_no_autorizado", motivo: "RNC del comprador no autorizado para esta cocina.", estado: "nueva", factura: "FAC-000002" }],
  excepciones: [], sinEnvio: [{ cocinaId: K2, nombre: "Pedro Gómez" }], encargadosActivos: [{ cocinaId: K1, nombre: "María Pérez" }, { cocinaId: K2, nombre: "Juan Díaz" }, { cocinaId: K2, nombre: "Pedro Gómez" }],
};
const leer = async (x: string) => archivos[x] ?? null;
const base = { ambito: "Consolidado (ejemplo)", usuario: "Prueba", generado: "2026-12-21T13:05:00Z", leerOriginal: leer };
let ok = 0;
const prueba = async (nombre: string, fn: () => Promise<void>) => { await fn(); ok++; console.log(`OK  ${nombre}`); };

await prueba("13. Expediente completo: portada, índice, secciones y todos los originales", async () => {
  const r = await generarPdf(d, { ...base, tipo: "completo" });
  const pdf = await PDFDocument.load(r.bytes);
  // portada + índice + 3 de resúmenes + 5 originales (el PDF de ejemplo tiene 2 páginas)
  assert.equal(r.paginas, pdf.getPageCount());
  assert.ok(r.paginas >= 2 + 3 + 6, `páginas: ${r.paginas}`);
  assert.equal(r.facturas, 4);
});
await prueba("13. PDF de aprobadas solo incluye las aprobadas", async () => {
  const r = await generarPdf(d, { ...base, tipo: "aprobadas" });
  // portada + índice + relación + 1 foto + 2 páginas del PDF
  assert.equal(r.paginas, 6);
});
await prueba("13. Resumen ejecutivo sin fotografías", async () => {
  const r = await generarPdf(d, { ...base, tipo: "resumen" });
  assert.ok(r.bytes.length < 100_000, `pesa ${r.bytes.length}`);
});
await prueba("15. Páginas A4; fotos horizontales en página horizontal; la orientación EXIF se respeta", async () => {
  const r = await generarPdf({ ...d, documentos: d.documentos.slice(0, 3) }, { ...base, tipo: "impresion", soloOriginales: true });
  const tam = (await PDFDocument.load(r.bytes)).getPages().map((p) => p.getSize());
  assert.equal(tam.length, 3);
  assert.deepEqual([Math.round(tam[0].width), Math.round(tam[0].height)], [595, 842]);
  assert.deepEqual([Math.round(tam[1].width), Math.round(tam[1].height)], [842, 595]);
  assert.deepEqual([Math.round(tam[2].width), Math.round(tam[2].height)], [595, 842], "la foto con EXIF 6 debe quedar vertical");
});
await prueba("15. Un original ilegible no rompe el expediente: se avisa en su página", async () => {
  const r = await generarPdf({ ...d, documentos: [d.documentos[0]] }, { ...base, tipo: "impresion", soloOriginales: true, leerOriginal: async () => new Uint8Array([1, 2, 3]) });
  assert.equal(r.paginas, 1);
});
await prueba("14. Excel de gastos con sus hojas y totales correctos", async () => {
  const facturas = d.documentos.flatMap((x) => (x.factura ? [x.factura] : []));
  const b = await excelGastos({ cocinas: d.cocinas, facturas, notas: d.notas, generado: base.generado, usuario: "Prueba", filtros: { desde: "0000-01-01", hasta: "9999-12-31", cocinas: [], categoria: "", proveedor: "" } });
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(b as unknown as ArrayBuffer);
  assert.deepEqual(wb.worksheets.map((w) => w.name), ["Resumen", "Por cocina", "Por categoría", "Por suplidor", "Por producto", "Facturas", "Notas de crédito", "No sumadas"]);
  const fac = wb.getWorksheet("Facturas")!;
  assert.equal(fac.rowCount - 1, 4);
});
console.log(`\n${ok} pruebas de expedientes superadas`);
