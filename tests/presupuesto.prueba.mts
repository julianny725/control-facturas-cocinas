/** Reglas del presupuesto semanal. Correr con: npm run prueba:presupuesto */
import assert from "node:assert/strict";
import { cambiarLimites, gastoSemana, leerPresupuesto, nivelDe, sumarDias } from "../src/lib/presupuesto-calculo";

const f = (fecha: string, estado: string, totalOcr: number | null, totalAprobado: number | null = null, cocinaId = "a") => ({ cocinaId, fecha, estado, totalOcr, totalAprobado });
const facturas = [
  f("2026-12-28", "aprobada", 999, 1000), f("2027-01-03", "pendiente_revision", 500), f("2026-12-30", "rnc_no_coincide", 200.55), f("2026-12-30", "datos_incompletos", null),
  f("2026-12-30", "rechazada", 9000), f("2026-12-30", "posible_duplicado", 9000), f("2026-12-27", "aprobada", 9000, 9000), f("2027-01-04", "aprobada", 9000, 9000), f("2026-12-30", "aprobada", 70, 70, "b"),
];
const notas = [{ cocinaId: "a", fecha: "2026-12-29", monto: 100 }, { cocinaId: "a", fecha: "2026-12-20", monto: 5000 }];
assert.deepEqual(gastoSemana(facturas, notas, "a", "2026-12-28"), { total: 1600.55, aprobado: 1000, porAprobar: 700.55, creditos: 100, facturas: 4, sinTotal: 1 });
assert.equal(gastoSemana(facturas, notas, "b", "2026-12-28").total, 70);

assert.equal(nivelDe(5, undefined, 80), "sin_limite");
assert.deepEqual([799.99, 800, 1000, 1000.01].map((t) => nivelDe(t, 1000, 80)), ["bien", "cerca", "cerca", "superado"]);

assert.deepEqual(leerPresupuesto(undefined), { avisoPct: 80, limites: {} });
const p = { avisoPct: 80, limites: { a: { monto: 100, desde: "2026-12-21" }, b: { monto: 50, desde: "2026-12-21" }, c: { monto: 9, desde: "2026-12-21" } } };
assert.deepEqual(cambiarLimites(p, 90, { a: 100, b: 60, c: null }, "2026-12-28"), { avisoPct: 90, limites: { a: { monto: 100, desde: "2026-12-21" }, b: { monto: 60, desde: "2026-12-28" } } });
assert.equal(sumarDias("2026-12-28", 6), "2027-01-03");
console.log("PRUEBAS DE PRESUPUESTO SUPERADAS");
