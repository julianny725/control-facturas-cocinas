import "server-only";
import { crearClienteServidor } from "@/lib/supabase/server";
import { cargarCocinas } from "@/lib/datos";
import type { Cocina } from "@/lib/cocinas";

export const OBSERVADOS = ["rnc_no_coincide", "fuera_del_corte", "posible_duplicado", "documento_ilegible", "datos_incompletos"];

export type FilaEnvio = {
  id: string; cocinaId: string; encargado: string; canal: "portal" | "whatsapp"; recibidoEn: string; archivos: number;
  estado: string; fueraDePlazo: boolean; facturas: number; pendientes: number; observados: number; aprobadas: number; ultimoMovimiento: string;
};
export type TipoEvento = "envio" | "recepcion" | "ocr" | "ocr_error" | "ia" | "alerta" | "decision" | "observacion";
export type Evento = { id: string; momento: string; tipo: TipoEvento; cocinaId: string | null; texto: string; detalle?: string; enlace?: string; nivel?: "verde" | "amarillo" | "rojo" };
export type ResumenCocina = { cocinaId: string; envios: number; archivos: number; facturas: number; pendientes: number; observados: number; ultimo: string | null; aTiempo: boolean; tarde: boolean };

const max = (...f: (string | null | undefined)[]) => f.filter(Boolean).sort().at(-1) as string;

