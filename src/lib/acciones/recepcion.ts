"use server";

import { mensajeError } from "@/lib/errores";
import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { iaConfigurada, procesarEnvio } from "@/lib/ocr/procesar";
import { obtenerSesion } from "@/lib/sesion";
import { crearClienteServidor } from "@/lib/supabase/server";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { sesionRevocada } from "@/lib/revocacion";
import { TAMANO_MAXIMO, tipoPorFirma } from "@/lib/archivos";

type R<T> = { ok: true; datos: T } | { ok: false; error: string };

async function encargadoActual() {
  const supabase = await crearClienteServidor();
  const { data: claims } = await supabase.auth.getClaims();
  const uid = claims?.claims?.sub;
  if (!uid) return { supabase, enc: null };
  const { data: enc } = await supabase.from("encargados").select("id, cocina_id, nombre_completo, estado_acceso").eq("usuario_id", uid).maybeSingle();
  if (enc?.estado_acceso !== "activo" || (await sesionRevocada(enc.id, claims.claims))) return { supabase, enc: null };
  return { supabase, enc };
}

/** Abre un envío nuevo. La fecha de recepción y el período los fija la base de datos. */
export async function iniciarEnvio(opciones: { comentario?: string; corrigeEnvioId?: string } = {}): Promise<R<{ envioId: string; cocinaId: string; anio: string; fueraDePlazo: boolean }>> {
  const { supabase, enc } = await encargadoActual();
  if (!enc) return { ok: false, error: "Su sesión no está activa. Vuelva a entrar con su enlace." };
  const { data, error } = await supabase.from("envios")
    .insert({ cocina_id: enc.cocina_id, encargado_id: enc.id, comentario: opciones.comentario?.trim() || null, envio_corregido_id: opciones.corrigeEnvioId ?? null })
    .select("id, recibido_en, fuera_de_plazo").single();
  if (error || !data) return { ok: false, error: mensajeError(error, "Abrir envío") };
  const anio = new Date(new Date(data.recibido_en).getTime() - 4 * 3600000).getUTCFullYear().toString();
  return { ok: true, datos: { envioId: data.id, cocinaId: enc.cocina_id, anio, fueraDePlazo: data.fuera_de_plazo } };
}

/**
 * Valida en el servidor el archivo ya subido (firma real del archivo, tamaño, ruta)
 * y lo registra como documento original con su huella SHA-256 calculada aquí.
 */
export async function registrarDocumento(entrada: { envioId: string; ruta: string; nombreOriginal: string; documentoOriginalId?: string | null }):
  Promise<R<{ documentoId: string; duplicadoDe: string | null }>> {
  const { supabase, enc } = await encargadoActual();
  if (!enc) return { ok: false, error: "Su sesión no está activa." };
  const partes = entrada.ruta.split("/");
  if (partes.length !== 4 || partes[0] !== enc.cocina_id || partes[2] !== entrada.envioId) return { ok: false, error: "Ruta de archivo no válida." };

  const { data: envio } = await supabase.from("envios").select("id, encargado_id").eq("id", entrada.envioId).maybeSingle();
  if (!envio || envio.encargado_id !== enc.id) return { ok: false, error: "El envío no le pertenece." };

  const admin = crearClienteAdmin();
  const { data: blob, error: eDesc } = await admin.storage.from("documentos").download(entrada.ruta);
  if (eDesc || !blob) return { ok: false, error: "El archivo no llegó completo al servidor. Reintente." };
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const tipo = tipoPorFirma(bytes);
  if (!tipo || bytes.length === 0 || bytes.length > TAMANO_MAXIMO) {
    // Un archivo que no es JPG, PNG ni PDF real nunca llega a ser documento: se descarta del almacenamiento.
    await admin.storage.from("documentos").remove([entrada.ruta]);
    return { ok: false, error: `“${entrada.nombreOriginal}” no es un JPG, PNG o PDF válido, o supera 50 MB.` };
  }
  const sha256 = createHash("sha256").update(bytes).digest("hex");

  const { data: previo } = await supabase.from("documentos").select("id, subido_en").eq("sha256", sha256).eq("cocina_id", enc.cocina_id).order("subido_en").limit(1).maybeSingle();

  const { data: doc, error } = await supabase.from("documentos").insert({
    envio_id: entrada.envioId, cocina_id: enc.cocina_id, ruta_storage: entrada.ruta, nombre_original: entrada.nombreOriginal.slice(0, 250),
    tipo_mime: tipo, tamano_bytes: bytes.length, sha256, documento_original_id: entrada.documentoOriginalId ?? null,
  }).select("id").single();
  if (error || !doc) return { ok: false, error: mensajeError(error, "Registrar documento") };

  // El conteo se guarda con cada archivo: si el teléfono se apaga o se cierra la página, la entrega ya cuenta.
  const { count } = await admin.from("documentos").select("id", { count: "exact", head: true }).eq("envio_id", entrada.envioId);
  await admin.from("envios").update({ cantidad_archivos: Math.max(1, count ?? 1) }).eq("id", entrada.envioId);

  if (previo) {
    // Nunca se elimina: se conserva y se alerta para revisión.
    await admin.from("alertas").insert({
      tipo: "Posible duplicado", prioridad: "alta", cocina_id: enc.cocina_id, encargado_id: enc.id, documento_id: doc.id,
      motivo: `El archivo “${entrada.nombreOriginal}” es idéntico (misma huella digital) a uno recibido anteriormente.`,
      accion_recomendada: "Comparar ambos documentos antes de procesar la factura.",
    });
  }
  return { ok: true, datos: { documentoId: doc.id, duplicadoDe: previo?.id ?? null } };
}

