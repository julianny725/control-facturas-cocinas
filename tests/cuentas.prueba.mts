import assert from "node:assert/strict";
import { construirCuentas, fechaSugerida, porSuplidor, totales, type FacturaBase, type Pago } from "../src/lib/cuentas-calculo";

const hoy = "2026-12-29";
const f = (id: string, x: Partial<FacturaBase> = {}): FacturaBase => ({ id, codigo: id, cocinaId: "c", proveedor: "Uno", rnc: "131302963", ncf: null, emision: "2026-12-01", fechaLeida: null, total: 100, creditos: 0, ...x });
const p = (facturaId: string, monto: number, anulado = false): Pago => ({ id: `${facturaId}${monto}${anulado}`, facturaId, fecha: hoy, monto, metodo: "efectivo", referencia: null, registradoPor: null, anulado, motivoAnulacion: null });
const plazos = new Map([["131302963", 30]]);
const c = construirCuentas([
  f("plazo"), f("manual", { creditos: 10.1 }), f("hoy", { emision: "2026-11-29" }), f("sinrnc", { rnc: null, proveedor: "Dos" }),
  f("pagada"), f("anulado"), f("favor", { creditos: 30 }), f("lejos", { emision: "2026-12-28" }),
], [p("pagada", 33.3), p("pagada", 66.7), p("anulado", 100, true), p("favor", 100)], plazos, new Map([["manual", "2026-12-20"]]), hoy);
const de = (id: string) => c.find((x) => x.id === id)!;

assert.deepEqual([de("plazo").vence, de("plazo").situacion, de("plazo").dias], ["2026-12-31", "por_vencer", 2]);
assert.deepEqual([de("manual").situacion, de("manual").saldo, de("manual").origenVence], ["vencida", 89.9, "manual"]);
assert.equal(de("hoy").dias, 0); assert.equal(de("hoy").situacion, "por_vencer");
assert.equal(de("sinrnc").situacion, "sin_fecha");
assert.equal(de("pagada").situacion, "pagada");
assert.equal(de("anulado").saldo, 100);
assert.deepEqual([de("favor").situacion, de("favor").saldo], ["a_favor", -30]);
assert.equal(de("lejos").vence, "2027-01-27"); assert.equal(de("lejos").situacion, "al_dia");
assert.equal(c[0].id, "manual", "lo más vencido va primero");

const t = totales(c);
assert.deepEqual([t.deuda, t.facturas, t.vencido, t.pronto, t.sinFecha], [589.9, 6, 89.9, 300, 100]);
const s = porSuplidor(c, plazos);
assert.deepEqual([s[0].saldo, s[0].facturas, s[0].proxima, s[1].nombre, s[1].plazo], [489.9, 5, "2026-12-20", "Dos", null]);

assert.equal(fechaSugerida("2026-12-01", "2026-12-31"), null, "31 de diciembre es la vigencia del NCF");
assert.equal(fechaSugerida("2026-12-01", "2027-01-15"), "2027-01-15");
assert.equal(fechaSugerida("2026-12-01", "2028-06-30"), null);
console.log("PRUEBAS DE CUENTAS POR PAGAR SUPERADAS");
