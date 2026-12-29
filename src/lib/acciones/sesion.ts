"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { AuthError } from "@supabase/supabase-js";
import { crearClienteServidor } from "@/lib/supabase/server";
import { urlBase } from "@/lib/enlaces";
import { obtenerSesion } from "@/lib/sesion";
import { COOKIE_RECUPERAR } from "@/lib/recuperar";

export type EstadoIngreso = { error?: string; ok?: string };

/** Fallas que no son culpa de lo que la persona escribió. Devuelve null si la causa es otra. */
function fallaDeServicio(e: AuthError): string | null {
  if (e.status === 429) return "Se hicieron demasiados intentos. Espere unos minutos y pruebe otra vez.";
  if (!e.status || e.status >= 500) return "No se pudo conectar con la plataforma. Su contraseña puede estar bien: espere unos minutos y pruebe otra vez.";
  return null;
}

export async function iniciarSesion(_: EstadoIngreso, form: FormData): Promise<EstadoIngreso> {
  const correo = String(form.get("correo") ?? "").trim();
  const clave = String(form.get("clave") ?? "");
  const volver = String(form.get("volver") ?? "/");
  if (!correo || !clave) return { error: "Escriba su correo y su contraseña." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.auth.signInWithPassword({ email: correo, password: clave });
  if (error) return { error: fallaDeServicio(error) ?? "Correo o contraseña incorrectos." };
  redirect(volver.startsWith("/") && !volver.startsWith("//") ? volver : "/");
}

export async function cerrarSesion() {
  const supabase = await crearClienteServidor();
  await supabase.auth.signOut();
  redirect("/ingresar");
}

/** El encargado sale solo de este teléfono; su enlace sigue sirviendo. */
export async function salirPortal() {
  const supabase = await crearClienteServidor();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/acceso/invalido?motivo=salio");
}

/** Envía el correo para crear una contraseña nueva. La respuesta no revela si el correo existe. */
export async function pedirRecuperacion(_: EstadoIngreso, form: FormData): Promise<EstadoIngreso> {
  const correo = String(form.get("correo") ?? "").trim();
  if (!correo) return { error: "Escriba su correo." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.auth.resetPasswordForEmail(correo, { redirectTo: `${urlBase()}/recuperar/confirmar` });
  if (error) {
    console.error("Correo de recuperación", error.code, error.message);
    return { error: fallaDeServicio(error) ?? "No se pudo enviar el correo. Espere unos minutos y pruebe otra vez." };
  }
  return { ok: "Si ese correo tiene una cuenta, le llegará un mensaje con un enlace. Ábralo en este mismo navegador. Revise también la carpeta de correo no deseado." };
}

function revisarClave(nueva: string, repetida: string) {
  if (nueva.length < 10) return "La contraseña nueva debe tener al menos 10 letras o números.";
  if (nueva !== repetida) return "Las dos contraseñas no son iguales.";
  return null;
}

async function guardarClave(nueva: string): Promise<string | null> {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.auth.updateUser({ password: nueva });
  if (!error) return null;
  if (error.code === "same_password") return "Esa ya es su contraseña. Escriba una distinta.";
  if (error.code === "weak_password") return "Esa contraseña es muy fácil de adivinar. Use una más larga o con números y signos.";
  console.error("Cambio de contraseña", error.code, error.message);
  return fallaDeServicio(error) ?? "No se pudo cambiar la contraseña. Intente de nuevo.";
}

/** Contraseña nueva después de abrir el enlace del correo. */
export async function crearClaveNueva(_: EstadoIngreso, form: FormData): Promise<EstadoIngreso> {
  const almacen = await cookies();
  const sesion = await obtenerSesion();
  if (!sesion || sesion.rol === "encargado_cocina" || almacen.get(COOKIE_RECUPERAR)?.value !== sesion.id) return { error: "El enlace ya venció. Pida otro correo para recuperar su contraseña." };
  const nueva = String(form.get("nueva") ?? "");
  const error = revisarClave(nueva, String(form.get("repetida") ?? "")) ?? await guardarClave(nueva);
  if (error) return { error };
  almacen.delete(COOKIE_RECUPERAR);
  redirect("/");
}

/** Cambio desde «Mi contraseña»: comprueba primero la actual. */
export async function cambiarClave(_: EstadoIngreso, form: FormData): Promise<EstadoIngreso> {
  const sesion = await obtenerSesion();
  if (!sesion || sesion.rol === "encargado_cocina") return { error: "Su sesión se cerró. Entre otra vez." };
  const nueva = String(form.get("nueva") ?? "");
  const mal = revisarClave(nueva, String(form.get("repetida") ?? ""));
  if (mal) return { error: mal };
  const supabase = await crearClienteServidor();
  const { data } = await supabase.auth.getUser();
  if (!data.user?.email) return { error: "Su sesión se cerró. Entre otra vez." };
  const { error: e } = await supabase.auth.signInWithPassword({ email: data.user.email, password: String(form.get("actual") ?? "") });
  if (e) return { error: fallaDeServicio(e) ?? "La contraseña actual no es correcta." };
  const error = await guardarClave(nueva);
  return error ? { error } : { ok: "Su contraseña quedó cambiada." };
}
