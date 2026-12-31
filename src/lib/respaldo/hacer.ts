import "server-only";
import { createHash } from "node:crypto";
import { hoyRD, inicioSemana } from "@/lib/periodos";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { SUPABASE_URL } from "@/lib/supabase/config";
import { almacenConectado, almacenVercel, type Almacen } from "./almacen";
import { volcar, type Archivo, type Origen } from "./volcar";

export type Copia = {
  id: string; terminado: string; filas: Record<string, number>; archivos: number; bytesDatos: number; sha256: string;
  /** Archivos que la base menciona pero que ya no estaban en Supabase, o que no coinciden con su huella original. */
  conProblema: string[]; sinInstalar: string[];
};
export type Resultado = { estado: "al_dia" | "hecha"; copia: Copia } | { estado: "a_medias"; copiados: number; total: number };

const RESUMEN = /^copias\/([\d-]+)\/resumen\.json$/;
const PENDIENTE = "Copia de seguridad pendiente", MENOS = "Copia con menos facturas";
export const rutaDatos = (id: string) => `copias/${id}/datos.json.gz`;
export const rutaArchivo = (a: Pick<Archivo, "espacio" | "ruta">) => `archivos/${a.espacio}/${a.ruta}`;
const huella = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const esteLunes = (t: number) => hoyRD(inicioSemana(t));
/** Fecha y hora en RD, p. ej. 2026-12-28-001500. */
const nuevoId = (t: number) => new Date(t - 4 * 3600000).toISOString().slice(0, 19).replace("T", "-").replaceAll(":", "");

export async function leerTodo(almacen: Almacen, ruta: string) {
  const s = await almacen.leer(ruta);
  return s ? Buffer.from(await new Response(s).arrayBuffer()) : null;
}

/** Copias terminadas, de la más nueva a la más vieja. Sin resumen, la copia no terminó y no cuenta. */
export async function idsDeCopias(almacen: Almacen) {
  return (await almacen.listar("copias/")).flatMap((g) => g.ruta.match(RESUMEN)?.[1] ?? []).sort().reverse();
}
export async function leerCopia(almacen: Almacen, id: string): Promise<Copia | null> {
  const b = await leerTodo(almacen, `copias/${id}/resumen.json`);
  return b && JSON.parse(b.toString("utf8"));
}

const noExiste = (e: unknown) => {
  const x = e as { status?: number; statusCode?: string | number; message?: string };
  return x.status === 404 || String(x.statusCode) === "404" || /not.?found/i.test(x.message ?? "");
};

/**
 * Hace la copia de la semana si todavía no existe (o una adicional con `otra`).
 * Las fotos se copian una sola vez, porque un original nunca cambia. Si no alcanza el tiempo, la próxima llamada sigue donde quedó.
 */
