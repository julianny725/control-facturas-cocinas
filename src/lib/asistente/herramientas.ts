import "server-only";
import { z } from "zod/v4";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { crearClienteServidor } from "@/lib/supabase/server";

type Cliente = Awaited<ReturnType<typeof crearClienteServidor>>;

/**
 * Herramientas de solo lectura del asistente. Todas consultan con la sesión del usuario,
 * así que RLS limita los datos a las cocinas que ese usuario puede ver. Ninguna modifica nada.
 */

const OBSERVADOS = ["rnc_no_coincide", "fuera_del_corte", "posible_duplicado", "documento_ilegible", "datos_incompletos"];
const ESTADOS = ["aprobada", "pendiente_revision", "rechazada", ...OBSERVADOS] as const;
const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Fecha AAAA-MM-DD (hora de República Dominicana)");
const r2 = (n: number) => Math.round(n * 100) / 100;

type Contexto = {
  supabase: Cliente;
  cocinas: { id: string; codigo: string; nombre: string }[];
  /** Ids de facturas que aparecieron en resultados: solo estas se pueden citar. */
  facturasVistas: Map<string, string>;
};

const cocinaPorCodigo = (ctx: Contexto, codigo?: string) => (codigo ? ctx.cocinas.find((c) => c.codigo === codigo.toUpperCase()) : undefined);
const nombreCocina = (ctx: Contexto, id: string) => ctx.cocinas.find((c) => c.id === id)?.codigo ?? "?";

type FilaF = {
  id: string; codigo: string; cocina_id: string; nombre_proveedor: string | null; rnc_proveedor: string | null; rnc_comprador: string | null; ncf: string | null;
  numero_factura: string | null; fecha_emision: string | null; creado_en: string; total_ocr: number | null; total_aprobado: number | null; estado: string; semaforo: string;
  categorias_gastos: { nombre: string } | null;
};

async function leerFacturas(ctx: Contexto, f: {
  cocina?: string; desde?: string; hasta?: string; estados?: string[]; semaforo?: string; proveedor?: string; rnc_proveedor?: string; ncf?: string; categoria?: string; ids?: string[]; sinFechaRecibidas?: [string, string];
}) {
  const filas: FilaF[] = [];
  if (f.ids && !f.ids.length) return filas;
  for (let desde = 0; desde < 20000; desde += 1000) {
    let q = ctx.supabase.from("facturas")
      .select("id, codigo, cocina_id, nombre_proveedor, rnc_proveedor, rnc_comprador, ncf, numero_factura, fecha_emision, creado_en, total_ocr, total_aprobado, estado, semaforo, categorias_gastos(nombre)")
      .order("fecha_emision", { ascending: false, nullsFirst: false }).range(desde, desde + 999);
    const c = cocinaPorCodigo(ctx, f.cocina);
    if (f.cocina && !c) throw new Error(`Código de cocina desconocido: ${f.cocina}. Use uno de: ${ctx.cocinas.map((x) => x.codigo).join(", ")}`);
    if (c) q = q.eq("cocina_id", c.id);
    if (f.desde) q = q.gte("fecha_emision", f.desde);
    if (f.hasta) q = q.lte("fecha_emision", f.hasta);
    if (f.estados?.length) q = q.in("estado", f.estados);
    if (f.semaforo) q = q.eq("semaforo", f.semaforo);
    if (f.proveedor) q = q.ilike("nombre_proveedor", `%${f.proveedor.replace(/[%_,()]/g, " ")}%`);
    if (f.rnc_proveedor) q = q.eq("rnc_proveedor", f.rnc_proveedor.replace(/\D/g, ""));
    if (f.ncf) q = q.eq("ncf", f.ncf.toUpperCase().replace(/[^A-Z0-9]/g, ""));
    if (f.ids?.length) q = q.in("id", f.ids.slice(0, 300));
    if (f.sinFechaRecibidas) q = q.is("fecha_emision", null).gte("creado_en", `${f.sinFechaRecibidas[0]}T04:00:00Z`).lte("creado_en", `${f.sinFechaRecibidas[1]}T23:59:59-04:00`);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    filas.push(...((data ?? []) as unknown as FilaF[]));
    if (!data || data.length < 1000) break;
  }
  const cat = f.categoria?.toLowerCase();
  return cat ? filas.filter((x) => x.categorias_gastos?.nombre.toLowerCase().includes(cat)) : filas;
}

