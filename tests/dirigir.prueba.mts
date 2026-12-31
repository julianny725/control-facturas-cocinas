/** A qué cocina va cada factura que sube administración. Correr con: npm run prueba:dirigir */
import assert from "node:assert/strict";
import { dirigirFactura, type EmpresaCompradora } from "../src/lib/ocr/dirigir";

const E: EmpresaCompradora[] = [
  { razonSocial: "Soy de Villa", rnc: "100000001", cocinaId: "SDV" }, { razonSocial: "Grupo Verneti", rnc: "100000002", cocinaId: "VRN" },
  { razonSocial: "Hiltan Investments SRL", rnc: "100000003", cocinaId: "HLT" }, { razonSocial: "Nonspill Corporation SRL", rnc: "100000004", cocinaId: "NSP" },
  { razonSocial: "O Neal Green Services SRL", rnc: "100000005", cocinaId: "ONG" }, { razonSocial: "Grupo Blanco CAB SRL", rnc: "100000006", cocinaId: "GBC" },
  { razonSocial: "BETAAGRO S.R.L.", rnc: "100000007", cocinaId: null },
];
const d = (rnc: string | null, nombre: string | null) => dirigirFactura({ rnc, nombre }, E);
let n = 0;
const va = (rnc: string | null, nombre: string | null, cocina: string) => { assert.deepEqual(d(rnc, nombre), { cocinaId: cocina }, `${rnc} ${nombre}`); n++; };
const pregunta = (rnc: string | null, nombre: string | null, sugerida: string | null, motivo: RegExp) => {
  const r = d(rnc, nombre);
  assert.ok(r.cocinaId === null, `${rnc} ${nombre} no debía dirigirse sola`);
  assert.equal(r.sugerida, sugerida); assert.match(r.motivo, motivo); n++;
};
va("100000002", "GRUPO VERNETI, S.R.L.", "VRN");
va("100000003", null, "HLT");
va("100000003", "Comedor central", "HLT");
va(null, "Hiltan Investments, S.R.L.", "HLT");
va(null, "SOY DE VILLA", "SDV");
va(null, "Grupo Blanco C.A.B. / Blanco CAB SRL", "GBC");
va(null, "O'Neal Green Services", "ONG");
pregunta("100000007", "Betaagro SRL", null, /compra para varias cocinas/);
pregunta(null, "BETAAGRO", null, /compra para varias cocinas/);
pregunta("100000009", "Grupo Verneti", "VRN", /no es el de esa empresa/); // un dígito mal leído
pregunta("100000002", "Hiltan Investments", "VRN", /pero el nombre escrito/);
pregunta("999999999", "Ferretería López", null, /no es de ninguna/);
pregunta(null, "Supermercado Blanco", null, /no se sabe/);
pregunta(null, "Grupo SRL", null, /no se sabe/);
pregunta(null, null, null, /no dice a nombre/);
// Con betaagro.sql, Betaagro tiene su propio renglón
assert.deepEqual(dirigirFactura({ rnc: "100000007", nombre: "BETAAGRO SRL" }, E.map((e) => (e.rnc === "100000007" ? { ...e, cocinaId: "BTA" } : e))), { cocinaId: "BTA" }); n++;
console.log(`OK: ${n} casos`);
