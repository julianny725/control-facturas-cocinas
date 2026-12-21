import "server-only";
import { crearClienteServidor } from "@/lib/supabase/server";
import { cargarCocinas } from "@/lib/datos";
import { obtenerSesion } from "@/lib/sesion";

export type ResumenCocina = {
  cocinaId: string; documentos: number; fueraDePlazo: number; sinLeer: number; facturas: number; aprobadas: number; rechazadas: number;
  pendientes: number; observadas: number; encargadosActivos: number; encargadosSinEnvio: number;
};
export type SemanaCorte = { id: string; apertura: string; cierre: string; estado: string; cerradoEn: string | null; conPendientes: boolean; justificacion: string | null; cerradoPor: string | null };
export type ExpedienteFila = { id: string; periodoId: string; cocinaId: string | null; tipo: string; generado: string; por: string; paginas: number | null; tamano: number; facturas: number; alCierre: boolean };

type Uno<T> = T | T[] | null;
const uno = <T,>(v: Uno<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v);

export async function cargarExpedientes(supabase: Awaited<ReturnType<typeof crearClienteServidor>>, periodoId?: string) {
  let q = supabase.from("expedientes").select("id, periodo_id, cocina_id, tipo, generado_en, paginas, tamano_bytes, facturas, al_cierre, usuarios:generado_por(nombre_completo)").order("generado_en", { ascending: false }).limit(300);
  if (periodoId) q = q.eq("periodo_id", periodoId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []).map((e): ExpedienteFila => ({
    id: e.id, periodoId: e.periodo_id, cocinaId: e.cocina_id, tipo: e.tipo, generado: e.generado_en, por: uno(e.usuarios as Uno<{ nombre_completo: string }>)?.nombre_completo ?? "—",
    paginas: e.paginas, tamano: Number(e.tamano_bytes), facturas: e.facturas, alCierre: e.al_cierre,
  }));
}

/** Semanas (períodos generales), el resumen de la elegida, sus pendientes y sus expedientes. */
export async function cargarCortes(semanaId?: string) {
  const supabase = await crearClienteServidor();
  const sesion = await obtenerSesion();
  await supabase.rpc("periodo_actual", {}); // asegura que exista la semana vigente
  const ahora = new Date().toISOString();
  const [cocinas, per] = await Promise.all([
    cargarCocinas(supabase),
    supabase.from("periodos_semanales").select("id, apertura, cierre, estado, cerrado_en, cierre_con_pendientes, justificacion_cierre, usuarios:cerrado_por(nombre_completo)")
      .is("cocina_id", null).lte("apertura", ahora).order("apertura", { ascending: false }).limit(26),
  ]);
  if (per.error) throw new Error(per.error.message);
  const semanas: SemanaCorte[] = (per.data ?? []).map((p) => ({
    id: p.id, apertura: p.apertura, cierre: p.cierre, estado: p.estado, cerradoEn: p.cerrado_en, conPendientes: p.cierre_con_pendientes,
    justificacion: p.justificacion_cierre, cerradoPor: uno(p.usuarios as Uno<{ nombre_completo: string }>)?.nombre_completo ?? null,
  }));
  // Por defecto: la semana terminada más antigua que aún no se ha cerrado; si no hay, la vigente.
  const porCerrar = [...semanas].reverse().find((s) => s.cierre <= ahora && s.estado !== "cerrado");
  const sel = semanas.find((s) => s.id === semanaId) ?? porCerrar ?? semanas[0] ?? null;
  if (!sel) return { cocinas, semanas, sel: null, resumen: [], pendientes: [], sinEnvio: [], expedientes: [], ahora, permisos: { cerrar: false, generar: false } };

  const [res, pend, encs, envs, expedientes] = await Promise.all([
    supabase.rpc("resumen_periodo", { p_periodo: sel.id }),
    supabase.from("facturas").select("id, codigo, cocina_id, estado, nombre_proveedor, total_ocr").eq("periodo_id", sel.id).not("estado", "in", "(aprobada,rechazada)").order("creado_en").limit(200),
    supabase.from("encargados").select("id, nombre_completo, cocina_id").eq("estado_acceso", "activo").lte("fecha_registro", sel.cierre),
    supabase.from("envios").select("encargado_id").eq("periodo_id", sel.id).gt("cantidad_archivos", 0),
    cargarExpedientes(supabase, sel.id),
  ]);
  if (res.error) throw new Error(res.error.message);
  const r = res.data as { cocinas: Record<string, number | string>[] };
  const resumen: ResumenCocina[] = (r.cocinas ?? []).map((c) => ({
    cocinaId: String(c.cocina_id), documentos: Number(c.documentos), fueraDePlazo: Number(c.fuera_de_plazo), sinLeer: Number(c.sin_leer), facturas: Number(c.facturas),
    aprobadas: Number(c.aprobadas), rechazadas: Number(c.rechazadas), pendientes: Number(c.pendientes), observadas: Number(c.observadas),
    encargadosActivos: Number(c.encargados_activos), encargadosSinEnvio: Number(c.encargados_sin_envio),
  }));
  const conEnvio = new Set((envs.data ?? []).map((e) => e.encargado_id));
  return {
    cocinas, semanas, sel, resumen, ahora, expedientes,
    pendientes: (pend.data ?? []).map((f) => ({ id: f.id, codigo: f.codigo, cocinaId: f.cocina_id, estado: f.estado, proveedor: f.nombre_proveedor, total: f.total_ocr === null ? null : Number(f.total_ocr) })),
    sinEnvio: (encs.data ?? []).filter((e) => !conEnvio.has(e.id)).map((e) => ({ nombre: e.nombre_completo, cocinaId: e.cocina_id })),
    permisos: { cerrar: !!sesion?.permisos.has("periodos.gestionar"), generar: !!sesion?.permisos.has("expedientes.generar") },
  };
}
export type DatosCortes = Awaited<ReturnType<typeof cargarCortes>>;
