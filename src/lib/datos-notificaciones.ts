import "server-only";
import { crearClienteServidor } from "@/lib/supabase/server";
import { obtenerSesion } from "@/lib/sesion";
import { cargarCocinas } from "@/lib/datos";
import { urlBase } from "@/lib/enlaces";
import { whatsappConfigurado, webhookConfigurado } from "@/lib/notificaciones/whatsapp";
import { correoConfigurado } from "@/lib/notificaciones/correo";
import type { AjustesNotificaciones } from "@/lib/notificaciones/enviar";

export type FilaNotificacion = {
  id: string; canal: "whatsapp" | "correo"; destinatario: string; plantilla: string; cocinaId: string | null;
  estado: "pendiente" | "enviada" | "entregada" | "fallida" | "sin_configurar"; error: string | null; creadoEn: string; enviadoEn: string | null; intentos: number;
};
export type FilaEntrante = {
  id: string; telefono: string; tipo: string; texto: string | null; estado: string; detalle: string | null; recibidoEn: string;
  cocinaId: string | null; encargado: string | null; documentoId: string | null;
};
export type EstadoCanales = {
  whatsapp: boolean; webhook: boolean; correo: boolean; cron: boolean;
  plantillaCorreccion: string | null; plantillaRecordatorio: string | null; urlWebhook: string; remitente: string | null;
};

export async function cargarNotificaciones() {
  const supabase = await crearClienteServidor();
  const sesion = await obtenerSesion();
  const [cocinas, notis, entrantes, ajustes] = await Promise.all([
    cargarCocinas(supabase),
    supabase.from("notificaciones").select("id, canal, destinatario, plantilla, cocina_id, estado, error, creado_en, enviado_en, intentos").order("creado_en", { ascending: false }).limit(150),
    supabase.from("mensajes_entrantes").select("id, telefono, tipo, texto, estado, detalle, recibido_en, cocina_id, documento_id, encargados(nombre_completo)").order("recibido_en", { ascending: false }).limit(80),
    supabase.from("configuraciones").select("valor").eq("clave", "notificaciones").maybeSingle(),
  ]);
  const v = (ajustes.data?.valor ?? {}) as Partial<AjustesNotificaciones>;
  const remitente = process.env.CORREO_REMITENTE ?? null;
  const canales: EstadoCanales = {
    whatsapp: whatsappConfigurado(), webhook: webhookConfigurado(), correo: correoConfigurado(), cron: Boolean(process.env.CRON_SECRET),
    plantillaCorreccion: process.env.WHATSAPP_PLANTILLA_CORRECCION ?? null, plantillaRecordatorio: process.env.WHATSAPP_PLANTILLA_RECORDATORIO ?? null,
    urlWebhook: `${urlBase()}/api/whatsapp`, remitente,
  };
  return {
    cocinas,
    canales,
    ajustes: { correo_destinatarios: Array.isArray(v.correo_destinatarios) ? v.correo_destinatarios : [], whatsapp_activo: !!v.whatsapp_activo, correo_activo: !!v.correo_activo },
    puedeGestionar: !!sesion?.permisos.has("configuracion.gestionar"),
    notificaciones: (notis.data ?? []).map((n): FilaNotificacion => ({
      id: n.id, canal: n.canal, destinatario: n.destinatario, plantilla: n.plantilla, cocinaId: n.cocina_id, estado: n.estado,
      error: n.error, creadoEn: n.creado_en, enviadoEn: n.enviado_en, intentos: n.intentos,
    })),
    entrantes: (entrantes.data ?? []).map((m): FilaEntrante => ({
      id: m.id, telefono: m.telefono, tipo: m.tipo, texto: m.texto, estado: m.estado, detalle: m.detalle, recibidoEn: m.recibido_en,
      cocinaId: m.cocina_id, documentoId: m.documento_id, encargado: (m.encargados as unknown as { nombre_completo: string } | null)?.nombre_completo ?? null,
    })),
  };
}
