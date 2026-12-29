import "server-only";
import { createHash } from "node:crypto";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { urlBase } from "@/lib/enlaces";
import { fmtFecha, fmtHora } from "@/lib/formato";
import { normalizarTelefono } from "./telefono";
import { enviarPlantilla, enviarTexto, whatsappConfigurado, type ResultadoEnvio } from "./whatsapp";
import { correoConfigurado, enviarCorreo, htmlCorreo } from "./correo";

type Admin = ReturnType<typeof crearClienteAdmin>;
type Canal = "whatsapp" | "correo";

export type AjustesNotificaciones = { correo_destinatarios: string[]; whatsapp_activo: boolean; correo_activo: boolean;
  /** Resumen semanal para administración: activado salvo que se apague. */
  resumen_semanal: boolean;
  /** Números de WhatsApp de administración que reciben el resumen (solo dígitos, con código de país). */
  whatsapp_administracion: string[] };

export function ajustesDesde(valor: unknown): AjustesNotificaciones {
  const v = (valor ?? {}) as Partial<AjustesNotificaciones>;
  return {
    correo_destinatarios: Array.isArray(v.correo_destinatarios) ? v.correo_destinatarios : [], whatsapp_activo: !!v.whatsapp_activo, correo_activo: !!v.correo_activo,
    resumen_semanal: v.resumen_semanal !== false, whatsapp_administracion: Array.isArray(v.whatsapp_administracion) ? v.whatsapp_administracion : [],
  };
}

export async function leerAjustes(admin: Admin): Promise<AjustesNotificaciones> {
  const { data } = await admin.from("configuraciones").select("valor").eq("clave", "notificaciones").maybeSingle();
  return ajustesDesde(data?.valor);
}

/** Plantillas de WhatsApp aprobadas en Meta (nombres configurables). Sin plantilla, el aviso queda "sin configurar". */
export const PLANTILLAS = {
  correccion: () => process.env.WHATSAPP_PLANTILLA_CORRECCION,
  recordatorio: () => process.env.WHATSAPP_PLANTILLA_RECORDATORIO,
  cierre: () => process.env.WHATSAPP_PLANTILLA_CIERRE,
  resumen: () => process.env.WHATSAPP_PLANTILLA_RESUMEN,
};
const IDIOMA = () => process.env.WHATSAPP_PLANTILLA_IDIOMA || "es";

type Aviso = {
  canal: Canal;
  destinatario: string;
  plantilla: string;
  cocinaId?: string | null;
  encargadoId?: string | null;
  entidad?: string | null;
  entidadId?: string | null;
  contenido: Record<string, unknown>;
  /** Devuelve el motivo si el canal no puede usarse ahora; si no, envía. */
  enviar: () => Promise<ResultadoEnvio> | string;
};

export type EstadoAviso = "enviada" | "fallida" | "sin_configurar" | "omitida";

/**
 * Registra el aviso y lo envía. Nunca marca "enviada" sin el identificador que devuelve el proveedor.
 * Un aviso con entidad se envía una sola vez; si antes falló, se reintenta sobre la misma fila.
 */
