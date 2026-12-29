/** Comparación de precios entre cocinas y suplidores. Correr con: npm run prueba:precios */
import assert from "node:assert/strict";
import { compararPrecios, precioNeto, unidadDe, type Compra } from "../src/lib/precios-comparacion";

let n = 0;
const ok = (nombre: string, f: () => void) => { f(); n++; console.log(`OK  ${nombre}`); };
const compra = (e: Partial<Compra>): Compra => ({ descripcion: "Arroz selecto", unidad: "lb", cantidad: 10, precio: 30, descuento: null, fecha: "2026-12-01", cocinaId: "A", suplidorClave: "s1", suplidor: "Uno", facturaId: "f1", ...e });
const arroz = { nombre: "Arroz", unidad: "lb", alias: ["arroz"], activo: true };

ok("La cocina que paga más y lo pagado de más", () => {
  const [r] = compararPrecios([compra({}), compra({ cocinaId: "B", precio: 36, cantidad: 100, suplidorClave: "s2", suplidor: "Dos" })], []);
  assert.deepEqual(r.cocinas.map((c) => c.cocinaId), ["A", "B"]);
  assert.equal(Math.round(r.diferencia!), 20);
  assert.equal(r.dePorMas, 600);
  assert.equal(r.suplidores[0].nombre, "Uno");
});
ok("El promedio pesa la cantidad comprada", () => {
  const [r] = compararPrecios([compra({ precio: 30, cantidad: 90 }), compra({ precio: 40, cantidad: 10 })], []);
  assert.equal(r.cocinas[0].precio, 31);
  assert.equal(r.diferencia, null);
});
ok("Si falta una cantidad, promedio simple y no se inventa lo pagado de más", () => {
  const [r] = compararPrecios([compra({}), compra({ cocinaId: "B", precio: 40, cantidad: null })], []);
  assert.equal(r.cocinas[1].precio, 40);
  assert.equal(r.dePorMas, 0);
});
ok("El último precio es el de la fecha más reciente, en cualquier orden", () => {
  const [r] = compararPrecios([compra({ precio: 33, fecha: "2026-12-10", facturaId: "nueva" }), compra({ precio: 30 })], []);
  assert.deepEqual([r.cocinas[0].ultimo, r.cocinas[0].facturaId], [33, "nueva"]);
});
ok("El catálogo une nombres distintos solo con la misma unidad", () => {
  const l = [compra({ descripcion: "ARROZ SELECTO" }), compra({ descripcion: "Arroz premium", unidad: "Libras", cocinaId: "B" }), compra({ descripcion: "Arroz selecto", unidad: "saco", precio: 2500 })];
  assert.equal(compararPrecios(l, []).length, 3);
  const r = compararPrecios(l, [arroz]);
  assert.deepEqual(r.map((x) => [x.producto, x.unidad, x.enCatalogo, x.cocinas.length]).sort(), [["Arroz selecto", "saco", false, 1], ["Arroz", "lb", true, 2]]);
});
ok("El nombre debe ser palabra completa y gana el alias más largo", () => {
  const r = compararPrecios([compra({ descripcion: "Arrozal decorativo" }), compra({ descripcion: "Vinagre de arroz" })], [arroz, { nombre: "Vinagre", unidad: "lb", alias: ["vinagre de arroz"], activo: true }]);
  assert.deepEqual(r.map((x) => x.producto).sort(), ["Arrozal decorativo", "Vinagre"]);
});
ok("Acentos, mayúsculas y signos no separan el mismo producto", () => {
  assert.equal(compararPrecios([compra({ descripcion: "PLÁTANO  verde." }), compra({ descripcion: "platano verde", cocinaId: "B" })], []).length, 1);
});
ok("Presentaciones con números distintos no se mezclan", () => {
  assert.equal(compararPrecios([compra({ descripcion: "Aceite 5 L" }), compra({ descripcion: "Aceite 1 L" })], []).length, 2);
});
ok("Se descuenta el descuento del renglón", () => {
  assert.equal(precioNeto({ precio: 100, cantidad: 10, descuento: 50 }), 95);
  assert.equal(precioNeto({ precio: 100, cantidad: null, descuento: 50 }), 100);
});
ok("El período deja fuera lo anterior y los precios vacíos no cuentan", () => {
  assert.equal(compararPrecios([compra({ fecha: "2026-10-01" }), compra({ precio: 0 })], [], "2026-11-01").length, 0);
});
ok("Una diferencia enorme queda como dudosa y al final", () => {
  const r = compararPrecios([compra({ descripcion: "Pollo" }), compra({ descripcion: "Pollo", cocinaId: "B", precio: 300 }), compra({}), compra({ cocinaId: "B", precio: 31 })], []);
  assert.deepEqual(r.map((x) => x.dudosa), [false, true]);
});
ok("Unidades y renglones sin unidad ni suplidor", () => {
  assert.deepEqual([unidadDe("Lbs."), unidadDe("GALÓN"), unidadDe(""), unidadDe("bandeja")], ["lb", "galón", null, "bandeja"]);
  const [r] = compararPrecios([compra({ unidad: null, suplidorClave: null, suplidor: null })], []);
  assert.deepEqual([r.unidad, r.suplidores.length], [null, 0]);
});
console.log(`${n} PRUEBAS DE COMPARACIÓN DE PRECIOS SUPERADAS`);
