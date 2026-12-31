import "server-only";
import type { crearClienteServidor } from "@/lib/supabase/server";
import { cargarCocinas } from "@/lib/datos";
import type { Cocina } from "@/lib/cocinas";
import type { FacturaGasto, NotaGasto } from "@/lib/gastos-calculo";

type Cliente = Awaited<ReturnType<typeof crearClienteServidor>>;
type Uno<T> = T | T[] | null;
const uno = <T,>(v: Uno<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v);
const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);

export type Hallazgo = { codigo: string; gravedad: string; mensaje: string };
export type DocExpediente = {
  id: string; cocinaId: string; ruta: string; tipo: string; nombre: string; subido: string;
  recibido: string; fueraDePlazo: boolean; encargado: string;
  factura: (FacturaGasto & { numero: string | null; semaforo: string; auditoria: { semaforo: string; hallazgos: Hallazgo[]; explicacion: string | null } | null }) | null;
};
export type EnvioExpediente = { id: string; cocinaId: string; encargado: string; recibido: string; archivos: number; fueraDePlazo: boolean; canal: string; corrige: boolean };
export type AlertaExpediente = { fecha: string; cocinaId: string | null; prioridad: string; tipo: string; motivo: string; estado: string; factura: string | null };
export type Periodo = { id: string; apertura: string; cierre: string; estado: string; cerradoEn: string | null; cerradoPor: string | null; conPendientes: boolean; justificacion: string | null };

export type DatosExpediente = {
  cocinas: Cocina[];          // cocinas incluidas
  periodo: Periodo | null;
  documentos: DocExpediente[];
  notas: NotaGasto[];
  envios: EnvioExpediente[];
  alertas: AlertaExpediente[];
  excepciones: { fecha: string; factura: string; anterior: string; nuevo: string; motivo: string; usuario: string }[];
  sinEnvio: { cocinaId: string; nombre: string }[];
  encargadosActivos: { cocinaId: string; nombre: string }[];
};

export type Alcance =
  | { periodoId: string; cocinaId: string | null }
  | { facturaId: string }
  | { desde: string; hasta: string; cocinaId: string | null };

const SELECT_DOC = "id, cocina_id, ruta_storage, tipo_mime, nombre_original, subido_en, envios!inner(id, periodo_id, recibido_en, fuera_de_plazo, encargados(nombre_completo)), facturas(id, codigo, estado, semaforo, nombre_proveedor, rnc_proveedor, ncf, numero_factura, fecha_emision, creado_en, total_ocr, total_aprobado, categoria_id)";

type FilaDoc = {
  id: string; cocina_id: string; ruta_storage: string; tipo_mime: string; nombre_original: string; subido_en: string;
  envios: Uno<{ id: string; periodo_id: string | null; recibido_en: string; fuera_de_plazo: boolean; encargados: Uno<{ nombre_completo: string }> }>;
  facturas: Uno<{ id: string; codigo: string; estado: string; semaforo: string; nombre_proveedor: string | null; rnc_proveedor: string | null; ncf: string | null; numero_factura: string | null; fecha_emision: string | null; creado_en: string; total_ocr: unknown; total_aprobado: unknown; categoria_id: string | null }>;
};

