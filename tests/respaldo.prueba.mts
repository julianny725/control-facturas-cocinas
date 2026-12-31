/**
 * Copia de seguridad de punta a punta: copia una base local con datos de prueba, la descarga en .zip,
 * la recupera en otra base vacía y compara todas las tablas. Supabase y el almacén se imitan aquí.
 * Necesita PostgreSQL local y haber corrido antes npm run prueba:bd. Correr con: npm run prueba:respaldo
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { gunzipSync } from "node:zlib";
import { createClient } from "@supabase/supabase-js";
import { unzipSync } from "fflate";
import type { Almacen } from "../src/lib/respaldo/almacen";
import { comprimir, contenidoDeCopia } from "../src/lib/respaldo/descargar";
import { hacerCopia, idsDeCopias, rutaArchivo, rutaDatos } from "../src/lib/respaldo/hacer";
import { TABLAS } from "../src/lib/respaldo/tablas";
import { sqlDeRestauracion } from "../src/lib/respaldo/restaurar-sql";

const ORIGEN = process.env.DB ?? "control_facturas_pruebas", A = "respaldo_origen", B = "respaldo_destino";
const psql = (db: string, sql: string) => execFileSync("psql", ["-qAt", "-v", "ON_ERROR_STOP=1", "-d", db], { input: sql, maxBuffer: 1 << 28, encoding: "utf8", stdio: "pipe", env: { ...process.env, PGOPTIONS: "-c client_min_messages=warning" } }).trim();

// --- Bases: A es una copia de la de pruebas; B, una recién instalada
for (const d of [A, B]) psql("postgres", `drop database if exists ${d}`);
psql("postgres", `create database ${A} template ${ORIGEN}`);
psql("postgres", `create database ${B}`);
psql(B, `\\i supabase/tests/00_supabase_shim.sql\n${readdirSync("supabase/migrations").sort().map((f) => `\\i supabase/migrations/${f}`).join("\n")}`);

const enBase = psql(A, "select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by 1").split("\n");
assert.deepEqual(Object.keys(TABLAS).sort(), enBase, "todas las tablas de la base entran en la copia");

// Más de una página, y los archivos que las filas mencionan
psql(A, `insert into public.actividad (accion, entidad, estado_nuevo, hash) select 'relleno', 'prueba', '{"total": 10.00}', 'x' from generate_series(1, 2300)`);
const foto = (ruta: string) => Buffer.from(`foto de ${ruta}`);
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const docs = psql(A, "select ruta_storage from public.documentos order by 1").split("\n");
assert.ok(docs.length > 5, "la base de pruebas trae documentos");
psql(A, `set session_replication_role = replica; ${docs.map((r) => `update public.documentos set sha256 = '${sha(foto(r))}' where ruta_storage = '${r}';`).join("")}`);
const perdida = docs[0], tablasOcultas = new Set<string>();
let fallar = "", descargas = 0;

// --- Supabase imitado
const servidor = createServer((req, res) => {
  const u = new URL(req.url!, "http://x"), partes = decodeURIComponent(u.pathname).split("/").slice(1);
  const json = (s: number, t: string) => { res.writeHead(s, { "content-type": "application/json" }); res.end(t); };
  try {
    assert.equal(req.headers.apikey, "clave");
    if (partes[0] === "rest" && req.method === "GET") {
      const t = partes[2], q = u.searchParams;
      if (tablasOcultas.has(t)) return json(404, '{"code":"PGRST205","message":"Could not find the table"}');
      const filtro = [...q].find(([, v]) => v.startsWith("gt."));
      return json(200, psql(A, `set role service_role; select coalesce(json_agg(x), '[]') from (select * from public.${t} ${filtro ? `where ${filtro[0]} > '${filtro[1].slice(3)}'` : ""} order by ${q.get("order")!.replaceAll(".", " ")} limit ${q.get("limit")} offset ${q.get("offset") ?? 0}) x`));
    }
    if (partes[0] === "rest") { alertas++; return json(201, "[]"); }
    if (partes[0] === "auth") return json(200, u.searchParams.get("page") === "1" ? psql(A, "select json_build_object('users', json_agg(x)) from auth.users x") : '{"users":[]}');
    if (partes[0] === "storage") {
      const ruta = partes.slice(4).join("/");
      if (ruta === fallar) return json(500, '{"statusCode":"500","error":"Internal","message":"se cayó"}');
      if (ruta === perdida) return json(400, '{"statusCode":"404","error":"not_found","message":"Object not found"}');
      descargas++;
      res.writeHead(200, { "content-type": "image/jpeg" }); return res.end(foto(ruta));
    }
    json(500, "{}");
  } catch (e) { json(500, JSON.stringify({ message: String(e) })); }
});
let alertas = 0;
await new Promise<void>((r) => servidor.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
const origen = { url, clave: "clave", admin: createClient(url, "clave", { auth: { persistSession: false } }) };

// --- Almacén en memoria
const guardado = new Map<string, { b: Buffer; subido: string }>();
let danar = false;
const almacen: Almacen = {
  listar: async (p) => [...guardado].filter(([r]) => r.startsWith(p)).map(([ruta, g]) => ({ ruta, bytes: g.b.length, subido: g.subido })),
  guardar: async (r, b) => { guardado.set(r, { b: danar && r.endsWith(".gz") ? b.subarray(1) : b, subido: new Date().toISOString() }); },
  leer: async (r) => { const g = guardado.get(r); return g ? new Blob([new Uint8Array(g.b)]).stream() : null; },
};
const LUNES = Date.parse("2026-12-28T04:15:00Z"), DIA = 86400000;

// --- Fallas: nunca debe quedar una copia incompleta en la lista
fallar = docs[1];
await assert.rejects(hacerCopia(origen, almacen, { ahora: LUNES }), /No se pudieron copiar 1 archivos/);
fallar = "";
const medias = await hacerCopia(origen, almacen, { ahora: LUNES, segundos: -1 });
assert.equal(medias.estado, "a_medias");
danar = true;
await assert.rejects(hacerCopia(origen, almacen, { ahora: LUNES }), /no coincide/);
danar = false;
assert.deepEqual(await idsDeCopias(almacen), []);

// --- Primera copia
descargas = 0;
const r1 = await hacerCopia(origen, almacen, { ahora: LUNES });
assert.equal(r1.estado, "hecha");
if (r1.estado !== "hecha") throw 0;
assert.equal(descargas, 0, "lo copiado en los intentos anteriores no se vuelve a bajar");
assert.equal(r1.copia.id, "2026-12-28-001500", "hora de República Dominicana");
assert.deepEqual(r1.copia.conProblema, [`documentos/${perdida}`]);
assert.deepEqual(r1.copia.sinInstalar, []);
for (const d of docs.slice(1)) assert.deepEqual(guardado.get(rutaArchivo({ espacio: "documentos", ruta: d }))?.b, foto(d));

// --- Una por semana
assert.equal((await hacerCopia(origen, almacen, { ahora: LUNES + 6 * DIA })).estado, "al_dia");
assert.equal((await hacerCopia(origen, almacen, { ahora: LUNES - 60 * 60000 + 7 * DIA })).estado, "al_dia", "domingo 11:15 p. m. en RD");

// --- Descarga y recuperación en la base vacía
const bajar = async (id: string) => {
  const c = await contenidoDeCopia(almacen, id);
  return unzipSync(new Uint8Array(await new Response(comprimir(almacen, id, c!.fotos)).arrayBuffer()));
};
const zip = await bajar(r1.copia.id);
assert.deepEqual(Buffer.from(zip[`archivos/documentos/${docs[1]}`]), foto(docs[1]));
const texto = gunzipSync(zip["datos.json.gz"]).toString("utf8");
const accesos = (JSON.parse(texto) as { accesos: { id: string; email: string }[] }).accesos;
psql(B, accesos.map((a) => `insert into auth.users values ('${a.id}', ${a.email ? `'${a.email}'` : "null"});`).join(""));
const sql = sqlDeRestauracion(texto);
psql(B, sql);
for (const t of enBase) {
  const huella = `select count(*) || ' ' || coalesce(md5(string_agg(x::text, '|' order by x::text)), '') from public.${t} x`;
  assert.equal(psql(B, huella), psql(A, huella), `${t} se recupera idéntica`);
}
assert.ok(Number(psql(A, "select count(*) from public.actividad")) > 2300);
assert.throws(() => psql(B, sql), (e: { stderr: string }) => /ya tiene facturas/.test(e.stderr), "no se puede recuperar encima de datos");
const sig = "select nextval('public.facturas_codigo_seq') > (select max(substring(codigo from '[0-9]+$')::bigint) from public.facturas)";
assert.equal(psql(B, sig), "t", "las facturas nuevas siguen la numeración");

// --- Semana siguiente: solo lo nuevo, y aviso si hay menos facturas
await new Promise((r) => setTimeout(r, 20));
psql(A, "set session_replication_role = replica; delete from public.facturas where id = (select id from public.facturas limit 1)");
descargas = 0;
const r2 = await hacerCopia(origen, almacen, { ahora: LUNES + 7 * DIA });
assert.equal(r2.estado, "hecha");
assert.equal(descargas, 0);
assert.equal(alertas, 1, "avisa que hay menos facturas");
if (r2.estado === "hecha") assert.deepEqual(Object.keys(await bajar(r2.copia.id)).sort(), ["LEAME.txt", "datos.json.gz"], "sin fotos repetidas");
assert.ok(guardado.has(rutaDatos(r1.copia.id)), "la copia anterior sigue ahí");
tablasOcultas.add("pagos_factura");
await assert.rejects(hacerCopia(origen, almacen, { otra: true, ahora: LUNES + 8 * DIA }), /Faltan tablas/);

servidor.close();
for (const d of [A, B]) psql("postgres", `drop database ${d}`);
console.log("PRUEBAS DE LA COPIA DE SEGURIDAD SUPERADAS");
