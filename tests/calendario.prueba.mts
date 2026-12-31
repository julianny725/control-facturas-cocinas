import assert from "node:assert/strict";
import { construirCuentas, type FacturaBase, type Pago } from "../src/lib/cuentas-calculo";
import { moverMes, resumenCalendario, semanasDelMes, venceEntre } from "../src/lib/calendario-calculo";

const hoy = "2026-12-31"; // jueves
const f = (id: string, total = 100): FacturaBase => ({ id, codigo: id, cocinaId: "c", proveedor: "Uno", rnc: null, ncf: null, emision: "2026-12-01", fechaLeida: null, total, creditos: 0 });
const pago = (facturaId: string, monto: number): Pago => ({ id: facturaId, facturaId, fecha: hoy, monto, metodo: "efectivo", referencia: null, registradoPor: null, anulado: false, motivoAnulacion: null });
const vence = new Map([["atrasada", "2026-12-20"], ["ayer", "2026-12-30"], ["hoy", hoy], ["enero", "2027-01-02"], ["parcial", "2027-01-31"], ["pagada", hoy]]);
const c = construirCuentas([f("atrasada", 10.1), f("ayer", 20.2), f("hoy"), f("enero"), f("parcial"), f("pagada"), f("sinfecha", 7)], [pago("parcial", 40), pago("pagada", 100)], new Map(), vence, hoy);

assert.deepEqual([moverMes("2026-12", 1), moverMes("2027-01", -1), moverMes("2026-06", 0)], ["2027-01", "2026-12", "2026-06"]);

const enero = semanasDelMes(c, "2027-01", hoy);
assert.deepEqual([enero.length, enero[0].desde, enero.at(-1)!.hasta], [5, "2026-12-28", "2027-01-31"]);
assert.ok(enero.every((s) => s.dias.length === 7));
assert.deepEqual([enero[0].actual, enero[1].actual], [true, false]);
assert.equal(enero[0].monto, 220.2, "la semana se suma completa aunque empiece en diciembre; lo pagado no cuenta");
assert.equal(enero[4].dias[6].monto, 60, "de un pago parcial solo cuenta lo que falta");
assert.equal(semanasDelMes(c, "2026-12", hoy).at(-1)!.monto, 220.2, "la misma semana da igual vista desde diciembre");
assert.equal(semanasDelMes(c, "2027-02", hoy).length, 4, "febrero de 2027 empieza en lunes y ocupa 4 semanas");

const r = resumenCalendario(c, "2027-01", hoy);
assert.deepEqual([r.semana.monto, r.atrasado.monto, r.vencido.monto, r.mes.monto, r.sinFecha.monto], [230.3, 10.1, 30.3, 160, 7]);
assert.equal(venceEntre(c, hoy, hoy).cuentas.length, 1, "lo que vence hoy no está vencido");
console.log("PRUEBAS DEL CALENDARIO DE PAGOS SUPERADAS");