export async function notificar(admin: Admin, a: Aviso): Promise<EstadoAviso> {
  let fila: { id: string; estado: string; intentos: number; actualizado_en?: string } | null = null;
  if (a.entidadId) {
    const { data } = await admin.from("notificaciones").select("id, estado, intentos, actualizado_en")
      .eq("plantilla", a.plantilla).eq("entidad", a.entidad ?? "").eq("entidad_id", a.entidadId).eq("destinatario", a.destinatario).maybeSingle();
    fila = data;
    if (fila && ["enviada", "entregada"].includes(fila.estado)) return "omitida";
    // "pendiente" reciente = otro proceso lo está enviando; si lleva más de 10 minutos, se interrumpió y se reintenta.
    if (fila?.estado === "pendiente" && Date.now() - new Date(fila.actualizado_en ?? 0).getTime() < 600000) return "omitida";
    if (fila && fila.intentos >= 5) return "omitida";
  }
  if (!fila) {
    const { data, error } = await admin.from("notificaciones").insert({
      canal: a.canal, destinatario: a.destinatario, plantilla: a.plantilla, cocina_id: a.cocinaId ?? null, encargado_id: a.encargadoId ?? null,
      entidad: a.entidad ?? null, entidad_id: a.entidadId ?? null, contenido: a.contenido, estado: "pendiente",
    }).select("id, estado, intentos").single();
    if (error) {
      if (error.code === "23505") return "omitida"; // otro proceso lo registró al mismo tiempo
      throw new Error(`No se pudo registrar la notificación: ${error.message}`);
    }
    fila = data;
  } else {
    await admin.from("notificaciones").update({ estado: "pendiente", actualizado_en: new Date().toISOString() }).eq("id", fila.id);
  }

  const r = a.enviar();
  const ahora = new Date().toISOString();
  if (typeof r === "string") {
    await admin.from("notificaciones").update({ estado: "sin_configurar", error: r, actualizado_en: ahora }).eq("id", fila.id);
    return "sin_configurar";
  }
  const res = await r;
  if (res.ok) {
    await admin.from("notificaciones").update({ estado: "enviada", id_mensaje_proveedor: res.id, error: null, enviado_en: ahora, intentos: fila.intentos + 1, actualizado_en: ahora }).eq("id", fila.id);
    return "enviada";
  }
  await admin.from("notificaciones").update({ estado: "fallida", error: res.error, intentos: fila.intentos + (res.reintentar ? 1 : 5), actualizado_en: ahora }).eq("id", fila.id);
  return "fallida";
}

/** ¿El encargado escribió por WhatsApp en las últimas 23 horas? Entonces Meta permite texto libre. */
async function ventanaAbierta(admin: Admin, telefono: string) {
  const desde = new Date(Date.now() - 23 * 3600000).toISOString();
  const { count } = await admin.from("mensajes_entrantes").select("id", { count: "exact", head: true }).eq("telefono", telefono).gte("recibido_en", desde);
  return (count ?? 0) > 0;
}

export function porWhatsApp(admin: Admin, ajustes: AjustesNotificaciones, telefono: string, plantilla: string | undefined, parametros: string[], textoLibre: string) {
  return (): Promise<ResultadoEnvio> | string => {
    if (!whatsappConfigurado()) return "Falta conectar WhatsApp Business.";
    if (!ajustes.whatsapp_activo) return "WhatsApp está desactivado en Configuración › Notificaciones.";
    return ventanaAbierta(admin, telefono).then((abierta) => {
      if (abierta) return enviarTexto(telefono, textoLibre);
      if (!plantilla) return { ok: false as const, error: "Falta la plantilla aprobada por Meta para este aviso (ese número no ha escrito a la plataforma en 24 horas).", reintentar: false };
      return enviarPlantilla(telefono, { nombre: plantilla, idioma: IDIOMA(), parametros });
    });
  };
}

export function porCorreo(ajustes: AjustesNotificaciones, para: string[], asunto: string, html: string, texto: string, clave: string) {
  return (): Promise<ResultadoEnvio> | string => {
    if (!correoConfigurado()) return "Falta conectar el correo de la plataforma.";
    if (!ajustes.correo_activo) return "El correo está desactivado en Configuración › Notificaciones.";
    if (!para.length) return "No hay destinatarios de correo configurados.";
    return enviarCorreo(para, asunto, html, texto, clave);
  };
}

export const huella = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 32);

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------

