"use server";

import { mensajeError } from "@/lib/errores";
import { revalidatePath } from "next/cache";
import { crearClienteServidor } from "@/lib/supabase/server";

type R = { ok: true } | { ok: false; error: string };
const fallo = (m: string): R => ({ ok: false, error: m.includes("row-level security") || m.includes("permission") ? "No tiene permiso para gestionar categorías." : m.includes("duplicate") ? "Ya existe una categoría con ese nombre." : mensajeError(m, "Categorías") });

export async function crearCategoria(nombre: string): Promise<R> {
  const n = nombre.trim();
  if (n.length < 2 || n.length > 60) return { ok: false, error: "Escriba un nombre de 2 a 60 caracteres." };
  const supabase = await crearClienteServidor();
  const { data: ultima } = await supabase.from("categorias_gastos").select("orden").order("orden", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("categorias_gastos").insert({ nombre: n, orden: (ultima?.orden ?? 0) + 1 });
  if (error) return fallo(error.message);
  revalidatePath("/gastos");
  return { ok: true };
}

export async function editarCategoria(id: string, cambios: { nombre?: string; activa?: boolean }): Promise<R> {
  if (cambios.nombre !== undefined && (cambios.nombre.trim().length < 2 || cambios.nombre.trim().length > 60)) return { ok: false, error: "Escriba un nombre de 2 a 60 caracteres." };
  const supabase = await crearClienteServidor();
  const { error, count } = await supabase.from("categorias_gastos").update({ ...cambios, ...(cambios.nombre ? { nombre: cambios.nombre.trim() } : {}) }, { count: "exact" }).eq("id", id);
  if (error) return fallo(error.message);
  if (!count) return fallo("row-level security");
  revalidatePath("/gastos");
  return { ok: true };
}

/** Sube o baja una categoría intercambiando su orden con la vecina. */
export async function moverCategoria(id: string, direccion: -1 | 1): Promise<R> {
  const supabase = await crearClienteServidor();
  const { data } = await supabase.from("categorias_gastos").select("id, orden").order("orden").order("nombre");
  const lista = data ?? [];
  const i = lista.findIndex((c) => c.id === id);
  const j = i + direccion;
  if (i < 0 || j < 0 || j >= lista.length) return { ok: true };
  // Se reasignan órdenes consecutivos para evitar empates.
  const nueva = [...lista];
  [nueva[i], nueva[j]] = [nueva[j], nueva[i]];
  for (const [k, c] of nueva.entries()) {
    if (c.orden === k + 1) continue;
    const { error } = await supabase.from("categorias_gastos").update({ orden: k + 1 }).eq("id", c.id);
    if (error) return fallo(error.message);
  }
  revalidatePath("/gastos");
  return { ok: true };
}
