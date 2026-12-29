"use server";

import { mensajeError } from "@/lib/errores";
import { revalidatePath } from "next/cache";
import { crearClienteServidor } from "@/lib/supabase/server";

type R<T> = { ok: true; datos: T } | { ok: false; error: string };

export async function guardarSuplidor(e: { id?: string | null; nombre_comercial: string; razon_social?: string | null; rnc?: string | null; telefono?: string | null; contacto?: string | null; notas?: string | null }): Promise<R<null>> {
  const nombre = e.nombre_comercial.trim();
  if (!nombre) return { ok: false, error: "Escriba el nombre del suplidor." };
  const rnc = e.rnc?.replace(/\D/g, "") || null;
  if (rnc && !/^(\d{9}|\d{11})$/.test(rnc)) return { ok: false, error: "El RNC debe tener 9 dígitos (u 11 si es cédula)." };
  const fila = { nombre_comercial: nombre, razon_social: e.razon_social?.trim() || null, rnc, telefono: e.telefono?.trim() || null, contacto: e.contacto?.trim() || null, notas: e.notas?.trim() || null };
  const supabase = await crearClienteServidor();
  const { error } = e.id ? await supabase.from("proveedores").update(fila).eq("id", e.id) : await supabase.from("proveedores").insert(fila);
  if (error) return { ok: false, error: error.code === "23505" ? "Ya existe un suplidor con ese RNC." : mensajeError(error, "Suplidores") };
  revalidatePath("/suplidores");
  return { ok: true, datos: null };
}

const UNIDADES = ["lb", "kg", "galón", "litro", "unidad", "caja", "paquete", "saco", "docena", "fardo", "botella", "lata"];

export async function guardarProducto(e: { id?: string | null; nombre: string; unidad: string; alias: string; activo?: boolean }): Promise<R<null>> {
  const nombre = e.nombre.trim();
  if (!nombre) return { ok: false, error: "Escriba el nombre del producto." };
  if (!UNIDADES.includes(e.unidad)) return { ok: false, error: "Elija una unidad de la lista." };
  const alias = [...new Set(e.alias.split(",").map((a) => a.trim().toLowerCase()).filter(Boolean))];
  const supabase = await crearClienteServidor();
  const fila = { nombre, unidad: e.unidad, alias, activo: e.activo ?? true };
  const { error } = e.id ? await supabase.from("productos").update(fila).eq("id", e.id) : await supabase.from("productos").insert(fila);
  if (error) return { ok: false, error: error.code === "23505" ? "Ya existe un producto con ese nombre." : mensajeError(error, "Suplidores") };
  revalidatePath("/precios");
  return { ok: true, datos: null };
}