/** Administración pidió una nueva foto o corrección: se avisa al encargado por WhatsApp y, si tiene, por correo. */
export async function avisarCorreccion(observacionId: string) {
  const admin = crearClienteAdmin();
  const { data: o } = await admin.from("observaciones")
    .select("id, texto, cocina_id, encargado_id, encargados(nombre_completo, whatsapp, telefono, correo), cocinas(nombre)")
    .eq("id", observacionId).maybeSingle();
  if (!o) return [];
  const enc = o.encargados as unknown as { nombre_completo: string; whatsapp: string | null; telefono: string | null; correo: string | null };
  const cocina = (o.cocinas as unknown as { nombre: string }).nombre;
  const ajustes = await leerAjustes(admin);
  const nombre = enc.nombre_completo.split(" ")[0];
  const texto = `Hola ${nombre}, administración necesita una corrección en una factura de ${cocina}: “${o.texto}”. Entre a su portal o responda a este chat con la foto nueva.`;
  const resultados: EstadoAviso[] = [];
  const tel = normalizarTelefono(enc.whatsapp ?? enc.telefono);
  if (tel) resultados.push(await notificar(admin, {
    canal: "whatsapp", destinatario: tel, plantilla: "correccion", cocinaId: o.cocina_id, encargadoId: o.encargado_id,
    entidad: "observacion", entidadId: o.id, contenido: { texto, motivo: o.texto },
    enviar: porWhatsApp(admin, ajustes, tel, PLANTILLAS.correccion(), [nombre, cocina, o.texto.slice(0, 900)], texto),
  }));
  if (enc.correo) resultados.push(await notificar(admin, {
    canal: "correo", destinatario: enc.correo, plantilla: "correccion", cocinaId: o.cocina_id, encargadoId: o.encargado_id,
    entidad: "observacion", entidadId: o.id, contenido: { asunto: `Corrección solicitada · ${cocina}`, motivo: o.texto },
    enviar: porCorreo(ajustes, [enc.correo], `Corrección solicitada · ${cocina}`,
      htmlCorreo("Se necesita una corrección", [`Hola ${nombre}:`, `Administración revisó una factura de ${cocina} y pide lo siguiente:`, o.texto, "Entre a su portal para subir la foto nueva."],
        [], { texto: "Abrir mi portal", url: `${urlBase()}/portal` }),
      `${texto}\n${urlBase()}/portal`, `correccion-${o.id}`),
  }));
  return resultados;
}

/** Recordatorio a los encargados cuya cocina no ha enviado nada en el período, cuando faltan menos de `horas` para el cierre. */
export async function enviarRecordatorios(horas = 24) {
  const admin = crearClienteAdmin();
  const { data: p, error } = await admin.rpc("periodo_actual", {});
  if (error || !p) throw new Error(`No se pudo leer el período: ${error?.message}`);
  const periodo = p as { id: string; cierre: string; estado: string };
  const falta = new Date(periodo.cierre).getTime() - Date.now();
  if (periodo.estado === "cerrado" || falta <= 0 || falta > horas * 3600000) return { periodo: periodo.id, avisos: [] as EstadoAviso[] };

  const [{ data: encargados }, { data: envios }] = await Promise.all([
    admin.from("encargados").select("id, cocina_id, nombre_completo, whatsapp, telefono, correo, cocinas(nombre)").eq("estado_acceso", "activo"),
    admin.from("envios").select("cocina_id").eq("periodo_id", periodo.id).gt("cantidad_archivos", 0),
  ]);
  const conEnvio = new Set((envios ?? []).map((e) => e.cocina_id));
  const ajustes = await leerAjustes(admin);
  const cierre = `${fmtFecha(periodo.cierre)} a las ${fmtHora(periodo.cierre)}`;
  const avisos: EstadoAviso[] = [];
  for (const e of encargados ?? []) {
    if (conEnvio.has(e.cocina_id)) continue;
    const cocina = (e.cocinas as unknown as { nombre: string }).nombre;
    const nombre = e.nombre_completo.split(" ")[0];
    const texto = `Hola ${nombre}, aún no hemos recibido las facturas de ${cocina} de esta semana. El cierre es el ${cierre}. Puede enviarlas por su portal o como fotos a este chat.`;
    const tel = normalizarTelefono(e.whatsapp ?? e.telefono);
    if (tel) avisos.push(await notificar(admin, {
      canal: "whatsapp", destinatario: tel, plantilla: "recordatorio", cocinaId: e.cocina_id, encargadoId: e.id,
      entidad: "periodo", entidadId: periodo.id, contenido: { texto, cierre: periodo.cierre },
      enviar: porWhatsApp(admin, ajustes, tel, PLANTILLAS.recordatorio(), [nombre, cocina, cierre], texto),
    }));
    if (e.correo) avisos.push(await notificar(admin, {
      canal: "correo", destinatario: e.correo, plantilla: "recordatorio", cocinaId: e.cocina_id, encargadoId: e.id,
      entidad: "periodo", entidadId: periodo.id, contenido: { cierre: periodo.cierre },
      enviar: porCorreo(ajustes, [e.correo], `Recordatorio: facturas de ${cocina}`,
        htmlCorreo("Faltan sus facturas de la semana", [`Hola ${nombre}:`, `Aún no hemos recibido las facturas de ${cocina}. El cierre es el ${cierre}.`],
          [], { texto: "Enviar facturas", url: `${urlBase()}/portal` }),
        `${texto}\n${urlBase()}/portal`, `recordatorio-${periodo.id}-${e.id}`),
    }));
  }
  return { periodo: periodo.id, avisos };
}

