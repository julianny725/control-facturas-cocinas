"use server";

import { mensajeError } from "@/lib/errores";
import Anthropic from "@anthropic-ai/sdk";
import { obtenerSesion } from "@/lib/sesion";
import { fallaDeCuenta } from "@/lib/ia/fallas";
import { MODELO_ASISTENTE, responder, type Respuesta, type Turno } from "@/lib/asistente/asistente";

type R<T> = { ok: true; datos: T } | { ok: false; error: string };

export async function preguntarAsistente(historial: Turno[]): Promise<R<Respuesta>> {
  const sesion = await obtenerSesion();
  if (!sesion?.permisos.has("asistente.usar")) return { ok: false, error: "No tiene permiso para usar el asistente." };
  if (!historial.length || historial.at(-1)?.rol !== "usuario" || !historial.at(-1)!.texto.trim()) return { ok: false, error: "Escriba su pregunta." };
  try {
    return { ok: true, datos: await responder(historial) };
  } catch (e) {
    const cuenta = fallaDeCuenta(e, MODELO_ASISTENTE);
    if (cuenta) return { ok: false, error: cuenta };
    if (e instanceof Anthropic.RateLimitError) return { ok: false, error: "El servicio de IA está ocupado. Intente en un minuto." };
    if (e instanceof Anthropic.APIError) return { ok: false, error: `El servicio de IA respondió con un error (${e.status ?? "sin código"}). Intente de nuevo.` };
    return { ok: false, error: mensajeError(e as Error, "Asistente") };
  }
}
