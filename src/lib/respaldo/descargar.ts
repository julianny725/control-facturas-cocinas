import "server-only";
import { Zip, ZipPassThrough } from "fflate";
import type { Almacen } from "./almacen";
import { idsDeCopias, leerCopia, rutaDatos } from "./hacer";

/** Un .zip normal no admite más de 4 GB. */
const MAXIMO = 3.8e9;
const LEAME = `COPIA DE SEGURIDAD DE LAS FACTURAS

- datos.json.gz: todos los datos de la plataforma en esa fecha.
- archivos/: las fotos y documentos que se agregaron desde la copia anterior.
  La primera copia trae todos los que había.

Para tener todas las fotos hacen falta todas las copias semanales, no solo la última.
Contiene información privada de sus empresas: guárdela en un lugar seguro y no la envíe por chat.
No trae las contraseñas. La guía para recuperar está en docs/COPIA-DE-SEGURIDAD.md del repositorio.
`;

/** Contenido de una copia: sus datos completos y las fotos agregadas desde la copia anterior. */
export async function contenidoDeCopia(almacen: Almacen, id: string) {
  const ids = await idsDeCopias(almacen);
  const i = ids.indexOf(id);
  if (i < 0) return null;
  const [copia, previa] = await Promise.all([leerCopia(almacen, id), ids[i + 1] ? leerCopia(almacen, ids[i + 1]) : null]);
  if (!copia) return null;
  const fotos = (await almacen.listar("archivos/")).filter((g) => g.subido <= copia.terminado && (!previa || g.subido > previa.terminado));
  return { fotos, demasiado: fotos.reduce((s, g) => s + g.bytes, copia.bytesDatos) > MAXIMO };
}

/** Arma el .zip mientras se descarga, sin cargarlo entero en memoria. */
export function comprimir(almacen: Almacen, id: string, fotos: { ruta: string }[]): ReadableStream<Uint8Array> {
  async function* partes() {
    let cola: Uint8Array[] = [];
    const zip = new Zip((e, parte) => { if (e) throw e; cola.push(parte); });
    const sacar = function* () { const c = cola; cola = []; yield* c; };
    const leame = new ZipPassThrough("LEAME.txt");
    zip.add(leame); leame.push(new TextEncoder().encode(LEAME), true);
    for (const { de, a } of [{ de: rutaDatos(id), a: "datos.json.gz" }, ...fotos.map((f) => ({ de: f.ruta, a: f.ruta }))]) {
      const s = await almacen.leer(de);
      if (!s) throw new Error(`Falta ${de} en la copia.`);
      const f = new ZipPassThrough(a);
      zip.add(f);
      const lector = s.getReader();
      for (let r = await lector.read(); !r.done; r = await lector.read()) { f.push(r.value); yield* sacar(); }
      f.push(new Uint8Array(0), true);
      yield* sacar();
    }
    zip.end();
    yield* sacar();
  }
  const it = partes();
  return new ReadableStream({
    async pull(c) { const r = await it.next(); if (r.done) c.close(); else c.enqueue(r.value); },
    async cancel() { await it.return(undefined); },
  });
}