/** Cierra el envío, cuenta los documentos registrados y lo deja en cola de procesamiento. */
export async function finalizarEnvio(envioId: string): Promise<R<{ recibidoEn: string; documentos: number; fueraDePlazo: boolean }>> {
  const { supabase, enc } = await encargadoActual();
  if (!enc) return { ok: false, error: "Su sesión no está activa." };
  const { data: envio } = await supabase.from("envios").select("id, encargado_id, recibido_en, fuera_de_plazo, documentos(count)").eq("id", envioId).maybeSingle();
  if (!envio || envio.encargado_id !== enc.id) return { ok: false, error: "El envío no le pertenece." };
  const documentos = (envio.documentos as unknown as { count: number }[])[0]?.count ?? 0;
  const admin = crearClienteAdmin();
  const { error } = await admin.from("envios").update({ cantidad_archivos: documentos, estado_procesamiento: documentos > 0 ? "en_cola" : "con_errores" }).eq("id", envioId);
  if (error) return { ok: false, error: mensajeError(error, "Recepción") };
  await admin.from("encargados").update({ ultima_actividad: new Date().toISOString() }).eq("id", enc.id);
  revalidatePath("/portal");
  // La lectura corre después de responder al encargado; si se interrumpe, la retoma la tarea programada o el botón "Leer pendientes".
  if (documentos > 0 && iaConfigurada()) after(() => procesarEnvio(envioId).then(() => undefined, (e) => console.error("Lectura del envío", envioId, e)));
  return { ok: true, datos: { recibidoEn: envio.recibido_en, documentos, fueraDePlazo: envio.fuera_de_plazo } };
}

/** Enlace temporal (10 minutos) para ver un documento. RLS decide si el usuario puede verlo. */
export async function enlaceDocumento(documentoId: string, descargar = false): Promise<R<{ url: string; tipo: string; nombre: string }>> {
  if (!(await obtenerSesion())) return { ok: false, error: "Su sesión se cerró. Entre de nuevo." };
  const supabase = await crearClienteServidor();
  const { data: doc } = await supabase.from("documentos").select("ruta_storage, tipo_mime, nombre_original").eq("id", documentoId).maybeSingle();
  if (!doc) return { ok: false, error: "Documento no encontrado." };
  const { data, error } = await supabase.storage.from("documentos").createSignedUrl(doc.ruta_storage, 600, descargar ? { download: doc.nombre_original } : undefined);
  if (error || !data) return { ok: false, error: mensajeError(error, "Enlace de documento") };
  return { ok: true, datos: { url: data.signedUrl, tipo: doc.tipo_mime, nombre: doc.nombre_original } };
}

export async function responderObservacion(observacionId: string, texto: string): Promise<R<null>> {
  const { supabase, enc } = await encargadoActual();
  if (!enc) return { ok: false, error: "Su sesión no está activa." };
  if (!texto.trim()) return { ok: false, error: "Escriba su respuesta." };
  const { data: o } = await supabase.from("observaciones").select("id, cocina_id, documento_id").eq("id", observacionId).maybeSingle();
  if (!o) return { ok: false, error: "Observación no encontrada." };
  const { error } = await supabase.from("observaciones").insert({ cocina_id: o.cocina_id, encargado_id: enc.id, documento_id: o.documento_id, respuesta_a: o.id, texto: texto.trim() });
  if (error) return { ok: false, error: mensajeError(error, "Recepción") };
  await supabase.from("observaciones").update({ leida_en: new Date().toISOString() }).eq("id", o.id).is("leida_en", null);
  revalidatePath("/portal");
  return { ok: true, datos: null };
}

/** Marca como atendida la observación que pedía una foto nueva, cuando el encargado ya la envió. */
export async function atenderObservacion(observacionId: string): Promise<R<null>> {
  const { supabase, enc } = await encargadoActual();
  if (!enc) return { ok: false, error: "Su sesión no está activa." };
  const { error } = await supabase.from("observaciones").update({ leida_en: new Date().toISOString() }).eq("id", observacionId).eq("encargado_id", enc.id).is("leida_en", null);
  if (error) return { ok: false, error: mensajeError(error, "Recepción") };
  revalidatePath("/portal");
  return { ok: true, datos: null };
}

/** Varios enlaces temporales a la vez (para imprimir una carpeta). */
export async function enlacesDocumentos(ids: string[]): Promise<R<{ id: string; url: string; tipo: string; nombre: string }[]>> {
  if (ids.length === 0) return { ok: true, datos: [] };
  if (ids.length > 500) return { ok: false, error: "Seleccione como máximo 500 documentos por impresión." };
  if (!(await obtenerSesion())) return { ok: false, error: "Su sesión se cerró. Entre de nuevo." };
  const supabase = await crearClienteServidor();
  const { data: docs } = await supabase.from("documentos").select("id, ruta_storage, tipo_mime, nombre_original").in("id", ids);
  if (!docs?.length) return { ok: false, error: "Documentos no encontrados." };
  const { data, error } = await supabase.storage.from("documentos").createSignedUrls(docs.map((d) => d.ruta_storage), 900);
  if (error || !data) return { ok: false, error: mensajeError(error, "Enlaces de documentos") };
  const porRuta = new Map(data.map((x) => [x.path, x.signedUrl]));
  const orden = new Map(ids.map((id, i) => [id, i]));
  return {
    ok: true,
    datos: docs
      .map((d) => ({ id: d.id, url: porRuta.get(d.ruta_storage) ?? "", tipo: d.tipo_mime, nombre: d.nombre_original }))
      .filter((d) => d.url)
      .sort((a, b) => (orden.get(a.id) ?? 0) - (orden.get(b.id) ?? 0)),
  };
}
