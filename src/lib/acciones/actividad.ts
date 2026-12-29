"use server";

import { mensajeError } from "@/lib/errores";
import { crearClienteServidor } from "@/lib/supabase/server";

type R<T> = { ok: true; datos: T } | { ok: false; error: string };

/** Recalcula la cadena de hashes del historial en la base de datos. */
export async function verificarHistorial(): Promise<R<{ filas: number; rotaEn: number | null; detalle: string | null }>> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("verificar_actividad");
  if (error) return { ok: false, error: error.message.includes("verificar_actividad") ? "Falta instalar una actualización en la base de datos." : mensajeError(error, "Historial") };
  const r = (data as { filas: number; rota_en: number | null; detalle: string | null }[])[0];
  return { ok: true, datos: { filas: Number(r?.filas ?? 0), rotaEn: r?.rota_en ?? null, detalle: r?.detalle ?? null } };
}
