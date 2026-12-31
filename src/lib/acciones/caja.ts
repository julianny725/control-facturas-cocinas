"use server";

import { revalidatePath } from "next/cache";
import { mensajeError } from "@/lib/errores";
import { obtenerSesion } from "@/lib/sesion";
import { crearClienteServidor } from "@/lib/supabase/server";

type R = { ok: true } | { ok: false; error: string };
const esFecha = (f: string) => /^\d{4}-\d{2}-\d{2}$/.test(f);

async function ejecutar(funcion: string, parametros: Record<string, unknown>): Promise<R> {
  if (!(await obtenerSesion())) return { ok: false, error: "Su sesión se cerró. Entre de nuevo." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc(funcion, parametros);
  if (error) return { ok: false, error: mensajeError(error, "Caja chica") };
  revalidatePath("/caja-chica");
  return { ok: true };
}

export async function moverCaja(v: { cocinaId: string; tipo: "entrega" | "retiro"; monto: number | null; fecha: string; detalle: string }): Promise<R> {
  if (!v.monto || v.monto <= 0) return { ok: false, error: "Escriba el monto." };
  if (!esFecha(v.fecha)) return { ok: false, error: "Indique la fecha." };
  return ejecutar("mover_caja", { p_cocina: v.cocinaId, p_tipo: v.tipo, p_monto: v.monto, p_fecha: v.fecha, p_detalle: v.detalle.trim() || null });
}

export async function fijarFondo(cocinaId: string, fondo: number | null): Promise<R> {
  if (!fondo || fondo <= 0) return { ok: false, error: "Escriba el monto del fondo." };
  return ejecutar("fijar_fondo_caja", { p_cocina: cocinaId, p_fondo: fondo });
}

export async function anularMovimientoCaja(id: string, motivo: string): Promise<R> {
  if (!motivo.trim()) return { ok: false, error: "Escriba el motivo." };
  return ejecutar("anular_movimiento_caja", { p_id: id, p_motivo: motivo.trim() });
}

/** Pasa una factura de caja chica a suplidores, o al revés. */
export async function cambiarDestino(documentoId: string, facturaId: string, destino: "caja_chica" | "suplidor"): Promise<R> {
  const r = await ejecutar("cambiar_destino_documento", { p_documento: documentoId, p_destino: destino });
  if (r.ok) { revalidatePath(`/facturas/${facturaId}`); revalidatePath("/cuentas-por-pagar"); revalidatePath("/calendario-pagos"); }
  return r;
}
