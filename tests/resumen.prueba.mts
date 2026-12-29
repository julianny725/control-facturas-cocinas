/** Resumen semanal con datos de ejemplo: importes, quién no envió, alertas y hora de envío. Correr con: npm run prueba:resumen */
import assert from "node:assert/strict";
import { calcularResumen, horaDeEnvio, redactarResumen, type EntradaResumen } from "../src/lib/notificaciones/resumen-texto";

const f = (id: string, cocinaId: string, estado: string, totalOcr: number | null, totalAprobado: number | null = null) =>
  ({ id, codigo: id, cocinaId, estado, totalOcr, totalAprobado, proveedor: "", rnc: null, ncf: null, fecha: "", fechaEstimada: false, categoria: null, lineas: [] });
const base: EntradaResumen = {
  periodo: { id: "p1", apertura: "2026-12-21T04:00:00Z", cierre: "2026-12-28T03:59:00Z" }, enCurso: false,
  cocinas: [{ id: "a", nombre: "Villa" }, { id: "b", nombre: "Verneti" }, { id: "c", nombre: "Hiltan" }, { id: "d", nombre: "Nonspill" }],
  facturas: [f("1", "a", "aprobada", 1100, 1000), f("2", "a", "pendiente_revision", 500), f("3", "a", "posible_duplicado", 9999), f("4", "b", "rnc_no_coincide", 200), f("5", "b", "rechazada", 7777)],
  notas: [{ id: "n", facturaId: "1", cocinaId: "a", fecha: "2026-12-22", monto: 100, tipo: "devolucion", ncf: null }],
  encargados: [{ cocinaId: "a", nombre: "Ana" }, { cocinaId: "b", nombre: "Luis" }, { cocinaId: "c", nombre: "Rosa <b>" }],
  envios: [{ cocinaId: "a", fueraDePlazo: false }, { cocinaId: "b", fueraDePlazo: true }],
  sinLeer: 1,
  alertas: [
    { cocinaId: "a", prioridad: "baja", tipo: "Precio", motivo: "x", estado: "nueva" }, { cocinaId: "a", prioridad: "alta", tipo: "Posible duplicado", motivo: "FAC-3", estado: "nueva" },
    { cocinaId: "b", prioridad: "alta", tipo: "RNC no coincide", motivo: "y", estado: "resuelta" },
  ],
};
const r = calcularResumen(base);
assert.equal(r.aprobado, 900, "aprobado menos la nota de crédito");
assert.equal(r.porRevisar, 700, "pendiente más observado");
assert.equal(r.total, 1600, "duplicados y rechazadas no se suman");
assert.equal(r.excluidas, 2);
assert.deepEqual(r.noEnviaron.map((c) => c.nombre), ["Hiltan"]);
assert.deepEqual(r.tarde.map((c) => c.nombre), ["Verneti"]);
assert.deepEqual(r.sinEncargado.map((c) => c.nombre), ["Nonspill"], "una cocina sin encargado no se acusa de no enviar");
assert.equal(r.alertas.abiertas, 2);
assert.equal(r.alertas.lista[0].motivo, "FAC-3", "las altas van primero");

const m = redactarResumen(r, "https://ejemplo.test");
assert.match(m.asunto, /del 21 dic al 27 dic/);
assert.match(m.whatsapp, /\*No enviaron:\* Hiltan/);
assert.match(m.texto, /1 foto recibida todavía no se ha leído/);
assert.ok(m.html.includes("Rosa &lt;b&gt;") && !m.html.includes("Rosa <b>"), "los nombres se escapan en el correo");
assert.equal(m.parametros.length, 5);
for (const p of m.parametros) assert.ok(p && !/[\n\t]| {4,}/.test(p), `Meta rechazaría: ${p}`);

const nadie = redactarResumen(calcularResumen({ ...base, facturas: [], notas: [], envios: [], alertas: [], sinLeer: 0 }), "");
assert.ok(nadie.parametros.every(Boolean), "una semana vacía también se puede enviar");
assert.match(nadie.whatsapp, /No enviaron:\* Villa, Verneti, Hiltan/);

assert.equal(new Date(horaDeEnvio("2026-12-28T03:59:00Z")).toISOString(), "2026-12-28T12:00:00.000Z", "domingo 11:59 p. m. → lunes 8:00 a. m.");
assert.equal(new Date(horaDeEnvio("2026-12-26T16:00:00Z")).toISOString(), "2026-12-27T12:00:00.000Z", "sábado mediodía → domingo 8:00 a. m.");
console.log("PRUEBAS DEL RESUMEN SEMANAL SUPERADAS");
