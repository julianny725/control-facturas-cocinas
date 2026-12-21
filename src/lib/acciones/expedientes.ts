"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { crearClienteServidor } from "@/lib/supabase/server";
import { obtenerSesion } from "@/lib/sesion";
import { generarYGuardar, type TipoGuardado } from "@/lib/expedientes/generar";
import { avisarCierre } from "@/lib/notificaciones/enviar";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIPOS: TipoGuardado[] = ["completo", "aprobadas", "observadas", "resumen", "excel"];
const limpiar = (m: string) => (m.includes("row-level security") ? "No tiene permiso para esta operación." : m);

export type ResultadoArchivo = { nombre: string; ok: boolean; error?: string; paginas?: number | null; tamano?: number };

/** Genera y guarda un expediente de una semana (por cocina o consolidado). */
export async function generarExpediente(periodoId: string, cocinaId: string | null, tipo: TipoGuardado): Promise<{ ok: true; paginas: number | null; tamano: number } | { ok: false; error: string }> {
  if (!UUID.test(periodoId) || (cocinaId !== null && !UUID.test(cocinaId)) || !TIPOS.includes(tipo)) return { ok: false, error: "Datos no válidos." };
  const sesion = await obtenerSesion();
  if (!sesion?.permisos.has("expedientes.generar")) return { ok: false, error: "No tiene permiso para generar expedientes." };
  const supabase = await crearClienteServidor();
  try {
    const r = await generarYGuardar(supabase, sesion.nombre, periodoId, cocinaId, tipo);
    revalidatePath("/cortes"); revalidatePath("/expedientes");
    return { ok: true, paginas: r.paginas, tamano: r.tamano };
  } catch (e) {
    return { ok: false, error: limpiar((e as Error).message) };
  }
}

/**
 * CERRAR SEMANA Y GENERAR EXPEDIENTE.
 * 1) Cierra la semana en la base de datos (con pendientes exige justificación).
 * 2) Genera y guarda: expediente completo de cada cocina con documentos, resumen ejecutivo consolidado y Excel consolidado.
 * Cada archivo informa su resultado real; si uno falla, la semana queda cerrada y se puede volver a generar desde la misma pantalla.
 */
export async function cerrarSemana(periodoId: string, justificacion: string): Promise<{ ok: true; pendientes: number; archivos: ResultadoArchivo[] } | { ok: false; error: string }> {
  if (!UUID.test(periodoId)) return { ok: false, error: "Semana no válida." };
  const sesion = await obtenerSesion();
  if (!sesion?.permisos.has("periodos.gestionar")) return { ok: false, error: "No tiene permiso para cerrar semanas." };
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("cerrar_periodo", { p_periodo: periodoId, p_justificacion: justificacion.trim() || null });
  if (error) return { ok: false, error: limpiar(error.message) };
  const pendientes = Number((data as { pendientes: number }).pendientes ?? 0);

  const archivos: ResultadoArchivo[] = [];
  if (sesion.permisos.has("expedientes.generar")) {
    const { data: res } = await supabase.rpc("resumen_periodo", { p_periodo: periodoId });
    const { data: cocinas } = await supabase.from("cocinas").select("id, nombre").eq("activa", true).order("codigo");
    const conDocs = new Set(((res as { cocinas: { cocina_id: string; documentos: number }[] } | null)?.cocinas ?? []).filter((c) => Number(c.documentos) > 0).map((c) => c.cocina_id));
    const tareas: [string, string | null, TipoGuardado][] = [
      ...(cocinas ?? []).filter((c) => conDocs.has(c.id)).map((c): [string, string | null, TipoGuardado] => [`Expediente completo · ${c.nombre}`, c.id, "completo"]),
      ["Resumen ejecutivo consolidado", null, "resumen"],
      ["Excel de gastos consolidado", null, "excel"],
    ];
    for (const [nombre, cocinaId, tipo] of tareas) {
      try {
        const r = await generarYGuardar(supabase, sesion.nombre, periodoId, cocinaId, tipo, true);
        archivos.push({ nombre, ok: true, paginas: r.paginas, tamano: r.tamano });
      } catch (e) {
        archivos.push({ nombre, ok: false, error: limpiar((e as Error).message) });
      }
    }
  }
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) after(() => avisarCierre(periodoId).then(() => undefined, (e) => console.error("Aviso de cierre", periodoId, e)));
  revalidatePath("/cortes"); revalidatePath("/expedientes"); revalidatePath("/");
  return { ok: true, pendientes, archivos };
}
