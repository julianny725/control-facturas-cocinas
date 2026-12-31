"use server";

import { mensajeError } from "@/lib/errores";
import { revalidatePath } from "next/cache";
import { crearClienteServidor } from "@/lib/supabase/server";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { obtenerSesion } from "@/lib/sesion";
import { PERMISOS_CONTABLE } from "@/lib/contable";

type R = { ok: true } | { ok: false; error: string };
const listo = (): R => { revalidatePath("/configuracion"); return { ok: true }; };
const fallo = (m: string): R => ({ ok: false, error: mensajeError(m, "Configuración") });

export async function actualizarEmpresa(id: string, razon_social: string, nombre_comercial: string, rnc: string): Promise<R> {
  const limpio = rnc.replace(/\D/g, "");
  if (limpio && !/^(\d{9}|\d{11})$/.test(limpio)) return { ok: false, error: "El RNC debe tener 9 dígitos (o 11 si es cédula)." };
  if (!razon_social.trim()) return { ok: false, error: "La razón social es obligatoria." };
  const supabase = await crearClienteServidor();
  const { error, count } = await supabase.from("empresas").update({ razon_social: razon_social.trim(), nombre_comercial: nombre_comercial.trim() || null, rnc: limpio || null }, { count: "exact" }).eq("id", id);
  if (error) return fallo(error.message.includes("empresas_rnc_key") ? "Ese RNC ya está registrado en otra empresa." : error.message);
  if (!count) return fallo("row-level security");
  return listo();
}

export async function crearEmpresa(razon_social: string, rnc: string): Promise<R> {
  const limpio = rnc.replace(/\D/g, "");
  if (!razon_social.trim()) return { ok: false, error: "La razón social es obligatoria." };
  if (limpio && !/^(\d{9}|\d{11})$/.test(limpio)) return { ok: false, error: "El RNC debe tener 9 dígitos (o 11 si es cédula)." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.from("empresas").insert({ razon_social: razon_social.trim(), rnc: limpio || null });
  return error ? fallo(error.message) : listo();
}

export async function autorizarEmpresa(cocina_id: string, empresa_id: string, es_excepcion: boolean, justificacion: string): Promise<R> {
  if (es_excepcion && !justificacion.trim()) return { ok: false, error: "Una excepción requiere justificación." };
  const sesion = await obtenerSesion();
  const supabase = await crearClienteServidor();
  const { error } = await supabase.from("rnc_autorizados").insert({ cocina_id, empresa_id, es_excepcion, justificacion: justificacion.trim() || null, autorizado_por: sesion?.id });
  return error ? fallo(error.message.includes("duplicate") ? "Esa empresa ya está autorizada para la cocina desde hoy." : error.message) : listo();
}

export async function finalizarAutorizacion(id: string): Promise<R> {
  const supabase = await crearClienteServidor();
  const ayer = new Date(Date.now() - 86400000 - 4 * 3600000).toISOString().slice(0, 10);
  const { error } = await supabase.from("rnc_autorizados").update({ vigente_hasta: ayer }).eq("id", id);
  return error ? fallo(error.message) : listo();
}

export async function guardarCorte(valor: { dia_inicio: string; hora_inicio: string; dia_cierre: string; hora_limite: string }): Promise<R> {
  const dias = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
  if (!dias.includes(valor.dia_inicio) || !dias.includes(valor.dia_cierre) || !/^\d{2}:\d{2}$/.test(valor.hora_inicio) || !/^\d{2}:\d{2}$/.test(valor.hora_limite))
    return { ok: false, error: "Revise los días y las horas." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.from("configuraciones").update({ valor: { ...valor, zona_horaria: "America/Santo_Domingo" }, actualizado_en: new Date().toISOString() }).eq("clave", "corte_semanal");
  return error ? fallo(error.message) : listo();
}

export async function cambiarPermisoRol(rol_id: string, permiso_id: string, activo: boolean): Promise<R> {
  if (rol_id === "administrador_general") return { ok: false, error: "El administrador general conserva todos los permisos." };
  if (activo && rol_id === "contable" && !PERMISOS_CONTABLE.includes(permiso_id)) return { ok: false, error: "El contable solo puede ver y descargar. Ese permiso no se le puede dar." };
  const supabase = await crearClienteServidor();
  const { error } = activo
    ? await supabase.from("rol_permisos").insert({ rol_id, permiso_id })
    : await supabase.from("rol_permisos").delete().eq("rol_id", rol_id).eq("permiso_id", permiso_id);
  return error ? fallo(error.message) : listo();
}

export async function cambiarPermisoUsuario(usuario_id: string, permiso_id: string, valor: "rol" | "conceder" | "retirar"): Promise<R> {
  const supabase = await crearClienteServidor();
  const { error } = valor === "rol"
    ? await supabase.from("usuario_permisos").delete().eq("usuario_id", usuario_id).eq("permiso_id", permiso_id)
    : await supabase.from("usuario_permisos").upsert({ usuario_id, permiso_id, concedido: valor === "conceder" });
  return error ? fallo(error.message) : listo();
}

export async function actualizarUsuario(id: string, cambios: { rol_id?: string; activo?: boolean }): Promise<R> {
  const sesion = await obtenerSesion();
  if (id === sesion?.id && (cambios.activo === false || (cambios.rol_id && cambios.rol_id !== sesion.rol)))
    return { ok: false, error: "No puede desactivarse ni cambiarse el rol a sí mismo." };
  const supabase = await crearClienteServidor();
  const { error, count } = await supabase.from("usuarios").update(cambios, { count: "exact" }).eq("id", id);
  if (error) return fallo(error.message);
  return count ? listo() : fallo("row-level security");
}

/** Crea un usuario administrativo con contraseña temporal. */
export async function crearUsuario(nombre: string, correo: string, rol_id: string, clave: string): Promise<R> {
  const sesion = await obtenerSesion();
  if (!sesion?.permisos.has("usuarios.gestionar")) return fallo("row-level security");
  if (!nombre.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) return { ok: false, error: "Nombre y correo válidos son obligatorios." };
  if (clave.length < 10) return { ok: false, error: "La contraseña temporal debe tener al menos 10 caracteres." };
  if (rol_id === "encargado_cocina") return { ok: false, error: "Los encargados se registran desde el módulo Encargados." };
  const admin = crearClienteAdmin();
  const { data, error } = await admin.auth.admin.createUser({ email: correo.toLowerCase(), password: clave, email_confirm: true });
  if (error || !data.user) return { ok: false, error: mensajeError(error, "Crear usuario") };
  const supabase = await crearClienteServidor();
  const { error: e2 } = await supabase.from("usuarios").insert({ id: data.user.id, nombre_completo: nombre.trim(), correo: correo.toLowerCase(), rol_id });
  if (e2) {
    await admin.auth.admin.deleteUser(data.user.id);
    return fallo(e2.message);
  }
  return listo();
}
