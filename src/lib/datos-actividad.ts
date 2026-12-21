import "server-only";
import { crearClienteServidor } from "@/lib/supabase/server";
import { cargarCocinas } from "@/lib/datos";

export const POR_PAGINA = 50;
export type FiltrosActividad = { cocina?: string; entidad?: string; actor?: string; desde?: string; hasta?: string; pagina: number };
export type FilaActividad = {
  id: number; momento: string; actor: string; actorRol: string | null; accion: string; entidad: string; entidadId: string | null; cocinaId: string | null;
  motivo: string | null; anterior: Record<string, unknown> | null; nuevo: Record<string, unknown> | null; hash: string;
};

const fecha = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined);
const uuid = (s?: string) => (s && /^[0-9a-f-]{36}$/i.test(s) ? s : undefined);

export async function cargarActividad(f: FiltrosActividad) {
  const supabase = await crearClienteServidor();
  let q = supabase.from("actividad")
    .select("id, ocurrido_en, actor_id, actor_rol, accion, entidad, entidad_id, cocina_id, motivo, estado_anterior, estado_nuevo, hash", { count: "exact" })
    .order("id", { ascending: false });
  if (uuid(f.cocina)) q = q.eq("cocina_id", f.cocina!);
  if (f.entidad && /^[a-z_]+$/.test(f.entidad)) q = q.eq("entidad", f.entidad);
  if (f.actor === "sistema") q = q.is("actor_id", null);
  else if (uuid(f.actor)) q = q.eq("actor_id", f.actor!);
  // Fechas en hora de RD (UTC-4)
  if (fecha(f.desde)) q = q.gte("ocurrido_en", `${f.desde}T04:00:00Z`);
  if (fecha(f.hasta)) q = q.lt("ocurrido_en", new Date(new Date(`${f.hasta}T04:00:00Z`).getTime() + 86400000).toISOString());
  const desde = (Math.max(1, f.pagina) - 1) * POR_PAGINA;

  const [cocinas, res, usuarios] = await Promise.all([
    cargarCocinas(supabase),
    q.range(desde, desde + POR_PAGINA - 1),
    supabase.from("usuarios").select("id, nombre_completo").order("nombre_completo"),
  ]);
  if (res.error) throw new Error(res.error.message);
  const nombre = new Map((usuarios.data ?? []).map((u) => [u.id, u.nombre_completo]));
  const filas: FilaActividad[] = (res.data ?? []).map((a) => ({
    id: a.id, momento: a.ocurrido_en, actor: a.actor_id ? nombre.get(a.actor_id) ?? "Usuario" : "Sistema", actorRol: a.actor_rol,
    accion: a.accion, entidad: a.entidad, entidadId: a.entidad_id, cocinaId: a.cocina_id, motivo: a.motivo,
    anterior: a.estado_anterior as Record<string, unknown> | null, nuevo: a.estado_nuevo as Record<string, unknown> | null, hash: a.hash,
  }));
  return { cocinas, filas, total: res.count ?? 0, usuarios: usuarios.data ?? [] };
}