/** Resumen por correo de las alertas de prioridad alta nuevas que aún no se han avisado. */
export async function avisarAlertasAltas() {
  const admin = crearClienteAdmin();
  const ajustes = await leerAjustes(admin);
  const desde = new Date(Date.now() - 3 * 86400000).toISOString();
  const [{ data: alertas }, { data: previas }] = await Promise.all([
    admin.from("alertas").select("id, tipo, motivo, creado_en, cocinas(nombre)").eq("prioridad", "alta").eq("estado", "nueva").gte("creado_en", desde).order("creado_en"),
    admin.from("notificaciones").select("contenido, estado").eq("plantilla", "alertas_altas").gte("creado_en", desde),
  ]);
  // Una alerta ya incluida en un resumen enviado no se repite. Si faltaban credenciales, se vuelve a intentar.
  const avisadas = new Set((previas ?? []).filter((n) => ["enviada", "entregada", "pendiente"].includes(n.estado))
    .flatMap((n) => ((n.contenido as { alertas?: string[] })?.alertas ?? [])));
  const nuevas = (alertas ?? []).filter((a) => !avisadas.has(a.id));
  if (!nuevas.length) return { alertas: 0, estado: "omitida" as EstadoAviso };
  const ids = nuevas.map((a) => a.id);
  const para = ajustes.correo_destinatarios;
  const filas: [string, string][] = nuevas.slice(0, 25).map((a) => [`${(a.cocinas as unknown as { nombre: string } | null)?.nombre ?? "General"} · ${a.tipo}`, a.motivo]);
  const asunto = `${nuevas.length} alerta${nuevas.length === 1 ? "" : "s"} de prioridad alta`;
  const estado = await notificar(admin, {
    canal: "correo", destinatario: para.join(", ") || "(sin destinatarios)", plantilla: "alertas_altas",
    entidad: "alertas", entidadId: huella(ids.join(",")), contenido: { asunto, alertas: ids },
    enviar: porCorreo(ajustes, para, asunto,
      htmlCorreo(asunto, ["Estas alertas necesitan revisión. La plataforma solo recomienda: la decisión final es de administración."], filas,
        { texto: "Abrir el centro de alertas", url: `${urlBase()}/alertas` }),
      `${asunto}\n\n${filas.map(([a, b]) => `- ${a}: ${b}`).join("\n")}\n\n${urlBase()}/alertas`, `alertas-${huella(ids.join(","))}`),
  });
  return { alertas: nuevas.length, estado };
}

/** Respuesta inmediata al encargado que mandó fotos por WhatsApp (siempre dentro de la ventana de 24 horas). */
export async function responderEntrante(admin: Admin, telefono: string, mensajeId: string, texto: string, cocinaId: string | null, encargadoId: string | null) {
  return notificar(admin, {
    canal: "whatsapp", destinatario: telefono, plantilla: "acuse_recibo", cocinaId, encargadoId,
    entidad: "mensaje_entrante", entidadId: mensajeId, contenido: { texto },
    enviar: () => (whatsappConfigurado() ? enviarTexto(telefono, texto, mensajeId) : "Faltan las credenciales de WhatsApp Business."),
  });
}

