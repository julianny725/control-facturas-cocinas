"use server";

import Anthropic from "@anthropic-ai/sdk";
import { obtenerSesion } from "@/lib/sesion";
import { responder, type Respuesta, type Turno } from "@/lib/asistente/asistente";

type R<T> = { ok: true; datos: T } | { ok: false; error: string };

export async function preguntarAsistente(historial: Turno[]): Promise<R<Respuesta>> {
  const sesion = await obtenerSesion();
  if (!sesion?.permisos.has("asistente.usar")) return { ok: false, error: "No tiene permiso para usar el asistente." };
  if (!historial.length || historial.at(-1)?.rol !== "usuario" || !historial.at(-1)!.texto.trim()) return { ok: false, error: "Escriba su pregunta." };
  try {
    return { ok: true, datos: await responder(historial) };
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return { ok: false, error: "La clave de Claude no es válida o no tiene acceso. Revise ANTHROPIC_API_KEY en el servidor." };
    if (e instanceof Anthropic.RateLimitError) return { ok: false, error: "El servicio de IA está ocupado. Intente en un minuto." };
    if (e instanceof Anthropic.APIError) return { ok: false, error: `El servicio de IA respondió con un error (${e.status ?? "sin código"}). Intente de nuevo.` };
    return { ok: false, error: (e as Error).message };
  }
}
