"use server";

import { mensajeError } from "@/lib/errores";
import { revalidatePath } from "next/cache";
import { crearClienteServidor } from "@/lib/supabase/server";
import { obtenerSesion } from "@/lib/sesion";
import { revisarPresupuestos } from "@/lib/presupuesto";
import { avisarAlertasAltas, enviarRecordatorios, type AjustesNotificaciones, type EstadoAviso } from "@/lib/notificaciones/enviar";
import { enviarResumenManual, prepararResumen, type CualSemana } from "@/lib/notificaciones/resumen";
import { normalizarTelefono } from "@/lib/notificaciones/telefono";
import { crearClienteAdmin } from "@/lib/supabase/admin";

type R<T> = { ok: true; datos: T } | { ok: false; error: string };
const CORREO = /^[^\s@,;<>]+@[^\s@,;<>]+\.[a-z]{2,}$/i;

export async function guardarAjustesNotificaciones(v: AjustesNotificaciones): Promise<R<null>> {
  const sesion = await obtenerSesion();
  if (!sesion?.permisos.has("configuracion.gestionar")) return { ok: false, error: "No tiene permiso para esta operación." };
  const correos = [...new Set(v.correo_destinatarios.map((c) => c.trim().toLowerCase()).filter(Boolean))];
  const malo = correos.find((c) => !CORREO.test(c));
  if (malo) return { ok: false, error: `“${malo}” no parece un correo válido.` };
  if (correos.length > 20) return { ok: false, error: "Máximo 20 destinatarios." };
  const telefonos: string[] = [];
  for (const t of v.whatsapp_administracion.filter((x) => x.trim())) {
    const n = normalizarTelefono(t);
    if (!n) return { ok: false, error: `“${t}” no parece un número de WhatsApp válido.` };
    if (!telefonos.includes(n)) telefonos.push(n);
  }
  if (telefonos.length > 10) return { ok: false, error: "Máximo 10 números de WhatsApp." };
  const supabase = await crearClienteServidor();
  const { error, count } = await supabase.from("configuraciones")
    .update({ valor: { correo_destinatarios: correos, whatsapp_activo: !!v.whatsapp_activo, correo_activo: !!v.correo_activo, resumen_semanal: !!v.resumen_semanal, whatsapp_administracion: telefonos }, actualizado_en: new Date().toISOString() }, { count: "exact" })
    .eq("clave", "notificaciones");
  if (error) return { ok: false, error: mensajeError(error, "Notificaciones") };
  if (!count) return { ok: false, error: "No tiene permiso para esta operación." };
  revalidatePath("/notificaciones");
  return { ok: true, datos: null };
}

/** Ejecuta ahora lo mismo que la tarea programada. Cada aviso se registra una sola vez, así que repetirlo no duplica. */
export async function ejecutarAvisos(): Promise<R<{ recordatorios: Record<string, number>; alertas: number; estadoAlertas: EstadoAviso }>> {
  const sesion = await obtenerSesion();
  if (!sesion?.permisos.has("configuracion.gestionar")) return { ok: false, error: "No tiene permiso para esta operación." };
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return { ok: false, error: "Falta una clave de la base de datos en el servidor. Avise a quien administra la plataforma." };
  try {
    await revisarPresupuestos();
    const [r, a] = await Promise.all([enviarRecordatorios(), avisarAlertasAltas()]);
    revalidatePath("/notificaciones");
    return { ok: true, datos: { recordatorios: r.avisos.reduce<Record<string, number>>((m, x) => ({ ...m, [x]: (m[x] ?? 0) + 1 }), {}), alertas: a.alertas, estadoAlertas: a.estado } };
  } catch (e) {
    return { ok: false, error: mensajeError(e as Error, "Avisos") };
  }
}

async function puedeResumen(): Promise<string | null> {
  const sesion = await obtenerSesion();
  if (!sesion?.permisos.has("configuracion.gestionar")) return "No tiene permiso para esta operación.";
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return "Falta una clave de la base de datos en el servidor. Avise a quien administra la plataforma.";
  return null;
}

/** Muestra el resumen con los datos reales, sin enviar ni registrar nada. */
export async function verResumen(cual: CualSemana): Promise<R<{ asunto: string; html: string; whatsapp: string }>> {
  const error = await puedeResumen();
  if (error) return { ok: false, error };
  try {
    const r = await prepararResumen(crearClienteAdmin(), cual === "terminada" ? "terminada" : "vigente");
    if (!r) return { ok: false, error: "Todavía no hay ninguna semana terminada." };
    return { ok: true, datos: { asunto: r.mensaje.asunto, html: r.mensaje.html, whatsapp: r.mensaje.whatsapp } };
  } catch (e) {
    return { ok: false, error: mensajeError(e as Error, "Resumen semanal") };
  }
}

/** Envía ahora el resumen a administración por los canales conectados y activados. */
export async function enviarResumenAhora(cual: CualSemana): Promise<R<{ enviados: number; fallidos: number }>> {
  const error = await puedeResumen();
  if (error) return { ok: false, error };
  try {
    const r = await enviarResumenManual(cual === "terminada" ? "terminada" : "vigente");
    revalidatePath("/notificaciones");
    return typeof r === "string" ? { ok: false, error: r } : { ok: true, datos: { enviados: r.filter((x) => x === "enviada").length, fallidos: r.filter((x) => x !== "enviada").length } };
  } catch (e) {
    return { ok: false, error: mensajeError(e as Error, "Resumen semanal") };
  }
}
