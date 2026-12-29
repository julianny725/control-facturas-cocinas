"use server";

import { revalidatePath } from "next/cache";
import { mensajeError } from "@/lib/errores";
import { semanaDe } from "@/lib/gastos-calculo";
import { hoyRD } from "@/lib/periodos";
import { cargarPresupuesto, revisarPresupuestos } from "@/lib/presupuesto";
import { CLAVE_PRESUPUESTO, MONTO_MAXIMO, cambiarLimites } from "@/lib/presupuesto-calculo";
import { obtenerSesion } from "@/lib/sesion";
import { crearClienteServidor } from "@/lib/supabase/server";

type R = { ok: true; alertas: number } | { ok: false; error: string };

/** Guarda los límites que cambiaron (null = quitar) y revisa de inmediato si alguna cocina ya está cerca o se pasó. */
export async function guardarPresupuesto(montos: Record<string, number | null>, avisoPct: number): Promise<R> {
  const sesion = await obtenerSesion();
  if (!sesion?.permisos.has("configuracion.gestionar")) return { ok: false, error: "No tiene permiso para cambiar los presupuestos." };
  if (!Number.isInteger(avisoPct) || avisoPct < 50 || avisoPct > 99) return { ok: false, error: "El aviso debe estar entre 50 % y 99 %." };
  if (Object.values(montos).some((m) => m !== null && !(typeof m === "number" && m > 0 && m <= MONTO_MAXIMO)))
    return { ok: false, error: "Cada límite debe ser un monto mayor que cero. Para quitarlo, deje la casilla vacía." };
  try {
    const supabase = await crearClienteServidor();
    const { data: cocinas, error: eC } = await supabase.from("cocinas").select("id").in("id", Object.keys(montos));
    if (eC) return { ok: false, error: mensajeError(eC, "Presupuesto") };
    if ((cocinas ?? []).length !== Object.keys(montos).length) return { ok: false, error: "Una de las cocinas no existe. Recargue la página." };
    const nuevo = cambiarLimites(await cargarPresupuesto(supabase), avisoPct, montos, semanaDe(hoyRD()));
    const { error } = await supabase.from("configuraciones").upsert({
      clave: CLAVE_PRESUPUESTO, valor: { aviso_pct: nuevo.avisoPct, limites: nuevo.limites }, descripcion: "Límite de gasto semanal por cocina y porcentaje de aviso.",
      actualizado_por: sesion.id, actualizado_en: new Date().toISOString(),
    });
    if (error) return { ok: false, error: mensajeError(error, "Presupuesto") };
  } catch (e) {
    return { ok: false, error: mensajeError(e as Error, "Presupuesto") };
  }
  const alertas = await revisarPresupuestos();
  revalidatePath("/presupuesto");
  revalidatePath("/alertas");
  revalidatePath("/");
  return { ok: true, alertas };
}
