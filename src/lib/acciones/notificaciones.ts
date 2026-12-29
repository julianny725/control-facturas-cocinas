"use server";

import { mensajeError } from "@/lib/errores";
import { revalidatePath } from "next/cache";
import { crearClienteServidor } from "@/lib/supabase/server";
import { obtenerSesion } from "@/lib/sesion";
import { revisarPresupuestos } from "@/lib/presupuesto";
import { avisarAlertasAltas, enviarRecordatorios, type EstadoAviso } from "@/lib/notificaciones/enviar";

type R<T> = { ok: true; datos: T } | { ok: false; error: string };
const CORREO = /^[^\s@,;<>]+@[^\s@,;<>]+\.[a-z]{2,}$/i;

export async function guardarAjustesNotificaciones(v: { correo_destinatarios: string[]; whatsapp_activo: boolean; correo_activo: boolean }): Promise<R<null>> {
  const sesion = await obtenerSesion();
  if (!sesion?.permisos.has("configuracion.gestionar")) return { ok: false, error: "No tiene permiso para esta operación." };
  const correos = [...new Set(v.correo_destinatarios.map((c) => c.trim().toLowerCase()).filter(Boolean))];
  const malo = correos.find((c) => !CORREO.test(c));
  if (malo) return { ok: false, error: `“${malo}” no parece un correo válido.` };
  if (correos.length > 20) return { ok: false, error: "Máximo 20 destinatarios." };
  const supabase = await crearClienteServidor();
  const { error, count } = await supabase.from("configuraciones")
    .update({ valor: { correo_destinatarios: correos, whatsapp_activo: !!v.whatsapp_activo, correo_activo: !!v.correo_activo }, actualizado_en: new Date().toISOString() }, { count: "exact" })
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