/** Envíos y línea de actividad de las últimas 48 horas, más el resumen del período vigente. RLS filtra por cocina. */
export async function cargarMonitoreo() {
  const supabase = await crearClienteServidor();
  const desde = new Date(Date.now() - 48 * 3600000).toISOString();
  const { data: periodo } = await supabase.rpc("periodo_actual", {});
  const p = periodo as { id: string; apertura: string; cierre: string; estado: string } | null;
  const inicio = p && p.apertura < desde ? p.apertura : desde;

  const [cocinas, envios, lecturas, auditorias, alertas, decisiones, observaciones] = await Promise.all([
    cargarCocinas(supabase),
    supabase.from("envios")
      .select("id, cocina_id, periodo_id, recibido_en, cantidad_archivos, estado_procesamiento, fuera_de_plazo, canal, encargado_id, encargados(nombre_completo), documentos(id, subido_en, facturas(id, estado, actualizado_en))")
      .gte("recibido_en", inicio).order("recibido_en", { ascending: false }).limit(400),
    supabase.from("lecturas_ocr").select("id, cocina_id, documento_id, estado, error, terminado_en").gte("iniciado_en", desde).neq("estado", "procesando").order("terminado_en", { ascending: false }).limit(150),
    supabase.from("auditorias_ia").select("id, factura_id, semaforo, explicacion, creado_en, facturas(cocina_id, ncf, nombre_proveedor)").gte("creado_en", desde).neq("semaforo", "verde").order("creado_en", { ascending: false }).limit(150),
    supabase.from("alertas").select("id, tipo, prioridad, motivo, cocina_id, factura_id, creado_en").gte("creado_en", desde).order("creado_en", { ascending: false }).limit(150),
    supabase.from("aprobaciones").select("id, factura_id, estado_nuevo, total_aprobado, motivo, creado_en, usuarios(nombre_completo), facturas(cocina_id, ncf, nombre_proveedor)").gte("creado_en", desde).order("creado_en", { ascending: false }).limit(150),
    supabase.from("observaciones").select("id, cocina_id, factura_id, texto, solicita_correccion, respuesta_a, creado_en, encargados(nombre_completo)").gte("creado_en", desde).order("creado_en", { ascending: false }).limit(150),
  ]);
  if (envios.error) throw new Error(envios.error.message);
  const nombreCocina = (id: string | null) => cocinas.find((c) => c.id === id)?.nombreCorto ?? "";

  type Doc = { id: string; subido_en: string; facturas: { id: string; estado: string; actualizado_en: string | null } | { id: string; estado: string; actualizado_en: string | null }[] | null };
  const filas: (FilaEnvio & { periodoId: string | null; deEncargado: boolean })[] = (envios.data ?? []).map((e) => {
    const docs = (e.documentos ?? []) as unknown as Doc[];
    const fs = docs.flatMap((d) => (Array.isArray(d.facturas) ? d.facturas : d.facturas ? [d.facturas] : []));
    return {
      id: e.id, cocinaId: e.cocina_id, periodoId: e.periodo_id, deEncargado: !!e.encargado_id, encargado: (e.encargados as unknown as { nombre_completo: string } | null)?.nombre_completo ?? (e.encargado_id ? "—" : "Administración"),
      canal: (e.canal ?? "portal") as FilaEnvio["canal"], recibidoEn: e.recibido_en, archivos: e.cantidad_archivos, estado: e.estado_procesamiento, fueraDePlazo: e.fuera_de_plazo,
      facturas: fs.length, pendientes: docs.length - fs.length, observados: fs.filter((f) => OBSERVADOS.includes(f.estado)).length,
      aprobadas: fs.filter((f) => f.estado === "aprobada").length,
      ultimoMovimiento: max(e.recibido_en, ...docs.map((d) => d.subido_en), ...fs.map((f) => f.actualizado_en)),
    };
  });

  // ---- Línea de actividad ----
  const ev: Evento[] = [];
  for (const e of filas.filter((x) => x.recibidoEn >= desde)) {
    const docs = ((envios.data ?? []).find((x) => x.id === e.id)?.documentos ?? []) as unknown as Doc[];
    ev.push({ id: `e-${e.id}`, momento: e.recibidoEn, tipo: "envio", cocinaId: e.cocinaId,
      texto: `${e.encargado} (${nombreCocina(e.cocinaId)}) envió ${e.archivos} archivo${e.archivos === 1 ? "" : "s"}${e.canal === "whatsapp" ? " por WhatsApp" : ""}`,
      detalle: e.fueraDePlazo ? "Después del cierre del período" : undefined, nivel: e.fueraDePlazo ? "amarillo" : undefined });
    if (docs.length) ev.push({ id: `r-${e.id}`, momento: max(...docs.map((d) => d.subido_en)), tipo: "recepcion", cocinaId: e.cocinaId,
      texto: `Sistema registró ${docs.length} documento${docs.length === 1 ? "" : "s"} original${docs.length === 1 ? "" : "es"} de ${nombreCocina(e.cocinaId)}` });
  }
  for (const l of lecturas.data ?? []) {
    if (!l.terminado_en) continue;
    const ok = l.estado === "procesado";
    ev.push({ id: `l-${l.id}`, momento: l.terminado_en, tipo: ok ? "ocr" : "ocr_error", cocinaId: l.cocina_id,
      texto: ok ? `Se leyó una factura de ${nombreCocina(l.cocina_id)}` : `No se pudo leer un documento de ${nombreCocina(l.cocina_id)} (${l.estado.replace("_", " ")})`,
      detalle: ok ? undefined : l.error ?? undefined, nivel: ok ? undefined : "amarillo" });
  }
  for (const a of auditorias.data ?? []) {
    const f = a.facturas as unknown as { cocina_id: string; ncf: string | null; nombre_proveedor: string | null } | null;
    ev.push({ id: `a-${a.id}`, momento: a.creado_en, tipo: "ia", cocinaId: f?.cocina_id ?? null, nivel: a.semaforo as Evento["nivel"],
      texto: `IA marcó en ${a.semaforo} una factura${f?.nombre_proveedor ? ` de ${f.nombre_proveedor}` : ""}${f?.ncf ? ` (${f.ncf})` : ""}`,
      detalle: a.explicacion ?? undefined, enlace: `/facturas/${a.factura_id}` });
  }
  for (const a of alertas.data ?? []) ev.push({ id: `al-${a.id}`, momento: a.creado_en, tipo: "alerta", cocinaId: a.cocina_id,
    texto: `Administración recibió una alerta${a.prioridad === "alta" ? " de prioridad alta" : ""}: ${a.tipo}`, detalle: a.motivo,
    enlace: a.factura_id ? `/facturas/${a.factura_id}` : "/alertas", nivel: a.prioridad === "alta" ? "rojo" : "amarillo" });
  for (const d of decisiones.data ?? []) {
    const f = d.facturas as unknown as { cocina_id: string; ncf: string | null; nombre_proveedor: string | null } | null;
    const quien = (d.usuarios as unknown as { nombre_completo: string } | null)?.nombre_completo ?? "Administración";
    const verbo = d.estado_nuevo === "aprobada" ? "aprobó" : d.estado_nuevo === "rechazada" ? "rechazó" : `cambió a “${d.estado_nuevo.replaceAll("_", " ")}”`;
    ev.push({ id: `d-${d.id}`, momento: d.creado_en, tipo: "decision", cocinaId: f?.cocina_id ?? null, nivel: d.estado_nuevo === "aprobada" ? "verde" : d.estado_nuevo === "rechazada" ? "rojo" : undefined,
      texto: `${quien} ${verbo} la factura${f?.nombre_proveedor ? ` de ${f.nombre_proveedor}` : ""}${f?.ncf ? ` (${f.ncf})` : ""}`, detalle: d.motivo ?? undefined, enlace: `/facturas/${d.factura_id}` });
  }
  for (const o of observaciones.data ?? []) {
    const enc = (o.encargados as unknown as { nombre_completo: string } | null)?.nombre_completo ?? "el encargado";
    ev.push({ id: `o-${o.id}`, momento: o.creado_en, tipo: "observacion", cocinaId: o.cocina_id,
      texto: o.respuesta_a ? `${enc} respondió una observación` : o.solicita_correccion ? `Administración pidió una corrección a ${enc}` : `Administración envió una observación a ${enc}`,
      detalle: o.texto, enlace: o.factura_id ? `/facturas/${o.factura_id}` : undefined });
  }
  ev.sort((a, b) => (a.momento < b.momento ? 1 : -1));

  // ---- Resumen del período vigente por cocina ----
  const delPeriodo = filas.filter((f) => p && f.periodoId === p.id);
  const resumen: ResumenCocina[] = cocinas.filter((c) => !c.esEmpresa).map((c) => {
    const fs = delPeriodo.filter((f) => f.cocinaId === c.id && f.archivos > 0);
    return {
      cocinaId: c.id, envios: fs.length, archivos: fs.reduce((s, f) => s + f.archivos, 0), facturas: fs.reduce((s, f) => s + f.facturas, 0),
      pendientes: fs.reduce((s, f) => s + f.pendientes, 0), observados: fs.reduce((s, f) => s + f.observados, 0),
      ultimo: fs.length ? max(...fs.map((f) => f.ultimoMovimiento)) : null, aTiempo: fs.some((f) => f.deEncargado && !f.fueraDePlazo), tarde: fs.some((f) => f.deEncargado && f.fueraDePlazo),
    };
  });

  return {
    cocinas: cocinas as Cocina[],
    periodo: p ? { apertura: p.apertura, cierre: p.cierre, estado: p.estado } : null,
    envios: filas.filter((f) => f.recibidoEn >= desde).map(({ periodoId: _, deEncargado: __, ...f }) => f),
    eventos: ev.slice(0, 120),
    resumen,
    generado: new Date().toISOString(),
  };
}
