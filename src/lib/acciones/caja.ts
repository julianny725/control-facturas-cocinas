"use server";

import { revalidatePath } from "next/cache";
import { mensajeError } from "@/lib/errores";
import { tipoPorFirma } from "@/lib/archivos";
import { obtenerSesion } from "@/lib/sesion";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { crearClienteServidor } from "@/lib/supabase/server";
import { BUCKET_CAJA } from "@/lib/tipos-caja";

type R = { ok: true } | { ok: false; error: string };
const esFecha = (f: string) => /^\d{4}-\d{2}-\d{2}$/.test(f);
const SIN_SESION = { ok: false, error: "Su sesión se cerró. Entre de nuevo." } as const;

async function ejecutar(funcion: string, parametros: Record<string, unknown>): Promise<R> {
  if (!(await obtenerSesion())) return SIN_SESION;
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc(funcion, parametros);
  if (error) return { ok: false, error: mensajeError(error, "Caja chica") };
  revalidatePath("/caja-chica");
  revalidatePath("/portal");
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

/** Registra un gasto cuya foto ya subió el teléfono. Se comprueba aquí que el archivo sea de verdad una foto. */
export async function registrarGastoCaja(v: { id: string; monto: number | null; fecha: string; detalle: string; ruta: string }): Promise<R & { fotoInvalida?: boolean }> {
  if (!v.monto || v.monto <= 0) return { ok: false, error: "Escriba cuánto se gastó." };
  if (!v.detalle.trim()) return { ok: false, error: "Escriba en qué se gastó." };
  if (!esFecha(v.fecha)) return { ok: false, error: "Indique la fecha del gasto." };
  if (!(await obtenerSesion())) return SIN_SESION;
  // Con la sesión del encargado: las políticas solo le dejan leer fotos de su cocina.
  const supabase = await crearClienteServidor();
  const { data: foto, error } = await supabase.storage.from(BUCKET_CAJA).download(v.ruta);
  if (error || !foto) return { ok: false, error: "La foto no llegó completa. Intente de nuevo." };
  const tipo = tipoPorFirma(new Uint8Array(await foto.slice(0, 8).arrayBuffer()));
  if (tipo !== "image/jpeg" && tipo !== "image/png") {
    await crearClienteAdmin().storage.from(BUCKET_CAJA).remove([v.ruta]);
    return { ok: false, error: "Ese archivo no es una foto válida. Tome la foto otra vez.", fotoInvalida: true };
  }
  return ejecutar("registrar_gasto_caja", { p_id: v.id, p_monto: v.monto, p_fecha: v.fecha, p_detalle: v.detalle.trim(), p_ruta: v.ruta });
}

/** Enlace temporal (10 minutos) a la foto del recibo. RLS decide quién puede verla. */
export async function enlaceRecibo(id: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!(await obtenerSesion())) return SIN_SESION;
  const supabase = await crearClienteServidor();
  const { data: m } = await supabase.from("movimientos_caja").select("ruta_foto").eq("id", id).maybeSingle();
  if (!m?.ruta_foto) return { ok: false, error: "Foto no encontrada." };
  const { data, error } = await supabase.storage.from(BUCKET_CAJA).createSignedUrl(m.ruta_foto, 600);
  if (error || !data) return { ok: false, error: mensajeError(error, "Foto de recibo") };
  return { ok: true, url: data.signedUrl };
}
