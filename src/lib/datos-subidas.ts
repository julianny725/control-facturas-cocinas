import "server-only";
import { crearClienteServidor } from "@/lib/supabase/server";
import { cargarCocinas } from "@/lib/datos";
import { cargarParaCocina } from "@/lib/datos-betaagro";
import { obtenerSesion } from "@/lib/sesion";
import { normalizarLectura } from "@/lib/ocr/normalizar";
import type { ResultadoLectura } from "@/lib/ocr/extraer";
import type { SubidaDirigida, SubidaPendiente } from "@/lib/tipos-subidas";

const DIAS = 60;
type Uno<T> = T | T[] | null;
const uno = <T,>(v: Uno<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v);
type Doc = {
  id: string; cocina_id: string; nombre_original: string; subido_en: string; destino: string;
  facturas: Uno<{ id: string; codigo: string; estado: string; nombre_proveedor: string | null; rnc_proveedor: string | null; total_ocr: number | null; total_aprobado: number | null; fecha_emision: string | null; categorias_gastos: Uno<{ nombre: string }> }>;
};

/** Lo que subió administración: lo que espera cocina y lo ya dirigido en los últimos 60 días. */
export async function cargarSubidas() {
  const supabase = await crearClienteServidor();
  const sesion = await obtenerSesion(); // lee las cookies antes de consultar la hora
  const desde = new Date(Date.now() - DIAS * 86400000).toISOString();
  const [cocinas, espera, docs] = await Promise.all([
    cargarCocinas(supabase),
    supabase.from("subidas_facturas").select("id, nombre_original, creado_en, estado, motivo, cocina_sugerida, lectura")
      .in("estado", ["en_cola", "leyendo", "por_asignar", "error"]).order("creado_en", { ascending: false }).limit(300),
    supabase.from("subidas_facturas")
      .select("documentos!inner(id, cocina_id, nombre_original, subido_en, destino, facturas(id, codigo, estado, nombre_proveedor, rnc_proveedor, total_ocr, total_aprobado, fecha_emision, categorias_gastos(nombre)))")
      .eq("estado", "registrada").gte("creado_en", desde).order("creado_en", { ascending: false }).limit(1000),
  ]);
  if (espera.error) throw new Error(espera.error.message);
  if (docs.error) throw new Error(docs.error.message);

  // Quien la pasó después a caja chica la saca de esta lista.
  const lista = (docs.data ?? []).map((x) => uno(x.documentos as unknown as Uno<Doc>)!).filter((d) => d.destino === "suplidor");
  const ids = lista.map((d) => uno(d.facturas)?.id).filter((x): x is string => !!x);
  const duplicadas = new Set<string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase.from("auditoria_vigente").select("factura_id").eq("estado_sugerido", "posible_duplicado").in("factura_id", ids.slice(i, i + 200));
    if (error) throw new Error(error.message);
    for (const a of data ?? []) duplicadas.add(a.factura_id);
  }

  const paraCocina = await cargarParaCocina(supabase);

  const pendientes = (espera.data ?? []).map((s): SubidaPendiente => {
    const l = s.lectura as ResultadoLectura | null;
    const n = l ? normalizarLectura(l.lectura) : null;
    return {
      id: s.id, nombre: s.nombre_original, creado: s.creado_en, estado: s.estado, motivo: s.motivo, sugerida: s.cocina_sugerida,
      suplidor: n?.nombre_proveedor ?? null, categoria: l?.lectura.categoria_principal ?? null, total: n?.total_ocr ?? null,
    };
  });
  const dirigidas = lista.map((d): SubidaDirigida => {
    const f = uno(d.facturas);
    return {
      id: d.id, nombre: d.nombre_original, creado: d.subido_en, cocinaId: d.cocina_id, paraCocina: paraCocina.get(d.id) ?? null,
      factura: f && {
        id: f.id, codigo: f.codigo, estado: f.estado, duplicada: duplicadas.has(f.id) && f.estado !== "aprobada" && f.estado !== "rechazada", suplidor: f.nombre_proveedor, rnc: f.rnc_proveedor,
        categoria: uno(f.categorias_gastos)?.nombre ?? null, total: f.total_aprobado ?? f.total_ocr, fecha: f.fecha_emision,
      },
    };
  });
  return { cocinas, pendientes, dirigidas, puedeSubir: !!sesion && sesion.rol !== "encargado_cocina" && sesion.permisos.has("documentos.recibir") };
}
