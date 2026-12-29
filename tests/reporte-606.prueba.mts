/**
 * Pruebas del formato 606 con datos de ejemplo, sin tocar la base real.
 * Uso: npm run prueba:606
 */
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { campos606, construir606, mesAnterior, nombreTxt606, txt606, type Fuente606 } from "@/lib/reporte-606";
import { excel606 } from "@/lib/reportes/excel-606";

let n = 0;
const f = (x: Partial<Fuente606> = {}): Fuente606 => ({
  origen: "factura", id: `f${++n}`, facturaId: `f${n}`, codigo: `FAC-${n}`, cocina: "Soy de Villa", proveedor: "Suplidor", estado: "aprobada", rnc: "101000001",
  ncf: `B01${String(n).padStart(8, "0")}`, ncfModificado: null, fecha: "2026-11-10", moneda: "DOP", total: 1180, totalAprobado: 1180, subtotal: 1000, descuentos: null, itbis: 180, otros: null,
  categoria: "Carnes", lineas: [], datos: { forma_pago: 4 }, pagos: null, ...x,
});
const una = (x: Partial<Fuente606>) => { const r = construir606([f(x)], "2026-11"); assert.equal(r.filas.length, 1); return r.filas[0]; };
const fuera = (x: Partial<Fuente606>) => { const r = construir606([f(x)], "2026-11"); assert.equal(r.filas.length, 0); return r.excluidas[0].motivo; };
const con = (l: string[], t: RegExp) => assert.ok(l.some((e) => t.test(e)), `${t} en ${JSON.stringify(l)}`);

// Fila completa: 23 campos en el orden oficial
let x = una({ ncf: "E310000000123" });
assert.deepEqual(campos606(x), ["101000001", "1", "09", "E310000000123", "", "20261110", "", "0.00", "1000.00", "1000.00", "180.00", "", "", "", "180.00", "", "", "", "", "", "", "", "04"]);
assert.deepEqual([x.errores, x.avisos], [[], []]);
assert.equal(una({ rnc: "00112345678" }).tipoId, 2);

// Nada se inventa
con(una({ datos: null }).errores, /forma de pago/);
con(una({ categoria: null }).errores, /tipo de gasto/);
con(una({ rnc: null }).errores, /RNC/);
con(una({ itbis: null }).errores, /ITBIS/);
assert.equal(una({ itbis: null, subtotal: 1180 }).itbis, 0); // subtotal = total: no hay ITBIS
con(una({ total: null, totalAprobado: null }).errores, /monto/);
con(una({ moneda: "USD" }).errores, /USD/);
con(una({ datos: { forma_pago: 1, itbis_retenido: 54 } }).errores, /fecha de pago/);
con(una({ datos: { forma_pago: 1, fecha_pago: "2026-11-12", isr_monto: 100 } }).errores, /tipo y monto/);
con(una({ datos: { forma_pago: 4, itbis_costo: 200 } }).errores, /costo/);

con(una({ datos: { forma_pago: 1 } }).avisos, /fecha de pago/);

// Montos
x = una({ total: 1280, totalAprobado: 1280, otros: 100 });
assert.deepEqual([x.base, x.propina, x.otros], [1000, 100, null]); con(x.avisos, /propina legal/);
x = una({ total: 1210, totalAprobado: 1210, otros: 30 });
assert.deepEqual([x.base, x.propina, x.otros], [1000, null, 30]);
assert.deepEqual(una({ total: 1210, totalAprobado: 1210, otros: 30, datos: { forma_pago: 4, isc: 30, otros_impuestos: 0, propina: 0 } }).avisos, []);
x = una({ subtotal: 1200, descuentos: 200 }); assert.deepEqual([x.base, x.avisos], [1000, []]);
con(una({ subtotal: 700 }).avisos, /subtotal/);
con(una({ itbis: 400, subtotal: 780 }).avisos, /18 %/);
x = una({ totalAprobado: 900 }); assert.equal(x.base, 1000); con(x.avisos, /Se aprobó/);
x = una({ categoria: "Carnes", lineas: [{ categoria: "Carnes", subtotal: 750 }, { categoria: "Mantenimiento", subtotal: 250 }] });
assert.deepEqual([x.servicios, x.bienes], [250, 750]);
x = una({ datos: { forma_pago: 4, itbis_costo: 80 } }); assert.equal(x.itbisAdelantar, 100);