function fichaFactura(ctx: Contexto, x: FilaF) {
  ctx.facturasVistas.set(x.id, `${x.codigo}${x.nombre_proveedor ? ` · ${x.nombre_proveedor}` : ""}`);
  return {
    id: x.id, codigo: x.codigo, cocina: nombreCocina(ctx, x.cocina_id), proveedor: x.nombre_proveedor, rnc_proveedor: x.rnc_proveedor, rnc_comprador: x.rnc_comprador,
    ncf: x.ncf, numero: x.numero_factura, fecha_emision: x.fecha_emision, recibida: x.creado_en.slice(0, 10), estado: x.estado, semaforo: x.semaforo,
    total_leido_ocr: x.total_ocr, total_aprobado: x.total_aprobado, categoria: x.categorias_gastos?.nombre ?? null,
  };
}

export function crearHerramientas(ctx: Contexto) {
  const buscarFacturas = betaZodTool({
    name: "buscar_facturas",
    description: "Lista facturas reales con filtros. Devuelve hasta `limite` filas (las más recientes por fecha de emisión) y el total de coincidencias. Úsela para mostrar, contar o revisar facturas concretas.",
    inputSchema: z.object({
      cocina: z.string().optional().describe("Código de cocina: SDV, VRN, HLT, NSP, ONG o GBC"),
      desde: fecha.optional(), hasta: fecha.optional(),
      estados: z.array(z.enum(ESTADOS)).optional().describe("Estados administrativos a incluir"),
      semaforo: z.enum(["verde", "amarillo", "rojo"]).optional(),
      proveedor: z.string().optional().describe("Parte del nombre del suplidor"),
      rnc_proveedor: z.string().optional(), ncf: z.string().optional(), categoria: z.string().optional().describe("Parte del nombre de la categoría de gasto"),
      limite: z.number().int().min(1).max(100).optional(),
    }),
    run: async (i) => {
      const filas = await leerFacturas(ctx, i);
      return JSON.stringify({ total_coincidencias: filas.length, mostradas: Math.min(filas.length, i.limite ?? 30), facturas: filas.slice(0, i.limite ?? 30).map((x) => fichaFactura(ctx, x)) });
    },
  });

  const resumenGastos = betaZodTool({
    name: "resumen_gastos",
    description: "Suma importes de facturas por cocina, categoría, suplidor, semana, mes o estado, en un rango de fechas de emisión. Separa siempre: aprobado (total aprobado por administración), pendiente de revisión y observado (estos dos con el total leído automáticamente, no aprobado). Excluye de las sumas las rechazadas y los posibles duplicados (se informan aparte). Las facturas sin fecha de emisión se informan aparte.",
    inputSchema: z.object({
      desde: fecha, hasta: fecha,
      agrupar_por: z.enum(["cocina", "categoria", "suplidor", "semana", "mes", "estado"]),
      cocina: z.string().optional(), categoria: z.string().optional(), proveedor: z.string().optional(),
    }),
    run: async (i) => {
      const filas = await leerFacturas(ctx, { cocina: i.cocina, desde: i.desde, hasta: i.hasta, categoria: i.categoria, proveedor: i.proveedor });
      const sinFecha = await leerFacturas(ctx, { cocina: i.cocina, categoria: i.categoria, proveedor: i.proveedor, sinFechaRecibidas: [i.desde, i.hasta] });
      const clave = (x: FilaF) => {
        switch (i.agrupar_por) {
          case "cocina": return nombreCocina(ctx, x.cocina_id);
          case "categoria": return x.categorias_gastos?.nombre ?? "Sin categoría";
          case "suplidor": return x.nombre_proveedor ?? (x.rnc_proveedor ? `RNC ${x.rnc_proveedor}` : "Suplidor sin identificar");
          case "mes": return x.fecha_emision!.slice(0, 7);
          case "estado": return x.estado;
          case "semana": {
            const d = new Date(`${x.fecha_emision}T12:00:00Z`);
            d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
            return `semana del ${d.toISOString().slice(0, 10)}`;
          }
        }
      };
      const grupos = new Map<string, { aprobado: number; facturas_aprobadas: number; pendiente_ocr: number; facturas_pendientes: number; observado_ocr: number; facturas_observadas: number; ids: string[] }>();
      const excluidas = { rechazadas: 0, posibles_duplicados: 0 };
      for (const x of filas) {
        if (x.estado === "rechazada") { excluidas.rechazadas++; continue; }
        if (x.estado === "posible_duplicado") { excluidas.posibles_duplicados++; continue; }
        const k = clave(x);
        const g = grupos.get(k) ?? { aprobado: 0, facturas_aprobadas: 0, pendiente_ocr: 0, facturas_pendientes: 0, observado_ocr: 0, facturas_observadas: 0, ids: [] };
        if (x.estado === "aprobada") { g.aprobado += Number(x.total_aprobado ?? 0); g.facturas_aprobadas++; }
        else if (x.estado === "pendiente_revision") { g.pendiente_ocr += Number(x.total_ocr ?? 0); g.facturas_pendientes++; }
        else { g.observado_ocr += Number(x.total_ocr ?? 0); g.facturas_observadas++; }
        g.ids.push(x.id);
        ctx.facturasVistas.set(x.id, `${x.codigo}${x.nombre_proveedor ? ` · ${x.nombre_proveedor}` : ""}`);
        grupos.set(k, g);
      }
      const lista = [...grupos.entries()].map(([grupo, g]) => ({ grupo, aprobado: r2(g.aprobado), facturas_aprobadas: g.facturas_aprobadas, pendiente_leido_ocr: r2(g.pendiente_ocr), facturas_pendientes: g.facturas_pendientes, observado_leido_ocr: r2(g.observado_ocr), facturas_observadas: g.facturas_observadas, ids_facturas: g.ids.slice(0, 40) }))
        .sort((a, b) => b.aprobado + b.pendiente_leido_ocr + b.observado_leido_ocr - (a.aprobado + a.pendiente_leido_ocr + a.observado_leido_ocr));
      const tot = lista.reduce((s, g) => ({ aprobado: s.aprobado + g.aprobado, pendiente: s.pendiente + g.pendiente_leido_ocr, observado: s.observado + g.observado_leido_ocr }), { aprobado: 0, pendiente: 0, observado: 0 });

      // Notas de crédito aprobadas en el período (se restan del aprobado para el neto)
      let ncQ = ctx.supabase.from("notas_credito").select("id, cocina_id, monto, factura_original_id").eq("estado", "aprobada").gte("fecha", i.desde).lte("fecha", i.hasta);
      const c = cocinaPorCodigo(ctx, i.cocina);
      if (c) ncQ = ncQ.eq("cocina_id", c.id);
      const { data: nc } = await ncQ;
      const creditos = r2((nc ?? []).reduce((s, n) => s + Number(n.monto), 0));
      return JSON.stringify({
        periodo: { desde: i.desde, hasta: i.hasta, segun: "fecha de emisión" }, agrupado_por: i.agrupar_por, grupos: lista,
        totales: { aprobado: r2(tot.aprobado), notas_credito_aprobadas: creditos, aprobado_neto: r2(tot.aprobado - creditos), pendiente_leido_ocr: r2(tot.pendiente), observado_leido_ocr: r2(tot.observado) },
        excluidas_de_las_sumas: excluidas,
        facturas_sin_fecha_de_emision_recibidas_en_el_periodo: sinFecha.length,
        nota: "La categoría y el suplidor se toman de la factura completa. Lo pendiente y observado es lo leído automáticamente: no es gasto aprobado.",
      });
    },
  });

  const estadoEnvios = betaZodTool({
    name: "estado_envios",
    description: "Para la semana de corte que contiene la fecha dada (por defecto, la semana actual): qué cocinas y encargados enviaron a tiempo, tarde o no enviaron, con número de envíos y archivos. Usa las fechas reales de apertura y cierre.",
    inputSchema: z.object({ fecha: fecha.optional() }),
    run: async (i) => {
      const momento = i.fecha ? `${i.fecha}T16:00:00Z` : new Date().toISOString();
      const { data: p, error } = await ctx.supabase.rpc("periodo_actual", { p_momento: momento });
      if (error || !p) throw new Error(error?.message ?? "No se encontró el período.");
      const per = p as { id: string; apertura: string; cierre: string; estado: string };
      const [{ data: envios }, { data: encs }] = await Promise.all([
        ctx.supabase.from("envios").select("cocina_id, encargado_id, recibido_en, cantidad_archivos, fuera_de_plazo").eq("periodo_id", per.id).not("encargado_id", "is", null).gt("cantidad_archivos", 0),
        ctx.supabase.from("encargados").select("id, nombre_completo, cocina_id, estado_acceso"),
      ]);
      const cerrado = per.cierre < new Date().toISOString();
      const estado = (l: { fuera_de_plazo: boolean }[]) => (!l.length ? (cerrado ? "no_envio" : "sin_envio_todavia") : l.some((e) => !e.fuera_de_plazo) ? "a_tiempo" : "tarde");
      return JSON.stringify({
        periodo: { apertura: per.apertura, cierre: per.cierre, cerrado },
        cocinas: ctx.cocinas.map((c) => {
          const l = (envios ?? []).filter((e) => e.cocina_id === c.id);
          return { cocina: c.codigo, nombre: c.nombre, estado: estado(l), envios: l.length, archivos: l.reduce((s, e) => s + e.cantidad_archivos, 0), primer_envio: l.map((e) => e.recibido_en).sort()[0] ?? null };
        }),
        encargados_activos: (encs ?? []).filter((e) => e.estado_acceso === "activo").map((e) => {
          const l = (envios ?? []).filter((x) => x.encargado_id === e.id);
          return { nombre: e.nombre_completo, cocina: nombreCocina(ctx, e.cocina_id), estado: estado(l), envios: l.length };
        }),
      });
    },
  });

  const hallazgos = betaZodTool({
    name: "facturas_con_hallazgo",
    description: "Facturas cuya auditoría vigente tiene un hallazgo concreto. Códigos útiles: rnc_comprador_no_autorizado, rnc_comprador_falta, rnc_proveedor_es_empresa, rnc_proveedor_digito, rnc_comprador_digito, fuera_del_corte, fecha_futura, fecha_antigua, recibida_fuera_de_plazo, ncf_duplicado, numero_duplicado, monto_similar, archivo_identico, ncf_vencido, ncf_consumo, montos_no_cuadran, itbis_alto, total_falta, proveedor_nuevo.",
    inputSchema: z.object({ codigos: z.array(z.string()).min(1), cocina: z.string().optional(), desde: fecha.optional(), hasta: fecha.optional(), limite: z.number().int().min(1).max(100).optional() }),
    run: async (i) => {
      const { data, error } = await ctx.supabase.from("auditoria_vigente").select("factura_id, semaforo, hallazgos, explicacion").limit(5000);
      if (error) throw new Error(error.message);
      const coinciden = (data ?? []).filter((a) => ((a.hallazgos ?? []) as { codigo: string }[]).some((h) => i.codigos.includes(h.codigo)));
      const filas = await leerFacturas(ctx, { ids: coinciden.map((a) => a.factura_id), cocina: i.cocina, desde: i.desde, hasta: i.hasta });
      const porId = new Map(coinciden.map((a) => [a.factura_id, a]));
      return JSON.stringify({
        total_coincidencias: filas.length,
        facturas: filas.slice(0, i.limite ?? 30).map((x) => {
          const a = porId.get(x.id)!;
          return { ...fichaFactura(ctx, x), hallazgos: ((a.hallazgos ?? []) as { codigo: string; mensaje?: string; gravedad?: string }[]).filter((h) => i.codigos.includes(h.codigo)) };
        }),
      });
    },
  });

  const alertas = betaZodTool({
    name: "consultar_alertas",
    description: "Alertas del centro de alertas, con filtros. Por defecto solo las no resueltas (nueva, revisada, escalada).",
    inputSchema: z.object({
      estados: z.array(z.enum(["nueva", "revisada", "justificada", "resuelta", "escalada"])).optional(),
      prioridad: z.enum(["alta", "media", "baja"]).optional(), tipo: z.string().optional().describe("Parte del tipo, p. ej. 'precio' o 'duplicado'"),
      cocina: z.string().optional(), desde: fecha.optional(), limite: z.number().int().min(1).max(100).optional(),
    }),
    run: async (i) => {
      let q = ctx.supabase.from("alertas").select("id, tipo, prioridad, motivo, accion_recomendada, estado, cocina_id, factura_id, creado_en", { count: "exact" })
        .in("estado", i.estados ?? ["nueva", "revisada", "escalada"]).order("creado_en", { ascending: false }).limit(i.limite ?? 30);
      const c = cocinaPorCodigo(ctx, i.cocina);
      if (c) q = q.eq("cocina_id", c.id);
      if (i.prioridad) q = q.eq("prioridad", i.prioridad);
      if (i.tipo) q = q.ilike("tipo", `%${i.tipo.replace(/[%_,()]/g, " ")}%`);
      if (i.desde) q = q.gte("creado_en", `${i.desde}T04:00:00Z`);
      const { data, error, count } = await q;
      if (error) throw new Error(error.message);
      for (const a of data ?? []) if (a.factura_id) ctx.facturasVistas.set(a.factura_id, `Factura de la alerta “${a.tipo}”`);
      return JSON.stringify({ total: count ?? 0, alertas: (data ?? []).map((a) => ({ ...a, cocina_id: undefined, cocina: a.cocina_id ? nombreCocina(ctx, a.cocina_id) : null })) });
    },
  });

  const precios = betaZodTool({
    name: "variacion_precios",
    description: "Historial de precios unitarios de facturas aprobadas (misma unidad). Para cada producto y suplidor compara el último precio con el promedio anterior. Puede filtrar por producto, suplidor o cocina.",
    inputSchema: z.object({ producto: z.string().optional(), proveedor: z.string().optional(), cocina: z.string().optional(), desde: fecha.optional() }),
    run: async (i) => {
      let q = ctx.supabase.from("historial_precios").select("producto_normalizado, unidad_normalizada, precio_unitario, fecha, cocina_id, factura_id, proveedores(nombre_comercial, razon_social, rnc)").order("fecha").limit(5000);
      if (i.producto) q = q.ilike("producto_normalizado", `%${i.producto.replace(/[%_,()]/g, " ")}%`);
      const c = cocinaPorCodigo(ctx, i.cocina);
      if (c) q = q.eq("cocina_id", c.id);
      if (i.desde) q = q.gte("fecha", i.desde);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      type P = { nombre_comercial: string | null; razon_social: string | null; rnc: string } | null;
      const nombreProv = (p: P) => p?.nombre_comercial ?? p?.razon_social ?? (p ? `RNC ${p.rnc}` : "Sin suplidor registrado");
      const filtradas = (data ?? []).filter((x) => !i.proveedor || nombreProv(x.proveedores as unknown as P).toLowerCase().includes(i.proveedor.toLowerCase()));
      const grupos = new Map<string, typeof filtradas>();
      for (const x of filtradas) {
        const k = `${x.producto_normalizado}|${x.unidad_normalizada}|${nombreProv(x.proveedores as unknown as P)}`;
        grupos.set(k, [...(grupos.get(k) ?? []), x]);
      }
      const res = [...grupos.entries()].map(([k, l]) => {
        const [producto, unidad, suplidor] = k.split("|");
        const ultimo = l.at(-1)!;
        const previos = l.slice(0, -1);
        const prom = previos.length ? previos.reduce((s, x) => s + Number(x.precio_unitario), 0) / previos.length : null;
        ctx.facturasVistas.set(ultimo.factura_id, `Factura del último precio de ${producto}`);
        return {
          producto, unidad, suplidor, registros: l.length, ultimo_precio: Number(ultimo.precio_unitario), fecha_ultimo: ultimo.fecha, cocina_ultimo: nombreCocina(ctx, ultimo.cocina_id),
          promedio_anterior: prom === null ? null : r2(prom), variacion_porcentual: prom ? r2((Number(ultimo.precio_unitario) / prom - 1) * 100) : null, id_factura_ultimo: ultimo.factura_id,
        };
      }).sort((a, b) => (b.variacion_porcentual ?? -1e9) - (a.variacion_porcentual ?? -1e9));
      return JSON.stringify({ productos_y_suplidores: res.slice(0, 60), nota: "Solo precios de facturas aprobadas, comparados en la misma unidad." });
    },
  });

  return [buscarFacturas, resumenGastos, estadoEnvios, hallazgos, alertas, precios];
}
