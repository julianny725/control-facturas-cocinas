"use server";

import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";

export type EstadoIngreso = { error?: string };

export async function iniciarSesion(_: EstadoIngreso, form: FormData): Promise<EstadoIngreso> {
  const correo = String(form.get("correo") ?? "").trim();
  const clave = String(form.get("clave") ?? "");
  const volver = String(form.get("volver") ?? "/");
  if (!correo || !clave) return { error: "Escriba su correo y su contraseña." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.auth.signInWithPassword({ email: correo, password: clave });
  if (error) return { error: "Correo o contraseña incorrectos." };
  redirect(volver.startsWith("/") && !volver.startsWith("//") ? volver : "/");
}

export async function cerrarSesion() {
  const supabase = await crearClienteServidor();
  await supabase.auth.signOut();
  redirect("/ingresar");
}
