/** Causa de cada falla del servicio de IA, contra un servidor local simulado. Correr con: npm run prueba:fallas-ia */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import sharp from "sharp";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { EsquemaLectura, aNumero, aTexto } from "../src/lib/ocr/esquema";
import { ErrorLectura, leerDocumento } from "../src/lib/ocr/extraer";

type Resp = { status: number; body: unknown };
const error = (status: number, type: string, message: string, codigo?: string): Resp =>
  ({ status, body: { type: "error", error: { type, message, ...(codigo ? { details: { error_code: codigo } } : {}) } } });
const ok: Resp = { status: 200, body: { id: "msg_1", type: "message", role: "assistant", model: "m", content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } } };

let lectura: Resp = ok, minima: Resp = ok;
const servidor = createServer((req, res) => {
  let cuerpo = "";
  req.on("data", (x) => (cuerpo += x)).on("end", () => {
    const r = cuerpo.includes('"image"') ? lectura : minima; // la segunda solicitud es igual pero sin la foto
    res.writeHead(r.status, { "content-type": "application/json", "x-should-retry": "false" }).end(JSON.stringify(r.body));
  });
});
await new Promise<void>((r) => servidor.listen(0, "127.0.0.1", r));
process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
process.env.ANTHROPIC_API_KEY = "sk-ant-prueba";
const foto = new Uint8Array(await sharp({ create: { width: 20, height: 20, channels: 3, background: "white" } }).png().toBuffer());

let casos = 0;
async function caso(l: Resp, m: Resp, tipo: string, texto: RegExp) {
  lectura = l; minima = m;
  await assert.rejects(leerDocumento(foto, "image/png"), (e) => {
    assert.ok(e instanceof ErrorLectura, String(e));
    assert.equal(e.tipo, tipo, e.message);
    assert.match(e.message, texto);
    return true;
  });
  casos++;
}

await caso(error(401, "authentication_error", "invalid x-api-key"), ok, "configuracion", /no reconoce la clave.*mal copiada.*invalid x-api-key/);
process.env.ANTHROPIC_API_KEY = "sk-ant-usr...abcd";
await caso(error(401, "authentication_error", "invalid x-api-key"), ok, "configuracion", /no parece una clave completa/);
process.env.ANTHROPIC_API_KEY = "sk-ant-prueba";
await caso(error(402, "billing_error", "billing"), ok, "configuracion", /saldo/);
await caso(error(403, "permission_error", "sin permiso"), ok, "configuracion", /no le da permiso.*sin permiso/);
await caso(error(404, "not_found_error", "model"), ok, "configuracion", /modelo claude-/);
await caso(error(429, "rate_limit_error", "tope", "enforced_spend_limit_reached"), ok, "configuracion", /tope de gasto/);
await caso(error(429, "rate_limit_error", "espere"), ok, "reintentar", /Límite de uso/);
const e400 = error(400, "invalid_request_error", "rechazada");
await caso(e400, e400, "configuracion", /la foto no tiene la culpa.*rechazada/); // cuenta o esquema: no crea factura
await caso(e400, ok, "manual", /rechazó el documento/); // documento: pasa a revisión humana
await caso(e400, error(529, "overloaded_error", "x"), "reintentar", /no se pudo confirmar/);
await caso(error(529, "overloaded_error", "x"), ok, "reintentar", /se reintentará/);
servidor.close();

// Límites de la API para el esquema: 16 campos con uniones y 24 opcionales. Aquí deben ser cero.
let uniones = 0, opcionales = 0;
const recorrer = (n: unknown) => {
  if (Array.isArray(n)) return n.forEach(recorrer);
  if (!n || typeof n !== "object") return;
  const o = n as Record<string, unknown>;
  if (o.anyOf || o.oneOf || Array.isArray(o.type)) uniones++;
  if (o.type === "object") opcionales += Object.keys(o.properties as object).length - ((o.required as string[]) ?? []).length;
  Object.values(o).forEach(recorrer);
};
recorrer(betaZodOutputFormat(EsquemaLectura).schema);
assert.deepEqual({ uniones, opcionales }, { uniones: 0, opcionales: 0 });

for (const [v, esperado] of [["1234.50", 1234.5], ["1,234.50", 1234.5], ["RD$ 1,234,567.8", 1234567.8], ["-10", -10], ["0", 0], ["", null], ["12,5", null], ["1.234,50", null], ["abc", null]] as const)
  assert.equal(aNumero(v), esperado, v);
assert.deepEqual([aTexto(" "), aTexto("null"), aTexto(" Arroz ")], [null, null, "Arroz"]);
console.log(`fallas de IA: ${casos} casos correctos`);