/** Todo lo que necesita un expediente o una impresión, leído con la sesión del usuario (RLS limita las cocinas). */
export async function cargarDatosExpediente(supabase: Cliente, alcance: Alcance): Promise<DatosExpediente> {
  const todas = await cargarCocinas(supabase);
  const cocinaId = "cocinaId" in alcance ? alcance.cocinaId : null;

  // ---- Documentos del alcance (con su envío y su factura)
  const filas: FilaDoc[] = [];
  for (let desde = 0; desde < 20000; desde += 1000) {
    let q = supabase.from("documentos").select(SELECT_DOC);
    if ("periodoId" in alcance) q = q.eq("envios.periodo_id", alcance.periodoId);
    if ("desde" in alcance) q = q.gte("subido_en", alcance.desde).lt("subido_en", alcance.hasta);
    if ("facturaId" in alcance) {
      const { data: f } = await supabase.from("facturas").select("documento_id").eq("id", alcance.facturaId).maybeSingle();
      q = q.eq("id", f?.documento_id ?? "00000000-0000-0000-0000-000000000000");
    }
    if (cocinaId) q = q.eq("cocina_id", cocinaId);
    const { data, error } = await q.order("cocina_id").order("subido_en").range(desde, desde + 999);
    if (error) throw new Error(error.message);
    filas.push(...((data ?? []) as unknown as FilaDoc[]));
    if (!data || data.length < 1000) break;
  }

  const factIds = filas.map((d) => uno(d.facturas)?.id).filter((x): x is string => !!x);
  const trozos = <T,>(l: T[], n = 150) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));

  const [cats, lineas, auditorias, notas] = await Promise.all([
    supabase.from("categorias_gastos").select("id, nombre"),
    Promise.all(trozos(factIds).map((ids) => supabase.from("detalle_facturas").select("factura_id, categoria_id, subtotal, producto_normalizado, descripcion, unidad, unidad_normalizada, cantidad, anulada").in("factura_id", ids))),
    Promise.all(trozos(factIds).map((ids) => supabase.from("auditoria_vigente").select("factura_id, semaforo, hallazgos, explicacion").in("factura_id", ids))),
    Promise.all(trozos(factIds).map((ids) => supabase.from("notas_credito").select("id, factura_original_id, cocina_id, fecha, monto, tipo, ncf").eq("estado", "aprobada").in("factura_original_id", ids))),
  ]);
  const nombreCat = new Map((cats.data ?? []).map((c) => [c.id, c.nombre]));
  const lineasPor = new Map<string, FacturaGasto["lineas"]>();
  for (const r of lineas) for (const l of r.data ?? []) {
    if (l.anulada) continue;
    const lista = lineasPor.get(l.factura_id) ?? [];
    lista.push({
      categoria: l.categoria_id ? nombreCat.get(l.categoria_id) ?? null : null, subtotal: num(l.subtotal),
      producto: l.producto_normalizado ?? (l.descripcion ? l.descripcion.trim().toUpperCase().slice(0, 60) : null), unidad: l.unidad_normalizada ?? l.unidad, cantidad: num(l.cantidad),
    });
    lineasPor.set(l.factura_id, lista);
  }
  const audPor = new Map<string, { semaforo: string; hallazgos: Hallazgo[]; explicacion: string | null }>();
  for (const r of auditorias) for (const a of r.data ?? []) audPor.set(a.factura_id, { semaforo: a.semaforo, hallazgos: (a.hallazgos ?? []) as Hallazgo[], explicacion: a.explicacion });

  const documentos: DocExpediente[] = filas.map((d) => {
    const e = uno(d.envios);
    const f = uno(d.facturas);
    return {
      id: d.id, cocinaId: d.cocina_id, ruta: d.ruta_storage, tipo: d.tipo_mime, nombre: d.nombre_original, subido: d.subido_en,
      recibido: e?.recibido_en ?? d.subido_en, fueraDePlazo: !!e?.fuera_de_plazo, encargado: uno(e?.encargados ?? null)?.nombre_completo ?? "Administración",
      factura: f ? {
        id: f.id, codigo: f.codigo, cocinaId: d.cocina_id,
        proveedor: f.nombre_proveedor ?? (f.rnc_proveedor ? `RNC ${f.rnc_proveedor}` : "Suplidor sin identificar"), rnc: f.rnc_proveedor, ncf: f.ncf, numero: f.numero_factura,
        fecha: f.fecha_emision ?? new Date(new Date(f.creado_en).getTime() - 4 * 3600000).toISOString().slice(0, 10), fechaEstimada: !f.fecha_emision,
        estado: f.estado, semaforo: f.semaforo, totalOcr: num(f.total_ocr), totalAprobado: num(f.total_aprobado),
        categoria: f.categoria_id ? nombreCat.get(f.categoria_id) ?? null : null, lineas: lineasPor.get(f.id) ?? [], auditoria: audPor.get(f.id) ?? null,
      } : null,
    };
  });

  // ---- Período, envíos, alertas, excepciones y encargados
  let periodo: Periodo | null = null;
  let envios: EnvioExpediente[] = [];
  let alertas: AlertaExpediente[] = [];
  let excepciones: DatosExpediente["excepciones"] = [];
  let sinEnvio: DatosExpediente["sinEnvio"] = [];
  let encargadosActivos: DatosExpediente["encargadosActivos"] = [];
  if ("periodoId" in alcance) {
    const { data: p, error } = await supabase.from("periodos_semanales").select("id, apertura, cierre, estado, cerrado_en, cierre_con_pendientes, justificacion_cierre, usuarios:cerrado_por(nombre_completo)").eq("id", alcance.periodoId).maybeSingle();
    if (error || !p) throw new Error(error?.message ?? "Período no encontrado.");
    periodo = { id: p.id, apertura: p.apertura, cierre: p.cierre, estado: p.estado, cerradoEn: p.cerrado_en, cerradoPor: uno(p.usuarios as Uno<{ nombre_completo: string }>)?.nombre_completo ?? null, conPendientes: p.cierre_con_pendientes, justificacion: p.justificacion_cierre };
    let qe = supabase.from("envios").select("id, cocina_id, recibido_en, cantidad_archivos, fuera_de_plazo, canal, envio_corregido_id, encargado_id, encargados(nombre_completo)").eq("periodo_id", p.id).gt("cantidad_archivos", 0).order("recibido_en");
    if (cocinaId) qe = qe.eq("cocina_id", cocinaId);
    const hasta = new Date(new Date(p.cierre).getTime() + 3 * 86400000).toISOString();
    let qa = supabase.from("alertas").select("creado_en, cocina_id, prioridad, tipo, motivo, estado, factura_id, documento_id").gte("creado_en", p.apertura).lte("creado_en", hasta).order("creado_en").limit(2000);
    if (cocinaId) qa = qa.eq("cocina_id", cocinaId);
    let qx = supabase.from("excepciones_periodo").select("creado_en, factura_id, estado_anterior, estado_nuevo, motivo, cocina_id, usuarios:autorizado_por(nombre_completo)").eq("periodo_id", p.id).order("creado_en");
    if (cocinaId) qx = qx.eq("cocina_id", cocinaId);
    let qen = supabase.from("encargados").select("id, cocina_id, nombre_completo, estado_acceso, fecha_registro").eq("estado_acceso", "activo").lte("fecha_registro", p.cierre);
    if (cocinaId) qen = qen.eq("cocina_id", cocinaId);
    const [re, ra, rx, ren] = await Promise.all([qe, qa, qx, qen]);
    if (re.error) throw new Error(re.error.message);
    // La columna canal llega con la Fase 9; si falta, la consulta de arriba falla y se avisa al usuario en la pantalla.
    envios = (re.data ?? []).map((e) => ({
      id: e.id, cocinaId: e.cocina_id, encargado: uno(e.encargados as Uno<{ nombre_completo: string }>)?.nombre_completo ?? "Administración", recibido: e.recibido_en,
      archivos: e.cantidad_archivos, fueraDePlazo: e.fuera_de_plazo, canal: e.canal ?? "portal", corrige: !!e.envio_corregido_id,
    }));
    const codigoDe = new Map(documentos.flatMap((d) => (d.factura ? [[d.factura.id, d.factura.codigo] as const] : [])));
    const docsIds = new Set(documentos.map((d) => d.id));
    alertas = (ra.data ?? []).filter((a) => !a.factura_id && !a.documento_id ? true : codigoDe.has(a.factura_id ?? "") || docsIds.has(a.documento_id ?? "")).map((a) => ({
      fecha: a.creado_en, cocinaId: a.cocina_id, prioridad: a.prioridad, tipo: a.tipo, motivo: a.motivo, estado: a.estado, factura: a.factura_id ? codigoDe.get(a.factura_id) ?? null : null,
    }));
    excepciones = (rx.data ?? []).map((x) => ({ fecha: x.creado_en, factura: codigoDe.get(x.factura_id) ?? x.factura_id.slice(0, 8), anterior: x.estado_anterior, nuevo: x.estado_nuevo, motivo: x.motivo, usuario: uno(x.usuarios as Uno<{ nombre_completo: string }>)?.nombre_completo ?? "Administración" }));
    const conEnvio = new Set((re.data ?? []).map((e) => e.encargado_id));
    encargadosActivos = (ren.data ?? []).map((e) => ({ cocinaId: e.cocina_id, nombre: e.nombre_completo }));
    sinEnvio = (ren.data ?? []).filter((e) => !conEnvio.has(e.id)).map((e) => ({ cocinaId: e.cocina_id, nombre: e.nombre_completo }));
  }

  const notasL: NotaGasto[] = notas.flatMap((r) => r.data ?? []).map((n) => ({ id: n.id, facturaId: n.factura_original_id, cocinaId: n.cocina_id, fecha: n.fecha, monto: Number(n.monto), tipo: n.tipo, ncf: n.ncf }));
  const incluidas = cocinaId ? todas.filter((c) => c.id === cocinaId)
    : "facturaId" in alcance ? todas.filter((c) => documentos.some((d) => d.cocinaId === c.id)) : todas;
  return { cocinas: incluidas, periodo, documentos, notas: notasL, envios, alertas, excepciones, sinEnvio, encargadosActivos };
}
