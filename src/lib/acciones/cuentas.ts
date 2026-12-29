"use server";

import { revalidatePath } from "next/cache";
import { mensajeError } from "@/lib/errores";
import { crearClienteServidor } from "@/lib/supabase/server";

type R = { ok: true } | { ok: false; error: string };
const esFecha = (f: string) => /^\d{4}-\d{2}-\d{2}$/.test(f);

async function ejecutar(funcion: string, parametros: Record<string, unknown>): Promise<R> {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc(funcion, parametros);
  if (error) return { ok: false, error: mensajeError(error, "Cuentas por pagar") };
  revalidatePath("/cuentas-por-pagar");
  return { ok: true };
}

export async function registrarPago(v: { facturas: string[]; monto: number | null; fecha: string; metodo: string; referencia: string }): Promise<R> {
  if (!v.facturas.length) return { ok: false, error: "Elija al menos una factura." };
  if (!v.monto || v.monto <= 0) return { ok: false, error: "Escriba cuánto se pagó." };
  if (!esFecha(v.fecha)) return { ok: false, error: "Indique la fecha del pago." };
  if (!v.metodo) return { ok: false, error: "Elija la forma de pago." };
  return ejecutar("registrar_pago", { p_facturas: v.facturas, p_monto: v.monto, p_fecha: v.fecha, p_metodo: v.metodo, p_referencia: v.referencia.trim() || null });
}

export async function anularPago(id: string, motivo: string): Promise<R> {
  if (!motivo.trim()) return { ok: false, error: "Escriba el motivo." };
  return ejecutar("anular_pago", { p_pago: id, p_motivo: motivo.trim() });
}

/** Días vacíos = quitar el plazo. */
export async function fijarPlazo(rnc: string, dias: string): Promise<R> {
  const t = dias.trim();
  if (t && !/^\d{1,3}$/.test(t)) return { ok: false, error: "Escriba los días con números, por ejemplo 30." };
  return ejecutar("fijar_plazo_suplidor", { p_rnc: rnc, p_dias: t ? Number(t) : null });
}

/** Fecha vacía = volver a usar el plazo del suplidor. */
export async function fijarVencimiento(facturaId: string, fecha: string): Promise<R> {
  if (fecha && !esFecha(fecha)) return { ok: false, error: "La fecha no es válida." };
  return ejecutar("fijar_vencimiento", { p_factura: facturaId, p_fecha: fecha || null });
}
