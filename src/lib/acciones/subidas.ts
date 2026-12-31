"use server";

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { extensionDe, TAMANO_MAXIMO, tipoPorFirma, TIPOS_PERMITIDOS } from "@/lib/archivos";
import { mensajeError } from "@/lib/errores";
import { procesarSubidas } from "@/lib/subidas";
import { obtenerSesion } from "@/lib/sesion";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { crearClienteServidor } from "@/lib/supabase/server";
import { BUCKET_ESPERA, MAXIMO_POR_TANDA } from "@/lib/tipos-subidas";

type R<T> = { ok: true; datos: T } | { ok: false; error: string };
const SIN_PERMISO = { ok: false, error: "Su sesión se cerró o no tiene permiso para subir facturas." } as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function autorizada() {
  const s = await obtenerSesion();
  return s && s.rol !== "encargado_cocina" && s.permisos.has("documentos.recibir") ? s : null;
}
/** Con la sesión de la persona: solo cocinas que puede ver. */
async function cocinaVisible(id: string) {
  if (!UUID.test(id)) return false;
  const { data } = await (await crearClienteServidor()).from("cocinas").select("id").eq("id", id).eq("activa", true).maybeSingle();
  return !!data;
}
const leerDespues = (ids: string[]) => { if (ids.length) after(() => procesarSubidas(ids).catch((e) => console.error("Subidas", e))); };

/** Permisos temporales para que el navegador suba los archivos al espacio privado de espera. */
export async function prepararSubidas(tipos: string[]): Promise<R<{ id: string; ruta: string; token: string }[]>> {
  const s = await autorizada();
  if (!s) return SIN_PERMISO;
  if (!tipos.length || tipos.length > MAXIMO_POR_TANDA) return { ok: false, error: `Suba como máximo ${MAXIMO_POR_TANDA} archivos a la vez.` };
  if (tipos.some((t) => !(TIPOS_PERMITIDOS as readonly string[]).includes(t))) return { ok: false, error: "Solo se aceptan JPG, PNG y PDF." };
  const espacio = crearClienteAdmin().storage.from(BUCKET_ESPERA);
  const hechos = await Promise.all(tipos.map(async (t) => {
    const id = randomUUID(), ruta = `${s.id}/${id}.${extensionDe(t)}`;
    const { data, error } = await espacio.createSignedUploadUrl(ruta);
    return { id, ruta, token: data?.token ?? "", error };
  }));
  const malo = hechos.find((h) => h.error);
  if (malo) return { ok: false, error: mensajeError(malo.error, "Preparar subida") };
  return { ok: true, datos: hechos.map(({ id, ruta, token }) => ({ id, ruta, token })) };
}

/** Comprueba cada archivo ya subido, descarta los repetidos y empieza a leer el resto. */
export async function registrarSubidas(archivos: { id: string; ruta: string; nombre: string }[], cocinaId: string | null): Promise<R<{ id: string; error: string | null }[]>> {
  const s = await autorizada();
  if (!s) return SIN_PERMISO;
  if (!archivos.length || archivos.length > MAXIMO_POR_TANDA) return { ok: false, error: `Suba como máximo ${MAXIMO_POR_TANDA} archivos a la vez.` };
  if (cocinaId && !(await cocinaVisible(cocinaId))) return { ok: false, error: "Cocina no encontrada." };
  const admin = crearClienteAdmin();
  const resultados: { id: string; error: string | null }[] = [];
  // Uno por uno: así dos copias del mismo archivo en la misma tanda también se detectan.
  for (const a of archivos) resultados.push({ id: a.id, error: await registrarUna(admin, s.id, a, cocinaId) });
  leerDespues(resultados.filter((r) => !r.error).map((r) => r.id));
  revalidatePath("/subir-facturas");
  return { ok: true, datos: resultados };
}

async function registrarUna(admin: ReturnType<typeof crearClienteAdmin>, usuarioId: string, a: { id: string; ruta: string; nombre: string }, cocinaId: string | null): Promise<string | null> {
  const ext = a.ruta.split(".").pop() ?? "";
  if (!UUID.test(a.id) || a.ruta !== `${usuarioId}/${a.id}.${ext}` || !["jpg", "png", "pdf"].includes(ext)) return "Archivo no válido.";
  const { data: ya } = await admin.from("subidas_facturas").select("id").eq("id", a.id).maybeSingle();
  if (ya) return null; // se repitió la solicitud por mala señal
  const espacio = admin.storage.from(BUCKET_ESPERA);
  const { data: blob, error: eDesc } = await espacio.download(a.ruta);
  if (eDesc || !blob) return "El archivo no llegó completo. Intente de nuevo.";
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const tipo = tipoPorFirma(bytes);
  if (!tipo || bytes.length > TAMANO_MAXIMO) { await espacio.remove([a.ruta]); return "No es un JPG, PNG o PDF válido, o supera 50 MB."; }
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const repetida = await yaRegistrada(admin, sha256);
  if (repetida) { await espacio.remove([a.ruta]); return repetida; }
  const { error } = await admin.from("subidas_facturas").insert({
    id: a.id, subido_por: usuarioId, ruta_temporal: a.ruta, nombre_original: a.nombre.slice(0, 250), tipo_mime: tipo, tamano_bytes: bytes.length, sha256, cocina_elegida: cocinaId,
  });
  return error ? mensajeError(error, "Registrar subida") : null;
}

