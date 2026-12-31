import "server-only";
import { get, list, put } from "@vercel/blob";

export type Guardado = { ruta: string; bytes: number; subido: string };
/** Lugar donde se guardan las copias, fuera de Supabase. No hay función de borrar: las copias no se eliminan desde la app. */
export type Almacen = {
  listar(prefijo: string): Promise<Guardado[]>;
  guardar(ruta: string, contenido: Buffer, tipo: string): Promise<void>;
  leer(ruta: string): Promise<ReadableStream<Uint8Array> | null>;
};

/** Vercel agrega BLOB_STORE_ID (o BLOB_READ_WRITE_TOKEN) al conectar el almacén con el proyecto. */
export const almacenConectado = () => Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);

export const almacenVercel: Almacen = {
  async listar(prefix) {
    const todo: Guardado[] = [];
    let cursor: string | undefined;
    do {
      const r = await list({ prefix, cursor, limit: 1000 });
      todo.push(...r.blobs.map((b) => ({ ruta: b.pathname, bytes: b.size, subido: new Date(b.uploadedAt).toISOString() })));
      cursor = r.hasMore ? r.cursor : undefined;
    } while (cursor);
    return todo;
  },
  async guardar(ruta, contenido, contentType) {
    await put(ruta, contenido, { access: "private", contentType, allowOverwrite: true });
  },
  async leer(ruta) {
    const r = await get(ruta, { access: "private", useCache: false });
    return r?.stream ?? null;
  },
};