// Pagos: solo cuentan los del mes; parcial o método «otro» no se adivina
const pago = (pagos: Fuente606["pagos"]) => { const y = una({ datos: null, pagos }); return [y.formaPago, y.fechaPago]; };
assert.deepEqual(pago([{ fecha: "2026-11-12", monto: 1180, metodo: "cheque" }]), [2, "2026-11-12"]);
assert.deepEqual(pago([{ fecha: "2026-11-12", monto: 180, metodo: "efectivo" }, { fecha: "2026-11-20", monto: 1000, metodo: "tarjeta" }]), [7, "2026-11-20"]);
assert.deepEqual(pago([{ fecha: "2026-12-02", monto: 1180, metodo: "efectivo" }]), [4, null]);
assert.deepEqual(pago([{ fecha: "2026-11-12", monto: 500, metodo: "efectivo" }]), [null, null]);
assert.deepEqual(pago([{ fecha: "2026-11-12", monto: 1180, metodo: "otro" }]), [null, "2026-11-12"]);
assert.deepEqual(pago([]), [null, null]);

// Lo que no va
assert.match(fuera({ ncf: "B0200000001" }), /consumo/); assert.match(fuera({ ncf: "E320000000001" }), /consumo/);
assert.match(fuera({ ncf: null }), /Sin NCF/); assert.match(fuera({ estado: "pendiente_revision" }), /no está aprobada/);
assert.match(fuera({ estado: "rechazada" }), /Rechazada/); assert.match(fuera({ ncf: "B0400000009" }), /nota de crédito/); assert.match(fuera({ fecha: null }), /Sin fecha/);

// Notas de crédito: modifican la factura y restan en los totales
const nota = f({ origen: "nota", ncf: "B0400000001", ncfModificado: "B0100000077", total: 118, totalAprobado: 118, subtotal: null, itbis: 18, datos: null });
const r = construir606([f(), nota], "2026-11");
const y = r.filas.find((z) => z.fuente.origen === "nota")!;
assert.deepEqual([y.ncfModificado, y.base, y.formaPago, y.errores], ["B0100000077", 100, 6, []]);
assert.deepEqual([r.totales.base, r.totales.itbis], [900, 162]);
con(una({ ncf: "B0300000001" }).errores, /modifica/);

// Duplicados
const dup = construir606([f({ ncf: "B0100009999" }), f({ ncf: "B0100009999" })], "2026-11"); assert.equal(dup.conErrores, 2);

// TXT
const t = txt606("131302963", "2026-11", r);
const lineas = t.split("\r\n");
assert.equal(lineas[0], "606|131302963|202611|2"); assert.equal(lineas.length, 4); assert.equal(lineas[3], "");
for (const l of lineas.slice(1, 3)) assert.equal(l.split("|").length, 23);
assert.throws(() => txt606("131302963", "2026-11", dup), /Faltan datos/);
assert.throws(() => txt606("131302963", "2026-11", construir606([], "2026-11")), /No hay/);
assert.equal(nombreTxt606("131302963", "2026-11"), "DGII_F_606_131302963_202611.TXT");
assert.equal(mesAnterior("2027-01-05"), "2026-12");

// Excel
const wb = new ExcelJS.Workbook();
await wb.xlsx.load((await excel606({ empresa: "Soy de Villa", rnc: "131302963", mes: "2026-11", reporte: construir606([f(), f({ ncf: null })], "2026-11"), sinEmpresa: [] })) as unknown as ArrayBuffer);
assert.deepEqual(wb.worksheets.map((w) => w.name), ["606", "No incluidas"]);
assert.equal(wb.worksheets[0].getCell("J5").value, 1000);
console.log("PRUEBAS DEL 606 SUPERADAS");
