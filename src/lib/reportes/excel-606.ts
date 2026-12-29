import "server-only";
import ExcelJS from "exceljs";
import { COLUMNAS_606, type Reporte606 } from "@/lib/reporte-606";

/** Hoja de trabajo para el contable: las 23 columnas oficiales y, después, datos para ubicar cada factura. */
export async function excel606(d: { empresa: string; rnc: string; mes: string; reporte: Reporte606; sinEmpresa: { codigo: string; proveedor: string; comprador: string | null; cocina: string }[] }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Control de facturas · seis cocinas";
  const MONEDA = "#,##0.00";
  const encabezar = (ws: ExcelJS.Worksheet, fila: number) => {
    const f = ws.getRow(fila);
    f.font = { bold: true, color: { argb: "FFFFFFFF" } };
    f.alignment = { wrapText: true, vertical: "middle" };
    f.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0E5A6B" } };
    ws.views = [{ state: "frozen", ySplit: fila }];
  };
  const ws = wb.addWorksheet("606");
  ws.addRow([`Formato 606 · ${d.empresa}`]).font = { bold: true, size: 14 };
  ws.addRow([`RNC ${d.rnc} · Período ${d.mes.replace("-", "")} · ${d.reporte.filas.length} comprobantes`]);
  ws.addRow([d.reporte.conErrores ? `BORRADOR: faltan datos en ${d.reporte.conErrores} comprobante(s). Vea la última columna.` : "Datos completos. Su contable debe revisarlos antes de enviarlos a la DGII."]);
  ws.addRow([...COLUMNAS_606.map((c, i) => `${i + 1}. ${c}`), "Código", "Suplidor", "Cocina", "Falta completar", "Para revisar"]);
  encabezar(ws, 4);
  const cod = (n: number | null) => (n === null ? null : String(n).padStart(2, "0"));
  const fecha = (f: string | null) => f?.replaceAll("-", "") ?? null;
  for (const f of d.reporte.filas) {
    ws.addRow([f.rnc, f.tipoId, cod(f.tipoGasto), f.ncf, f.ncfModificado, fecha(f.fecha), fecha(f.fechaPago), f.servicios, f.bienes, f.base, f.itbis, f.itbisRetenido, f.proporcionalidad,
      f.itbisCosto, f.itbisAdelantar, null, cod(f.isrTipo), f.isrMonto, null, f.isc, f.otros, f.propina, cod(f.formaPago), f.fuente.codigo, f.fuente.proveedor, f.fuente.cocina, f.errores.join("; "), f.avisos.join("; ")]);
  }
  ws.columns.forEach((c, i) => { c.width = i === 3 || i === 4 || i === 24 ? 20 : i > 25 ? 50 : 15; if ((i >= 7 && i <= 14) || i === 17 || (i >= 19 && i <= 21)) c.numFmt = MONEDA; });
  if (d.reporte.excluidas.length || d.sinEmpresa.length) {
    const we = wb.addWorksheet("No incluidas");
    we.columns = [{ header: "Código", width: 22 }, { header: "Fecha", width: 12 }, { header: "Suplidor", width: 32 }, { header: "NCF", width: 18 }, { header: "Total", width: 14, style: { numFmt: MONEDA } }, { header: "Cocina", width: 26 }, { header: "Motivo", width: 70 }];
    for (const x of d.reporte.excluidas) we.addRow([x.codigo, x.fecha, x.proveedor, x.ncf, x.total, x.cocina, x.motivo]);
    for (const x of d.sinEmpresa) we.addRow([x.codigo, null, x.proveedor, null, null, x.cocina, x.comprador ? `El RNC del comprador (${x.comprador}) no es de ninguna de sus empresas` : "No se leyó el RNC del comprador"]);
    encabezar(we, 1);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
