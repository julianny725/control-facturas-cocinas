"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { tipoPorFirma } from "@/lib/archivos";
import { revisarCajas } from "@/lib/avisos-caja";
import { mensajeError } from "@/lib/errores";
import { obtenerSesion } from "@/lib/sesion";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { crearClienteServidor } from "@/lib/supabase/server";
import { BUCKET_CAJA } from "@/lib/tipos-caja";

type R = { ok: true } | { ok: false; error: string };
const esFecha = (f: string) => /^\d{4}-\d{2}-\d{2}$/.test(f);

async function ejecutar(funcion: string, parametros: Record<string, unknown>): Promise<R> {
  if (!(await obtenerSesion())) return { ok: false, error: "Su sesión se cerró. Entre de nuevo." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc(funcion, parametros);
  if (error) return { ok: false, error: mensajeError(error, "Caja chica") };
  after(revisarCajas);
  revalidatePath("/caja-chica");
  return { ok: true };
}

export async function moverCaja(v: { cocinaId: string; tipo: "entrega" | "retiro"; monto: number | null; fecha: string; detalle: string }): Promise<R> {
  if (!v.monto || v.monto <= 0) return { ok: false, error: "Escriba el monto." };
  if (!esFecha(v.fecha)) return { ok: false, error: "Indique la fecha." };
  return ejecutar("mover_caja", { p_cocina: v.cocinaId, p_tipo: v.tipo, p_monto: v.monto, p_fecha: v.fecha, p_detalle: v.detalle.trim() || null });
}

/** Fondo de la caja y con cuánto dinero avisa. */
export async function configurarCaja(cocinaId: string, fondo: number | null, aviso: number | null): Promise<R> {
  if (!fondo || fondo <= 0) return { ok: false, error: "Escriba el monto del fondo." };
  if (aviso === null || aviso < 0) return { ok: false, error: "Escriba con cuánto dinero quiere que le avise." };
  return ejecutar("configurar_caja", { p_cocina: cocinaId, p_fondo: fondo, p_aviso: aviso });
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

/** Guarda el conteo del encargado. La foto ya la subió el teléfono: aquí se comprueba que de verdad sea una foto. */
export async function enviarCierre(v: { id: string; contado: number | null; ruta: string | null; nota: string }): Promise<R & { fotoInvalida?: boolean }> {
  if (v.contado === null || v.contado < 0) return { ok: false, error: "Escriba cuánto efectivo contó." };
  if (!(await obtenerSesion())) return { ok: false, error: "Su sesión se cerró. Entre de nuevo." };
  if (v.ruta) {
    // Con la sesión del encargado: las políticas solo le dejan leer fotos de su cocina.
    const supabase = await crearClienteServidor();
    const { data: foto, error } = await supabase.storage.from(BUCKET_CAJA).download(v.ruta);
    if (error || !foto) return { ok: false, error: "La foto no llegó completa. Intente de nuevo." };
    const tipo = tipoPorFirma(new Uint8Array(await foto.slice(0, 8).arrayBuffer()));
    if (tipo !== "image/jpeg" && tipo !== "image/png") {
      await crearClienteAdmin().storage.from(BUCKET_CAJA).remove([v.ruta]);
      return { ok: false, error: "Ese archivo no es una foto válida. Tome la foto otra vez.", fotoInvalida: true };
    }
  }
  const r = await ejecutar("enviar_cierre_caja", { p_id: v.id, p_contado: v.contado, p_ruta: v.ruta, p_nota: v.nota.trim() || null });
  if (r.ok) revalidatePath("/portal");
  return r;
}

export async function revisarCierre(id: string, esperado: number, ajustar: boolean, nota: string): Promise<R> {
  return ejecutar("revisar_cierre_caja", { p_id: id, p_esperado: esperado, p_ajustar: ajustar, p_nota: nota.trim() || null });
}

/** Enlace temporal (10 minutos) a la foto del efectivo. RLS decide quién puede verla. */
export async function enlaceFotoCierre(id: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!(await obtenerSesion())) return { ok: false, error: "Su sesión se cerró. Entre de nuevo." };
  const supabase = await crearClienteServidor();
  const { data: c } = await supabase.from("cierres_caja").select("ruta_foto").eq("id", id).maybeSingle();
  if (!c?.ruta_foto) return { ok: false, error: "Foto no encontrada." };
  const { data, error } = await supabase.storage.from(BUCKET_CAJA).createSignedUrl(c.ruta_foto, 600);
  if (error || !data) return { ok: false, error: mensajeError(error, "Foto del cierre") };
  return { ok: true, url: data.signedUrl };
}
