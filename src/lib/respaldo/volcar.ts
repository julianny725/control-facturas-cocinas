import "server-only";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ARCHIVOS, TABLAS } from "./tablas";

export type Origen = { url: string; clave: string; admin: SupabaseClient };
export type Archivo = { espacio: string; ruta: string; sha256: string | null };
export type Volcado = { datos: Buffer; filas: Record<string, number>; archivos: Archivo[]; sinInstalar: string[] };

type Fila = Record<string, unknown>;
const PAGINA = 1000;

/** Una página como texto: no se vuelve a escribir, para que los números queden idénticos y el historial se pueda verificar. */
async function pagina(o: Origen, tabla: string, consulta: string): Promise<{ texto: string; filas: Fila[] } | null> {
  const r = await fetch(`${o.url}/rest/v1/${tabla}?select=*&limit=${PAGINA}&${consulta}`, {
    headers: { apikey: o.clave, Authorization: `Bearer ${o.clave}`, Accept: "application/json" }, cache: "no-store",
  });
  const texto = await r.text();
  if (r.ok) return { texto, filas: JSON.parse(texto) };
  if (r.status === 404 && texto.includes("PGRST205")) return null; // la tabla no existe en esta base
  throw new Error(`No se pudo leer ${tabla} (${r.status}): ${texto.slice(0, 200)}`);
}

async function* paginas(o: Origen, tabla: string, clave: string | string[]): AsyncGenerator<{ texto: string; filas: Fila[] } | null> {
  let consulta = "", saltar = 0;
  for (;;) {
    const orden = `order=${[clave].flat().map((c) => `${c}.asc`).join(",")}`;
    const p = await pagina(o, tabla, `${orden}${consulta}`);
    if (!p) { yield null; return; }
    if (!p.filas.length) return;
    yield p;
    if (typeof clave === "string") consulta = `&${clave}=gt.${encodeURIComponent(String(p.filas.at(-1)![clave]))}`;
    else consulta = `&offset=${(saltar += p.filas.length)}`;
  }
}

/** Todos los datos de la base en un solo archivo comprimido, más la lista de fotos y documentos que existen. */
export async function volcar(o: Origen): Promise<Volcado> {
  const filas: Record<string, number> = {}, sinInstalar: string[] = [], archivos = new Map<string, Archivo>();
  async function* texto() {
    yield `{"formato":1,"creado":${JSON.stringify(new Date().toISOString())},"tablas":{`;
    let primera = true;
    for (const [tabla, clave] of Object.entries(TABLAS)) {
      yield `${primera ? "" : ","}\n${JSON.stringify(tabla)}:[`;
      primera = false;
      let n = 0;
      for await (const p of paginas(o, tabla, clave)) {
        if (!p) { sinInstalar.push(tabla); break; }
        yield (n ? "," : "") + p.texto.trim().slice(1, -1);
        n += p.filas.length;
        const a = ARCHIVOS[tabla];
        if (a) for (const f of p.filas) {
          const ruta = f[a.columna];
          // Una subida ya registrada se movió a «documentos»; ahí está su archivo.
          if (typeof ruta !== "string" || !ruta || (tabla === "subidas_facturas" && f.documento_id)) continue;
          archivos.set(`${a.espacio}/${ruta}`, { espacio: a.espacio, ruta, sha256: tabla === "documentos" ? (f.sha256 as string) : null });
        }
      }
      filas[tabla] = n;
      yield "]";
    }
    yield `},\n"accesos":[`; // con qué correo entra cada quien; Supabase no entrega las contraseñas
    for (let page = 1, n = 0; ; page++) {
      const { data, error } = await o.admin.auth.admin.listUsers({ page, perPage: PAGINA });
      if (error) throw new Error(`No se pudieron leer los accesos: ${error.message}`);
      if (!data.users.length) break;
      for (const u of data.users) yield (n++ ? "," : "") + JSON.stringify({ id: u.id, email: u.email, phone: u.phone, user_metadata: u.user_metadata, app_metadata: u.app_metadata });
    }
    yield "]}\n";
  }
  const partes: Buffer[] = [];
  await pipeline(Readable.from(texto()), createGzip(), async (origen: AsyncIterable<Buffer>) => { for await (const c of origen) partes.push(c); });
  return { datos: Buffer.concat(partes), filas, archivos: [...archivos.values()], sinInstalar };
}