/** El mismo archivo no entra dos veces, salvo que su factura se haya rechazado. */
async function yaRegistrada(admin: ReturnType<typeof crearClienteAdmin>, sha256: string): Promise<string | null> {
  const [{ data: espera, error: e1 }, { data: docs, error: e2 }] = await Promise.all([
    admin.from("subidas_facturas").select("id").eq("sha256", sha256).in("estado", ["en_cola", "leyendo", "por_asignar", "error"]).limit(1),
    admin.from("documentos").select("id, facturas(codigo, estado)").eq("sha256", sha256),
  ]);
  if (e1 || e2) return mensajeError(e1 ?? e2, "Buscar repetidas");
  if (espera?.length) return "Ya subió este mismo archivo; está en la lista de abajo.";
  for (const d of docs ?? []) {
    const f = (Array.isArray(d.facturas) ? d.facturas[0] : d.facturas) as { codigo: string; estado: string } | null | undefined;
    if (f?.estado !== "rechazada") return f ? `Este mismo archivo ya está registrado como ${f.codigo}.` : "Este mismo archivo ya se había recibido.";
  }
  return null;
}

/** Administración elige la cocina de una factura que el programa no pudo dirigir. */
export async function asignarSubida(id: string, cocinaId: string): Promise<R<null>> {
  if (!(await autorizada())) return SIN_PERMISO;
  if (!(await cocinaVisible(cocinaId))) return { ok: false, error: "Cocina no encontrada." };
  return volverALaCola(id, { cocina_elegida: cocinaId });
}
export async function releerSubida(id: string): Promise<R<null>> {
  if (!(await autorizada())) return SIN_PERMISO;
  return volverALaCola(id, {});
}
async function volverALaCola(id: string, cambios: Record<string, unknown>): Promise<R<null>> {
  const { data, error } = await crearClienteAdmin().from("subidas_facturas")
    .update({ ...cambios, estado: "en_cola", estado_desde: new Date().toISOString(), intentos: 0, motivo: null }).eq("id", id).in("estado", ["por_asignar", "error"]).select("id");
  if (error) return { ok: false, error: mensajeError(error, "Subida") };
  if (!data?.length) return { ok: false, error: "Esta factura ya cambió. Actualice la página." };
  leerDespues([id]);
  revalidatePath("/subir-facturas");
  return { ok: true, datos: null };
}

/** Quita de la lista un archivo que no era una factura. El archivo se conserva. */
export async function descartarSubida(id: string): Promise<R<null>> {
  if (!(await autorizada())) return SIN_PERMISO;
  const { data, error } = await crearClienteAdmin().from("subidas_facturas")
    .update({ estado: "descartada", estado_desde: new Date().toISOString() }).eq("id", id).in("estado", ["por_asignar", "error"]).select("id");
  if (error) return { ok: false, error: mensajeError(error, "Subida") };
  if (!data?.length) return { ok: false, error: "Esta factura ya cambió. Actualice la página." };
  revalidatePath("/subir-facturas");
  return { ok: true, datos: null };
}

/** Enlace temporal (10 minutos) para ver un archivo que todavía espera cocina. */
export async function enlaceSubida(id: string): Promise<R<{ url: string; pdf: boolean }>> {
  if (!(await autorizada())) return SIN_PERMISO;
  const admin = crearClienteAdmin();
  const { data: s } = await admin.from("subidas_facturas").select("ruta_temporal, tipo_mime").eq("id", id).maybeSingle();
  if (!s) return { ok: false, error: "Archivo no encontrado." };
  const { data, error } = await admin.storage.from(BUCKET_ESPERA).createSignedUrl(s.ruta_temporal, 600);
  if (error || !data) return { ok: false, error: mensajeError(error, "Ver archivo") };
  return { ok: true, datos: { url: data.signedUrl, pdf: s.tipo_mime === "application/pdf" } };
}