export async function hacerCopia(o: Origen, almacen: Almacen, { otra = false, segundos = 220, ahora = Date.now() } = {}): Promise<Resultado> {
  const limite = Date.now() + segundos * 1000;
  const [ultimoId] = await idsDeCopias(almacen);
  const anterior = ultimoId ? await leerCopia(almacen, ultimoId) : null;
  if (anterior && !otra && ultimoId.slice(0, 10) >= esteLunes(ahora)) return { estado: "al_dia", copia: anterior };

  const v = await volcar(o);
  const perdidas = v.sinInstalar.filter((t) => anterior && t in anterior.filas && !anterior.sinInstalar.includes(t));
  if (perdidas.length) throw new Error(`Faltan tablas que antes existían: ${perdidas.join(", ")}`);
  if (!v.filas.usuarios || !v.filas.cocinas) throw new Error("La base respondió vacía; no se guardó una copia sin datos.");

  const ya = new Set((await almacen.listar("archivos/")).map((g) => g.ruta));
  const faltan = v.archivos.filter((a) => !ya.has(rutaArchivo(a)));
  const total = faltan.length, conProblema: string[] = [], errores: string[] = [];
  let copiados = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let a = faltan.shift(); a; a = faltan.shift()) {
      if (Date.now() > limite) { faltan.unshift(a); return; }
      try {
        // En «por-asignar» el archivo pudo moverse a su cocina mientras se copiaba: entra en la próxima copia.
        const { data, error } = await o.admin.storage.from(a.espacio).download(a.ruta);
        if (error && noExiste(error)) { if (a.espacio !== "por-asignar") conProblema.push(`${a.espacio}/${a.ruta}`); continue; }
        if (error || !data) throw error ?? new Error("respuesta vacía");
        const bytes = Buffer.from(await data.arrayBuffer());
        if (a.sha256 && huella(bytes) !== a.sha256) conProblema.push(`${a.espacio}/${a.ruta}`);
        await almacen.guardar(rutaArchivo(a), bytes, data.type || "application/octet-stream");
        copiados++;
      } catch (e) { errores.push(`${a.espacio}/${a.ruta}: ${(e as Error).message}`); }
    }
  }));
  if (errores.length) throw new Error(`No se pudieron copiar ${errores.length} archivos. ${errores[0]}`);
  if (faltan.length) return { estado: "a_medias", copiados, total };

  // Los datos van al final: una copia que aparece en la lista está completa.
  const id = nuevoId(ahora), sha256 = huella(v.datos);
  await almacen.guardar(rutaDatos(id), v.datos, "application/gzip");
  const releida = await leerTodo(almacen, rutaDatos(id));
  if (!releida || huella(releida) !== sha256) throw new Error("La copia guardada no coincide con los datos; se repetirá.");
  const copia: Copia = { id, terminado: new Date().toISOString(), filas: v.filas, archivos: v.archivos.length, bytesDatos: v.datos.length, sha256, conProblema, sinInstalar: v.sinInstalar };
  await almacen.guardar(`copias/${id}/resumen.json`, Buffer.from(JSON.stringify(copia)), "application/json");

  // Facturas y documentos nunca se borran: si hay menos que antes, alguien los quitó por fuera de la app.
  const menos = ["facturas", "documentos"].filter((t) => anterior && (anterior.filas[t] ?? 0) > v.filas[t]);
  if (menos.length) await alerta(o, MENOS, `menos-${id}`, `La copia nueva trae menos ${menos.join(" y ")} que la anterior.`, "No borre nada. Las copias anteriores siguen guardadas: pida ayuda para comparar.");
  return { estado: "hecha", copia };
}

async function alerta({ admin }: Pick<Origen, "admin">, tipo: string, clave: string, motivo: string, accion: string) {
  const h = huella(Buffer.from(`respaldo|${clave}`));
  const id = `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
  const { error } = await admin.from("alertas").upsert([{ id, tipo, prioridad: "alta", motivo: motivo.slice(0, 500), accion_recomendada: accion }], { onConflict: "id", ignoreDuplicates: true });
  if (error) console.error("Alerta de copia de seguridad", error.message);
}

const origenReal = (): Origen => ({ url: SUPABASE_URL, clave: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "", admin: crearClienteAdmin() });

/** Tarea de cada hora: solo trabaja mientras falte la copia de la semana. Avisa una vez por semana si no se logra. */
export async function copiaProgramada() {
  const o = origenReal(), ahora = Date.now(), semana = esteLunes(ahora);
  if (!almacenConectado()) {
    await alerta(o, PENDIENTE, `sin-conectar-${semana}`, "Las facturas no tienen copia de seguridad: falta conectar el lugar donde se guarda.", "Abrir Copia de seguridad en el menú y seguir los pasos.");
    return { estado: "sin_conectar" as const };
  }
  let falla: string | null = null, resultado: Resultado | null = null;
  try { resultado = await hacerCopia(o, almacenVercel, { ahora }); }
  catch (e) { falla = (e as Error).message; console.error("Copia de seguridad", falla); }
  const pendiente = !resultado || resultado.estado === "a_medias";
  if (pendiente && ahora - inicioSemana(ahora) > 12 * 3600000) {
    await alerta(o, PENDIENTE, `atrasada-${semana}`, `La copia de seguridad de esta semana no ha terminado. ${falla ?? "Todavía está copiando fotos."}`, "Abrir Copia de seguridad y pulsar «Hacer una copia ahora». Se sigue intentando cada hora.");
  }
  if (resultado && resultado.estado !== "a_medias") { // ya hay copia: los avisos de que faltaba no aplican
    const { error } = await o.admin.from("alertas").update({ estado: "resuelta" }).eq("tipo", PENDIENTE).in("estado", ["nueva", "revisada"]);
    if (error) console.error("Cierre de alerta de copia de seguridad", error.message);
  }
  return falla ? { estado: "error" as const, motivo: falla } : resultado!;
}

export const copiaManual = () => hacerCopia(origenReal(), almacenVercel, { otra: true });
