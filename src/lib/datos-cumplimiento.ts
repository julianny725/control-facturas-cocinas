import "server-only";
import { crearClienteServidor } from "@/lib/supabase/server";
import { cargarCocinas } from "@/lib/datos";
import { OBSERVADOS } from "@/lib/datos-monitoreo";

export type EstadoSemana = "a_tiempo" | "tarde" | "no_envio" | "en_curso" | "sin_encargado";
export type Semana = { id: string; apertura: string; cierre: string; enCurso: boolean };
export type Celda = { estado: EstadoSemana; envios: number; archivos: number; facturas: number; observados: number; correcciones: number; primerEnvio: string | null };
export type FilaEncargado = { id: string; nombre: string; cocinaId: string; estadoAcceso: string; semanas: Record<string, Celda> };

const vacia = (estado: EstadoSemana): Celda => ({ estado, envios: 0, archivos: 0, facturas: 0, observados: 0, correcciones: 0, primerEnvio: null });

/**
 * Cumplimiento por semana con las fechas reales de apertura y cierre de cada período.
 * A tiempo: al menos un envío con archivos antes del cierre. Tarde: solo envíos después del cierre.
 * La semana en curso no cuenta para el porcentaje hasta que cierre (salvo que ya se haya enviado a tiempo).
 */
export async function cargarCumplimiento(numSemanas: number) {
  const supabase = await crearClienteServidor();
  await supabase.rpc("periodo_actual", {}); // asegura que exista el período vigente
  const ahora = new Date().toISOString();
  const [cocinas, periodos, encargados] = await Promise.all([
    cargarCocinas(supabase, { soloCocinas: true }),
    supabase.from("periodos_semanales").select("id, apertura, cierre").is("cocina_id", null).lte("apertura", ahora).order("apertura", { ascending: false }).limit(numSemanas),
    supabase.from("encargados").select("id, nombre_completo, cocina_id, estado_acceso, fecha_registro").order("nombre_completo"),
  ]);
  if (periodos.error) throw new Error(periodos.error.message);
  const semanas: Semana[] = (periodos.data ?? []).reverse().map((p) => ({ id: p.id, apertura: p.apertura, cierre: p.cierre, enCurso: p.cierre > ahora }));
  const ids = semanas.map((s) => s.id);

  const [envios, observ] = ids.length ? await Promise.all([
    supabase.from("envios").select("id, cocina_id, encargado_id, periodo_id, recibido_en, cantidad_archivos, fuera_de_plazo, envio_corregido_id, documentos(id, documento_original_id, facturas(estado))")
      .in("periodo_id", ids).not("encargado_id", "is", null).gt("cantidad_archivos", 0).order("recibido_en").limit(5000),
    supabase.from("observaciones").select("encargado_id, cocina_id, creado_en").eq("solicita_correccion", true)
      .gte("creado_en", semanas[0].apertura).limit(5000),
  ]) : [{ data: [], error: null }, { data: [], error: null }];
  if (envios.error) throw new Error(envios.error.message);

  type Env = NonNullable<typeof envios.data>[number];
  const factDe = (e: Env) => ((e.documentos ?? []) as unknown as { documento_original_id: string | null; facturas: { estado: string } | { estado: string }[] | null }[]);

  function celda(lista: Env[], semana: Semana, tieneEncargado: boolean): Celda {
    if (!tieneEncargado) return vacia("sin_encargado");
    if (!lista.length) return vacia(semana.enCurso ? "en_curso" : "no_envio");
    const docs = lista.flatMap(factDe);
    const fs = docs.flatMap((d) => (Array.isArray(d.facturas) ? d.facturas : d.facturas ? [d.facturas] : []));
    return {
      estado: lista.some((e) => !e.fuera_de_plazo) ? "a_tiempo" : "tarde",
      envios: lista.length, archivos: lista.reduce((s, e) => s + e.cantidad_archivos, 0), facturas: fs.length,
      observados: fs.filter((f) => OBSERVADOS.includes(f.estado)).length,
      correcciones: lista.filter((e) => e.envio_corregido_id).length + docs.filter((d) => d.documento_original_id).length,
      primerEnvio: lista[0].recibido_en,
    };
  }

  const encs = encargados.data ?? [];
  // Una cocina "tiene encargado" en una semana si alguno estaba registrado antes del cierre.
  const conEncargado = (cocinaId: string, s: Semana) => encs.some((e) => e.cocina_id === cocinaId && e.fecha_registro <= s.cierre);

  const porCocina = cocinas.map((c) => {
    const celdas: Record<string, Celda> = {};
    for (const s of semanas) celdas[s.id] = celda((envios.data ?? []).filter((e) => e.cocina_id === c.id && e.periodo_id === s.id), s, conEncargado(c.id, s));
    const evaluadas = semanas.filter((s) => !["sin_encargado", "en_curso"].includes(celdas[s.id].estado));
    const aTiempo = evaluadas.filter((s) => celdas[s.id].estado === "a_tiempo").length;
    const solicitudes = (observ.data ?? []).filter((o) => o.cocina_id === c.id).length;
    return {
      cocinaId: c.id, celdas, evaluadas: evaluadas.length, aTiempo,
      tarde: evaluadas.filter((s) => celdas[s.id].estado === "tarde").length,
      noEnvio: evaluadas.filter((s) => celdas[s.id].estado === "no_envio").length,
      porcentaje: evaluadas.length ? Math.round((aTiempo / evaluadas.length) * 100) : null,
      solicitudesCorreccion: solicitudes,
    };
  });

  const porEncargado: FilaEncargado[] = encs.map((e) => {
    const semanasE: Record<string, Celda> = {};
    for (const s of semanas) {
      const registrado = e.fecha_registro <= s.cierre;
      semanasE[s.id] = celda((envios.data ?? []).filter((x) => x.encargado_id === e.id && x.periodo_id === s.id), s, registrado);
    }
    return { id: e.id, nombre: e.nombre_completo, cocinaId: e.cocina_id, estadoAcceso: e.estado_acceso, semanas: semanasE };
  });

  return { cocinas, semanas, porCocina, porEncargado, generado: ahora };
}
