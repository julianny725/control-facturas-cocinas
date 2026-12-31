"use server";

import { revalidatePath } from "next/cache";
import { mensajeError } from "@/lib/errores";
import { crearClienteServidor } from "@/lib/supabase/server";

/** Anota (o quita, con null) para qué cocina fue una compra de Betaagro. El permiso lo comprueba la base de datos. */
export async function anotarCocinaCompra(documentoId: string, cocinaId: string | null): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await (await crearClienteServidor()).rpc("anotar_cocina_compra", { p_documento: documentoId, p_cocina: cocinaId });
  if (error) return { ok: false, error: mensajeError(error, "Anotar cocina") };
  for (const r of ["/betaagro", "/subir-facturas"]) revalidatePath(r);
  revalidatePath("/facturas/[id]", "page");
  return { ok: true };
}
