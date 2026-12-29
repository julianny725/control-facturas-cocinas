"use server";

import { revalidatePath } from "next/cache";
import { mensajeError } from "@/lib/errores";
import { crearClienteServidor } from "@/lib/supabase/server";
import { CAMPOS_606, type Datos606 } from "@/lib/reporte-606";

export type Cambio606 = { origen: "factura" | "nota"; id: string; datos: Partial<Datos606> };

/** Guarda solo los campos enviados; null vuelve a lo leído de la factura. */
export async function guardar606(cambios: Cambio606[]): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!cambios.length) return { ok: true };
  const filas = cambios.map((c) => ({
    [c.origen === "factura" ? "factura_id" : "nota_id"]: c.id,
    ...Object.fromEntries(Object.entries(c.datos).filter(([k]) => (CAMPOS_606 as string[]).includes(k))),
  }));
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("guardar_datos_606", { p_filas: filas });
  if (error) return { ok: false, error: mensajeError(error.message, "Reporte 606") };
  revalidatePath("/reporte-606");
  return { ok: true };
}
