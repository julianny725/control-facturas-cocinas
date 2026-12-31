import "server-only";
import { cache } from "react";
import { crearClienteServidor } from "./supabase/server";
import { sesionRevocada } from "./revocacion";
import { supabaseConfigurado } from "./supabase/config";
import { PERMISOS_CONTABLE } from "./contable";

export type Sesion = {
  id: string;
  nombre: string;
  rol: "administrador_general" | "auditor" | "asistente_administrativo" | "encargado_cocina" | "contable";
  permisos: Set<string>;
};

/** Usuario actual con sus permisos efectivos (rol + ajustes individuales). Null si no hay sesión. */
export const obtenerSesion = cache(async (): Promise<Sesion | null> => {
  if (!supabaseConfigurado) return null;
  const supabase = await crearClienteServidor();
  const { data: claims } = await supabase.auth.getClaims();
  const uid = claims?.claims?.sub;
  if (!uid) return null;
  const { data: u } = await supabase.from("usuarios").select("id, nombre_completo, rol_id, activo").eq("id", uid).maybeSingle();
  if (!u || !u.activo) return null;
  if (u.rol_id === "encargado_cocina") {
    const { data: enc } = await supabase.from("encargados").select("id").eq("usuario_id", uid).maybeSingle();
    if (enc && (await sesionRevocada(enc.id, claims.claims))) return null;
  }
  const [{ data: rp }, { data: up }] = await Promise.all([
    supabase.from("rol_permisos").select("permiso_id").eq("rol_id", u.rol_id),
    supabase.from("usuario_permisos").select("permiso_id, concedido").eq("usuario_id", uid),
  ]);
  const permisos = new Set((rp ?? []).map((r) => r.permiso_id as string));
  for (const p of up ?? []) {
    if (p.concedido) permisos.add(p.permiso_id);
    else permisos.delete(p.permiso_id);
  }
  // Igual que en la base: al contable solo le sirven los permisos de lectura.
  if (u.rol_id === "contable") for (const p of permisos) if (!PERMISOS_CONTABLE.includes(p)) permisos.delete(p);
  return { id: u.id, nombre: u.nombre_completo, rol: u.rol_id, permisos };
});
