"use server";

import { mensajeError } from "@/lib/errores";
import { revalidatePath } from "next/cache";
import { crearClienteServidor } from "@/lib/supabase/server";

const ESTADOS = { Revisada: "revisada", Justificada: "justificada", Resuelta: "resuelta", Escalada: "escalada" } as const;

export async function gestionarAlerta(id: string, estado: keyof typeof ESTADOS, motivo: string) {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("gestionar_alerta", { p_alerta: id, p_estado: ESTADOS[estado], p_motivo: motivo || null });
  if (error) return { ok: false as const, error: mensajeError(error, "Alerta") };
  revalidatePath("/alertas");
  revalidatePath("/");
  return { ok: true as const };
}
