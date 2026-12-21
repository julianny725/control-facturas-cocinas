import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { after } from "next/server";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { TAMANO_MAXIMO, extensionDe, tipoPorFirma } from "@/lib/archivos";
import { iaConfigurada, procesarDocumento } from "@/lib/ocr/procesar";
import { fmtHora } from "@/lib/formato";
import { normalizarTelefono } from "./telefono";
import { descargarMedio } from "./whatsapp";
import { responderEntrante } from "./enviar";

type Admin = ReturnType<typeof crearClienteAdmin>;

type Medio = { id: string; mime_type?: string; filename?: string; caption?: string };
export type MensajeWA = {
  from: string; id: string; timestamp?: string; type: string;
  image?: Medio; document?: Medio; text?: { body?: string };
};
type EstadoWA = { id: string; status: "sent" | "delivered" | "read" | "failed"; errors?: { title?: string; message?: string }[] };
export type CargaWebhook = { object?: string; entry?: { changes?: { field?: string; value?: { messages?: MensajeWA[]; statuses?: EstadoWA[] } }[] }[] };

/** Ventana en la que varias fotos seguidas del mismo encargado forman un solo envío. */
const VENTANA_ENVIO_MS = 15 * 60000;

export async function procesarWebhook(carga: CargaWebhook) {
  const admin = crearClienteAdmin();
  const resultados: { id: string; estado: string; detalle?: string }[] = [];
  for (const entrada of carga.entry ?? []) for (const cambio of entrada.changes ?? []) {
    const v = cambio.value;
    for (const s of v?.statuses ?? []) await actualizarEstado(admin, s);
    for (const m of v?.messages ?? []) resultados.push(await procesarMensaje(admin, m));
  }
  return resultados;
}

/** Meta informa si el mensaje se entregó o falló. Nunca se retrocede de "entregada" a "enviada". */
async function actualizarEstado(admin: Admin, s: EstadoWA) {
  const ahora = new Date().toISOString();
  if (s.status === "delivered" || s.status === "read")
    await admin.from("notificaciones").update({ estado: "entregada", actualizado_en: ahora }).eq("canal", "whatsapp").eq("id_mensaje_proveedor", s.id).in("estado", ["pendiente", "enviada"]);
  else if (s.status === "failed") {
    const e = s.errors?.[0];
    await admin.from("notificaciones").update({ estado: "fallida", error: `Meta no pudo entregarlo: ${e?.message ?? e?.title ?? "sin detalle"}`, actualizado_en: ahora })
      .eq("canal", "whatsapp").eq("id_mensaje_proveedor", s.id);
  }
}