/** Cierre semanal: resumen por correo a administración y aviso a los encargados por WhatsApp (plantilla aprobada) o correo. */
export async function avisarCierre(periodoId: string) {
  const admin = crearClienteAdmin();
  const ajustes = await leerAjustes(admin);
  const { data: p } = await admin.from("periodos_semanales").select("id, apertura, cierre, estado, cierre_con_pendientes, justificacion_cierre").eq("id", periodoId).maybeSingle();
  if (!p || p.estado !== "cerrado") return { avisos: [] as EstadoAviso[] };
  const semana = `del ${fmtFecha(p.apertura)} al ${fmtFecha(p.cierre)}`;
  const [{ data: facturas }, { data: envios }, { data: encargados }, { data: cocinas }] = await Promise.all([
    admin.from("facturas").select("cocina_id, estado").eq("periodo_id", periodoId),
    admin.from("envios").select("cocina_id, encargado_id").eq("periodo_id", periodoId).gt("cantidad_archivos", 0),
    admin.from("encargados").select("id, cocina_id, nombre_completo, whatsapp, telefono, correo").eq("estado_acceso", "activo"),
    admin.from("cocinas").select("id, nombre").eq("activa", true).order("codigo"),
  ]);
  const avisos: EstadoAviso[] = [];
  const filas: [string, string][] = (cocinas ?? []).map((c) => {
    const f = (facturas ?? []).filter((x) => x.cocina_id === c.id);
    const ap = f.filter((x) => x.estado === "aprobada").length;
    return [c.nombre, `${f.length} factura(s): ${ap} aprobada(s), ${f.length - ap} sin aprobar · ${(envios ?? []).filter((e) => e.cocina_id === c.id).length} envío(s)`];
  });
  const asunto = `Semana ${semana} cerrada`;
  const extra = p.cierre_con_pendientes ? [`Se cerró con pendientes por autorización administrativa: ${p.justificacion_cierre ?? ""}`] : ["Se cerró sin documentos pendientes."];
  avisos.push(await notificar(admin, {
    canal: "correo", destinatario: ajustes.correo_destinatarios.join(", ") || "(sin destinatarios)", plantilla: "cierre_semanal", entidad: "periodo", entidadId: periodoId,
    contenido: { asunto },
    enviar: porCorreo(ajustes, ajustes.correo_destinatarios, asunto,
      htmlCorreo(asunto, ["Los expedientes de la semana están disponibles en la plataforma.", ...extra], filas, { texto: "Ver expedientes", url: `${urlBase()}/cortes?semana=${periodoId}` }),
      `${asunto}\n${extra.join("\n")}\n\n${filas.map(([a, b]) => `- ${a}: ${b}`).join("\n")}\n\n${urlBase()}/cortes?semana=${periodoId}`, `cierre-${periodoId}`),
  }));
  const nombreCocina = new Map((cocinas ?? []).map((c) => [c.id, c.nombre]));
  for (const e of encargados ?? []) {
    const cocina = nombreCocina.get(e.cocina_id) ?? "su cocina";
    const nombre = e.nombre_completo.split(" ")[0];
    const n = (envios ?? []).filter((x) => x.encargado_id === e.id).length;
    const texto = `Hola ${nombre}, la semana ${semana} de ${cocina} quedó cerrada. ${n ? `Recibimos ${n} envío(s) suyos.` : "No recibimos envíos suyos en esa semana."} Lo que envíe ahora cuenta para la semana nueva.`;
    const tel = normalizarTelefono(e.whatsapp ?? e.telefono);
    if (tel) avisos.push(await notificar(admin, {
      canal: "whatsapp", destinatario: tel, plantilla: "cierre_semanal", cocinaId: e.cocina_id, encargadoId: e.id, entidad: "periodo", entidadId: periodoId, contenido: { texto },
      enviar: porWhatsApp(admin, ajustes, tel, PLANTILLAS.cierre(), [nombre, semana, cocina, String(n)], texto),
    }));
    else if (e.correo) avisos.push(await notificar(admin, {
      canal: "correo", destinatario: e.correo, plantilla: "cierre_semanal", cocinaId: e.cocina_id, encargadoId: e.id, entidad: "periodo", entidadId: periodoId, contenido: { texto },
      enviar: porCorreo(ajustes, [e.correo], `Cierre de la semana ${semana}`, htmlCorreo("Semana cerrada", [texto], [], { texto: "Abrir mi portal", url: `${urlBase()}/portal` }), texto, `cierre-${periodoId}-${e.id}`),
    }));
  }
  return { avisos };
}
