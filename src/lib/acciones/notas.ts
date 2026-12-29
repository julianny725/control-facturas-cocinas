"use server";

import { mensajeError } from "@/lib/errores";
import { revalidatePath } from "next/cache";
import { crearClienteServidor } from "@/lib/supabase/server";

type R = { ok: true } | { ok: false; error: string };
const TIPOS = ["nota_credito", "devolucion", "anulacion", "ajuste"];
const limpiar = (m: string) => (mensajeError(m, "Nota de crédito"));

export async function registrarNota(v: { facturaId: string; tipo: string; ncf: string; ncfModificado: string; fecha: string; monto: number; motivo: string }): Promise<R> {
  if (!TIPOS.includes(v.tipo)) return { ok: false, error: "Tipo no válido." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.fecha)) return { ok: false, error: "Indique la fecha." };
  if (!(v.monto > 0)) return { ok: false, error: "El monto debe ser mayor que cero." };
  if (!v.motivo.trim()) return { ok: false, error: "Indique el motivo." };
  const supabase = await crearClienteServidor();
  const { data: f } = await supabase.from("facturas").select("cocina_id").eq("id", v.facturaId).maybeSingle();
  if (!f) return { ok: false, error: "Factura original no encontrada." };
  const { error } = await supabase.from("notas_credito").insert({
    factura_original_id: v.facturaId, cocina_id: f.cocina_id, tipo: v.tipo, ncf: v.ncf.trim() || null, ncf_modificado: v.ncfModificado.trim() || null,
    fecha: v.fecha, monto: Math.round(v.monto * 100) / 100, motivo: v.motivo.trim(),
  });
  if (error) return { ok: false, error: limpiar(error.message) };
  revalidatePath("/notas-credito");
  revalidatePath("/gastos");
  return { ok: true };
}

export async function decidirNota(id: string, estado: "aprobada" | "rechazada", motivo: string): Promise<R> {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("decidir_nota_credito", { p_nota: id, p_estado: estado, p_motivo: motivo.trim() || null });
  if (error) return { ok: false, error: limpiar(error.message) };
  revalidatePath("/notas-credito");
  revalidatePath("/gastos");
  return { ok: true };
}