async function procesarMensaje(admin: Admin, m: MensajeWA) {
  const telefono = normalizarTelefono(m.from) ?? m.from.replace(/\D/g, "");
  const medio = m.type === "image" ? m.image : m.type === "document" ? m.document : undefined;
  const { data: reg, error } = await admin.from("mensajes_entrantes").insert({
    canal: "whatsapp", id_mensaje: m.id, telefono, tipo: m.type, texto: (m.text?.body ?? medio?.caption ?? null)?.slice(0, 2000) ?? null,
  }).select("id").single();
  if (error) {
    if (error.code === "23505") return { id: m.id, estado: "repetido" }; // Meta reintentó un mensaje ya procesado
    throw new Error(`No se pudo registrar el mensaje: ${error.message}`);
  }
  const cerrar = async (estado: "registrado" | "rechazado" | "error", detalle: string, extra: Record<string, unknown> = {}) => {
    await admin.from("mensajes_entrantes").update({ estado, detalle, ...extra }).eq("id", reg.id);
    return { id: m.id, estado, detalle };
  };

  const { data: encs } = await admin.rpc("encargado_por_telefono", { p_telefono: telefono });
  const enc = (encs as { encargado_id: string; cocina_id: string; nombre_completo: string }[] | null)?.[0];
  if (!enc) {
    await responderEntrante(admin, telefono, m.id, "Este número no está registrado como encargado de cocina. Comuníquese con administración para registrarlo.", null, null);
    return cerrar("rechazado", "Número no registrado o compartido por varios encargados activos.");
  }
  await admin.from("mensajes_entrantes").update({ encargado_id: enc.encargado_id, cocina_id: enc.cocina_id }).eq("id", reg.id);
  const nombre = enc.nombre_completo.split(" ")[0];

  if (!medio) {
    await responderEntrante(admin, telefono, m.id, `Hola ${nombre}. Para enviar facturas, mande aquí las fotos (JPG o PNG) o el PDF de cada factura. También puede usar su portal.`, enc.cocina_id, enc.encargado_id);
    return cerrar("registrado", m.type === "text" ? "Mensaje de texto (sin archivo)." : `Tipo de mensaje no admitido: ${m.type}.`);
  }

  let bytes: Uint8Array;
  try {
    bytes = (await descargarMedio(medio.id)).bytes;
  } catch (e) {
    await responderEntrante(admin, telefono, m.id, "No pudimos descargar su archivo. Por favor envíelo de nuevo.", enc.cocina_id, enc.encargado_id);
    return cerrar("error", (e as Error).message);
  }
  const tipo = tipoPorFirma(bytes);
  if (!tipo || bytes.length === 0 || bytes.length > TAMANO_MAXIMO) {
    await responderEntrante(admin, telefono, m.id, "Ese archivo no es una foto JPG/PNG ni un PDF válido, o supera 50 MB. Envíe la factura en uno de esos formatos.", enc.cocina_id, enc.encargado_id);
    return cerrar("rechazado", "Formato no admitido o tamaño fuera de límite.");
  }

  // Envío: se reutiliza el de WhatsApp abierto hace menos de 15 minutos; si no, se abre uno nuevo.
  const desde = new Date(Date.now() - VENTANA_ENVIO_MS).toISOString();
  const { data: abierto } = await admin.from("envios").select("id, recibido_en, fuera_de_plazo")
    .eq("encargado_id", enc.encargado_id).eq("canal", "whatsapp").gte("recibido_en", desde).order("recibido_en", { ascending: false }).limit(1).maybeSingle();
  let envio = abierto;
  if (!envio) {
    const { data: nuevo, error: eEnv } = await admin.from("envios").insert({
      cocina_id: enc.cocina_id, encargado_id: enc.encargado_id, canal: "whatsapp", comentario: "Recibido por WhatsApp",
    }).select("id, recibido_en, fuera_de_plazo").single();
    if (eEnv || !nuevo) return cerrar("error", `No se pudo abrir el envío: ${eEnv?.message}`);
    envio = nuevo;
  }

  const anio = new Date(new Date(envio.recibido_en).getTime() - 4 * 3600000).getUTCFullYear();
  const ruta = `${enc.cocina_id}/${anio}/${envio.id}/${randomUUID()}.${extensionDe(tipo)}`;
  const { error: eSub } = await admin.storage.from("documentos").upload(ruta, bytes, { contentType: tipo, upsert: false });
  if (eSub) return cerrar("error", `No se pudo guardar el archivo: ${eSub.message}`, { envio_id: envio.id });

  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const { data: previo } = await admin.from("documentos").select("id").eq("sha256", sha256).eq("cocina_id", enc.cocina_id).order("subido_en").limit(1).maybeSingle();
  const nombreOriginal = (medio.filename || `WhatsApp ${m.type === "image" ? "foto" : "documento"}.${extensionDe(tipo)}`).slice(0, 250);
  const { data: doc, error: eDoc } = await admin.from("documentos").insert({
    envio_id: envio.id, cocina_id: enc.cocina_id, ruta_storage: ruta, nombre_original: nombreOriginal, tipo_mime: tipo, tamano_bytes: bytes.length, sha256,
  }).select("id").single();
  if (eDoc || !doc) return cerrar("error", `No se pudo registrar el documento: ${eDoc?.message}`, { envio_id: envio.id });

  if (previo) await admin.from("alertas").insert({
    tipo: "Posible duplicado", prioridad: "alta", cocina_id: enc.cocina_id, encargado_id: enc.encargado_id, documento_id: doc.id,
    motivo: `El archivo recibido por WhatsApp es idéntico (misma huella digital) a uno recibido anteriormente.`,
    accion_recomendada: "Comparar ambos documentos antes de procesar la factura.",
  });

  const { count } = await admin.from("documentos").select("id", { count: "exact", head: true }).eq("envio_id", envio.id);
  await admin.from("envios").update({ cantidad_archivos: count ?? 1, estado_procesamiento: "en_cola" }).eq("id", envio.id);
  await admin.from("encargados").update({ ultima_actividad: new Date().toISOString() }).eq("id", enc.encargado_id);

  const aviso = [
    `Recibido, ${nombre}: archivo ${count ?? 1} del envío de hoy a las ${fmtHora(envio.recibido_en)}.`,
    previo ? "Atención: este archivo es idéntico a uno que ya había enviado; administración lo revisará." : "",
    envio.fuera_de_plazo ? "El período semanal ya cerró: quedará marcado como enviado fuera de plazo." : "",
  ].filter(Boolean).join(" ");
  await responderEntrante(admin, telefono, m.id, aviso, enc.cocina_id, enc.encargado_id);

  if (iaConfigurada()) after(() => procesarDocumento(doc.id).then(() => undefined, (e) => console.error("Lectura de documento por WhatsApp", doc.id, e)));
  return cerrar("registrado", previo ? "Documento registrado (idéntico a uno anterior)." : "Documento registrado.", { envio_id: envio.id, documento_id: doc.id });
}
