/** Calificación de suplidores. Correr con: npm run prueba:calificacion */
import assert from "node:assert/strict";
import { calificarSuplidores, nivelDe, type FacturaCalificable } from "../src/lib/calificacion-suplidores";
import type { Compra } from "../src/lib/precios-comparacion";

let n = 0;
const ok = (nombre: string, f: () => void) => { f(); n++; console.log(`OK  ${nombre}`); };
const fac = (id: string, estado = "aprobada", hallazgos: string[] = [], clave = "A"): FacturaCalificable => ({ id, codigo: `FAC-${id}`, clave, estado, hallazgos });
const compra = (e: Partial<Compra>): Compra => ({ descripcion: "Arroz", unidad: "lb", cantidad: 10, precio: 30, descuento: null, fecha: "2026-12-01", cocinaId: "c", suplidorClave: "A", suplidor: "Uno", facturaId: "1", ...e });
const limpias = (k: number, clave = "A") => Array.from({ length: k }, (_, i) => fac(`${clave}${i}`, "aprobada", [], clave));
const una = (fs: FacturaCalificable[], cs: Compra[] = []) => calificarSuplidores(fs, cs, []).get("A");

ok("Todo limpio y sin precios que comparar: 100, y lo dice", () => {
  const c = una(limpias(3))!;
  assert.equal(c.nota, 100); assert.equal(c.precios, null);
});
ok("Con menos de 3 facturas revisadas no hay nota", () => {
  assert.equal(una(limpias(2))!.nota, null);
  assert.equal(una([...limpias(2), fac("p", "pendiente_revision")])!.nota, null);
  assert.equal(una([fac("p", "pendiente_revision", ["ncf_vencido"])]), undefined);
});
ok("Precio 10 % más alto que el más barato pierde 40 puntos en precios", () => {
  const m = calificarSuplidores([...limpias(3), ...limpias(3, "B")], [compra({}), compra({ suplidorClave: "B", suplidor: "Dos", precio: 33 })], []);
  assert.equal(m.get("A")!.nota, 100);
  assert.equal(m.get("B")!.precios!.puntos, 60);
  assert.equal(m.get("B")!.nota, 84); // 60×40 % + 100×60 %
  assert.equal(m.get("B")!.precios!.caros[0].mejorSuplidor, "Uno");
});
ok("El precio pesa según lo comprado de cada producto", () => {
  const c = una(limpias(3), [compra({ precio: 30, cantidad: 100 }), compra({ precio: 30, cantidad: 100, suplidorClave: "B" }),
    compra({ descripcion: "Sal", precio: 12, cantidad: 1 }), compra({ descripcion: "Sal", precio: 10, cantidad: 1, suplidorClave: "B" })])!;
  assert.ok(c.precios!.diferencia < 0.1); assert.equal(c.precios!.productos, 2);
});
ok("Precios demasiado distintos (otra presentación) no se comparan", () => {
  assert.equal(una(limpias(3), [compra({}), compra({ precio: 2500, suplidorClave: "B" })])!.precios, null);
});
ok("Cada factura cuenta una vez, por su error más grave", () => {
  const c = una([...limpias(9), fac("x", "rechazada", ["ncf_vencido", "rnc_comprador_no_autorizado"])])!;
  assert.equal(c.errores.puntos, 80); assert.equal(c.errores.facturas, 1); assert.equal(c.errores.motivos.length, 2);
});
ok("Lo que puede ser mala lectura solo cuenta si la factura se aprobó así", () => {
  assert.equal(una([...limpias(3), fac("x", "rechazada", ["ncf_falta"])])!.errores.facturas, 0);
  assert.equal(una([...limpias(3), fac("x", "aprobada", ["ncf_falta"])])!.errores.facturas, 1);
});
ok("Las fallas del encargado no afectan al suplidor", () => {
  const c = una([...limpias(3), fac("x", "aprobada", ["fuera_del_corte", "recibida_fuera_de_plazo", "fecha_antigua", "proveedor_nuevo"]), fac("y", "posible_duplicado", ["archivo_identico"])])!;
  assert.equal(c.nota, 100); assert.equal(c.revisadas, 4);
});
ok("Un duplicado baja la nota, y no si administración lo aprobó", () => {
  const c = una([...limpias(9), fac("x", "rechazada", ["ncf_duplicado", "ncf_vencido"])])!;
  assert.equal(c.duplicados.puntos, 70); assert.equal(c.errores.facturas, 0);
  assert.equal(una([...limpias(9), fac("x", "aprobada", ["monto_similar"])])!.duplicados.facturas.length, 0);
});
ok("La nota nunca baja de 0 y los niveles tienen sus cortes", () => {
  assert.equal(una(["1", "2", "3"].map((i) => fac(i, "rechazada", ["ncf_vencido"])))!.errores.puntos, 0);
  assert.deepEqual([90, 89, 75, 74, 60, 59].map(nivelDe), ["excelente", "buena", "buena", "regular", "regular", "baja"]);
});
console.log(`\n${n} pruebas correctas`);
