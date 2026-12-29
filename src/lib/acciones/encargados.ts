"use server";

import { mensajeError } from "@/lib/errores";
import { revalidatePath } from "next/cache";
import { crearClienteServidor } from "@/lib/supabase/server";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { nuevoToken, numeroWhatsApp, urlBase } from "@/lib/enlaces";

export type Resultado<T = undefined> = { ok: true; datos?: T; aviso?: string } | { ok: false; error: string };

const texto = (f: FormData, k: string) => String(f.get(k) ?? "").trim() || null;

/** Crea o edita un encargado. Al crearlo también se le crea su cuenta de acceso. */
export async function guardarEncargado(form: FormData): Promise<Resultado> {
  const id = texto(form, "id");
  const datos = {
    nombre_completo: texto(form, "nombre_completo"),
    telefono: texto(form, "telefono"),
    whatsapp: texto(form, "whatsapp"),
    correo: texto(form, "correo")?.toLowerCase() ?? null,
    cocina_id: texto(form, "cocina_id"),
    usuario: texto(form, "usuario")?.toLowerCase() ?? null,
  };
  if (!datos.nombre_completo || !datos.cocina_id) return { ok: false, error: "El nombre y la cocina son obligatorios." };
  if (datos.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.correo)) return { ok: false, error: "El correo no es válido." };
  if (datos.whatsapp && !numeroWhatsApp(datos.whatsapp)) return { ok: false, error: "El número de WhatsApp no es válido. Use 10 dígitos (809, 829 u 849) o el formato internacional." };

  const supabase = await crearClienteServidor();
  if (id) {
    const { error, count } = await supabase.from("encargados").update(datos, { count: "exact" }).eq("id", id);
    if (error) return { ok: false, error: traducir(error.message) };
    if (!count) return { ok: false, error: "No tiene permiso para editar este encargado." };
    revalidatePath("/encargados");
    return { ok: true };
  }

  const { data: nuevo, error } = await supabase.from("encargados").insert(datos).select("id").single();
  if (error || !nuevo) return { ok: false, error: traducir(error?.message ?? "No se pudo registrar.") };

  // Cuenta de acceso del encargado (requiere la clave de servicio en el servidor)
  try {
    const admin = crearClienteAdmin();
    const email = datos.correo ?? `encargado-${nuevo.id}@sin-correo.invalid`;
    const { data: cuenta, error: e1 } = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { encargado_id: nuevo.id } });
    if (e1 || !cuenta.user) throw new Error(e1?.message ?? "sin usuario");
    const { error: e2 } = await admin.from("usuarios").insert({ id: cuenta.user.id, nombre_completo: datos.nombre_completo, correo: datos.correo, telefono: datos.telefono, rol_id: "encargado_cocina" });
    if (e2) throw new Error(e2.message);
    const { error: e3 } = await admin.from("encargados").update({ usuario_id: cuenta.user.id, estado_acceso: "activo" }).eq("id", nuevo.id);
    if (e3) throw new Error(e3.message);
  } catch (e) {
    revalidatePath("/encargados");
    return { ok: true, aviso: `El encargado quedó registrado, pero su cuenta de acceso no se pudo crear. ${mensajeError(e as Error, "Cuenta del encargado")} Queda en estado “pendiente”.` };
  }
  revalidatePath("/encargados");
  return { ok: true };
}

export async function cambiarEstadoEncargado(id: string, estado: "activo" | "inactivo" | "revocado"): Promise<Resultado> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.from("encargados").update({ estado_acceso: estado }).eq("id", id).select("usuario_id").maybeSingle();
  if (error) return { ok: false, error: traducir(error.message) };
  if (!data) return { ok: false, error: "No tiene permiso para cambiar este encargado." };
  if (estado !== "activo") {
    await supabase.from("enlaces_acceso").update({ revocado_en: new Date().toISOString() }).eq("encargado_id", id).is("revocado_en", null);
  }
  revalidatePath("/encargados");
  return { ok: true };
}

/** Genera un enlace personal nuevo. El token solo se muestra esta vez. */
export async function generarEnlace(id: string): Promise<Resultado<{ url: string; expira: string; whatsapp: string; nombre: string }>> {
  const supabase = await crearClienteServidor();
  const { data: enc } = await supabase.from("encargados").select("id, nombre_completo, whatsapp, usuario_id, estado_acceso, cocinas(nombre)").eq("id", id).maybeSingle();
  if (!enc) return { ok: false, error: "Encargado no encontrado." };
  if (!enc.usuario_id || enc.estado_acceso !== "activo") return { ok: false, error: "El encargado no tiene una cuenta activa. Actívelo antes de generar el enlace." };
  const { data: conf } = await supabase.from("configuraciones").select("valor").eq("clave", "enlaces_acceso").maybeSingle();
  const dias = Number((conf?.valor as { dias_validez?: number } | null)?.dias_validez ?? 30);
  const { token, hash } = nuevoToken();
  const expira = new Date(Date.now() + dias * 86400000).toISOString();
  const { error } = await supabase.from("enlaces_acceso").insert({ encargado_id: id, token_hash: hash, expira_en: expira });
  if (error) return { ok: false, error: traducir(error.message) };
  revalidatePath("/encargados");
  return { ok: true, datos: { url: `${urlBase()}/acceso/${token}`, expira, whatsapp: numeroWhatsApp(enc.whatsapp), nombre: enc.nombre_completo } };
}

export async function revocarEnlaces(id: string): Promise<Resultado> {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.from("enlaces_acceso").update({ revocado_en: new Date().toISOString() }).eq("encargado_id", id).is("revocado_en", null);
  if (error) return { ok: false, error: traducir(error.message) };
  revalidatePath("/encargados");
  return { ok: true };
}

function traducir(m: string) {
  if (m.includes("encargados_usuario_key")) return "Ese nombre de usuario ya existe.";
  return mensajeError(m, "Encargados");
}
