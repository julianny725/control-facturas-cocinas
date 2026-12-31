import "server-only";
import { crearClienteServidor } from "./supabase/server";
import { cargarCocinas } from "./datos";
import { cargarParaCocina } from "./datos-betaagro";
import { obtenerSesion } from "./sesion";
import { soloVacias } from "./ocr/vacias";
import type { Auditoria, DetalleFactura, DocumentoSinFactura, FilaFactura, LineaDetalle } from "./tipos-facturas";

type Uno<T> = T | null;
const POR_REVISAR = ["pendiente_revision", "datos_incompletos", "documento_ilegible", "posible_duplicado", "rnc_no_coincide", "fuera_del_corte"];
const nombre = (u: unknown) => (u as Uno<{ nombre_completo: string }>)?.nombre_completo ?? "Usuario del sistema";

export async function cargarFacturas() {
  const supabase = await crearClienteServidor();
  const cocinas = await cargarCocinas(supabase);
  const filas: FilaFactura[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await supabase.from("facturas")
      .select("id, codigo, cocina_id, estado, nombre_proveedor, rnc_proveedor, ncf, total_ocr, total_aprobado, fecha_emision, confianza_ocr, creado_en, categorias_gastos(nombre), documentos(envios(recibido_en, encargados(nombre_completo)))")
      .order("creado_en", { ascending: false }).range(desde, desde + 999);
    if (error) throw new Error(error.message);
    for (const f of data ?? []) {
      const env = (f.documentos as unknown as Uno<{ envios: Uno<{ recibido_en: string; encargados: Uno<{ nombre_completo: string }> }> }>)?.envios;
      filas.push({
        id: f.id, codigo: f.codigo, cocinaId: f.cocina_id, estado: f.estado, proveedor: f.nombre_proveedor, rnc: f.rnc_proveedor, ncf: f.ncf,
        total: f.total_aprobado ?? f.total_ocr, emision: f.fecha_emision, recibido: env?.recibido_en ?? f.creado_en, confianza: f.confianza_ocr,
        encargado: env?.encargados?.nombre_completo ?? "Administración", categoria: (f.categorias_gastos as unknown as Uno<{ nombre: string }>)?.nombre ?? null,
      });
    }
    if (!data || data.length < 1000) break;
  }

  const { data: sin, error: e2 } = await supabase.from("documentos")
    .select("id, nombre_original, cocina_id, subido_en, facturas!left(id), envios(encargados(nombre_completo)), lecturas_ocr(estado, error, intento, iniciado_en)")
    .is("facturas", null).order("subido_en").limit(500);
  if (e2) throw new Error(e2.message);
  // Facturas que quedaron vacías porque la lectura falló: siguen pendientes de leer.
  const { data: vacias, error: e3 } = await soloVacias(supabase.from("facturas")
    .select("documentos!inner(id, nombre_original, cocina_id, subido_en, envios(encargados(nombre_completo)), lecturas_ocr(estado, error, intento, iniciado_en))")).order("creado_en").limit(500);
  if (e3) throw new Error(e3.message);
  type Pendiente = Omit<NonNullable<typeof sin>[number], "facturas">;
  const pendientes: DocumentoSinFactura[] = [...(sin ?? []) as Pendiente[], ...(vacias ?? []).map((f) => f.documentos as unknown as Pendiente)].map((d) => {
    const ls = ((d.lecturas_ocr as unknown as { estado: string; error: string | null; intento: number; iniciado_en: string }[]) ?? []).sort((a, b) => b.intento - a.intento);
    return {
      id: d.id, nombre: d.nombre_original, cocinaId: d.cocina_id, recibido: d.subido_en,
      encargado: (d.envios as unknown as Uno<{ encargados: Uno<{ nombre_completo: string }> }>)?.encargados?.nombre_completo ?? "Administración",
      lectura: ls[0] ? { estado: ls[0].estado, error: ls[0].error, intento: ls[0].intento, iniciado: ls[0].iniciado_en } : null,
    };
  });
  return { cocinas, filas, pendientes };
}

export async function cargarFactura(id: string): Promise<DetalleFactura | null> {
  const supabase = await crearClienteServidor();
  const sesion = await obtenerSesion();
  const { data: f } = await supabase.from("facturas")
    .select("*, cocinas(*), periodos_semanales(estado), documentos(id, nombre_original, tipo_mime, ruta_storage, envios(recibido_en, fuera_de_plazo, encargado_id, encargados(nombre_completo)))")
    .eq("id", id).maybeSingle();
  if (!f) return null;
  const doc = f.documentos as unknown as { id: string; nombre_original: string; tipo_mime: string; ruta_storage: string; envios: Uno<{ recibido_en: string; fuera_de_plazo: boolean; encargado_id: string | null; encargados: Uno<{ nombre_completo: string }> }> };

  const sinDecidir = () => supabase.from("facturas").select("id, codigo", { count: "exact" }).in("estado", POR_REVISAR).neq("id", id).order("creado_en", { ascending: false });
  const [firmada, lineas, correcciones, decisiones, lecturas, observaciones, reemplaza, reemplazadaPor, categorias, auditoria, anterior, primera, destino] = await Promise.all([
    supabase.storage.from("documentos").createSignedUrl(doc.ruta_storage, 900),
    supabase.from("detalle_facturas").select("linea, descripcion, cantidad, unidad, precio_unitario, subtotal, itbis, descuento, anulada, confianza").eq("factura_id", id).order("linea"),
    supabase.from("correcciones_factura").select("campo, linea, valor_ocr, valor_anterior, valor_nuevo, motivo, creado_en, usuarios(nombre_completo)").eq("factura_id", id).order("creado_en", { ascending: false }),
    supabase.from("aprobaciones").select("estado_anterior, estado_nuevo, motivo, total_aprobado, creado_en, usuarios(nombre_completo)").eq("factura_id", id).order("creado_en", { ascending: false }),
    supabase.from("lecturas_ocr").select("estado, motor, intento, error, iniciado_en, terminado_en").eq("documento_id", doc.id).order("intento", { ascending: false }),
    supabase.from("observaciones").select("texto, creado_en, respuesta_a, usuarios(nombre_completo)").eq("documento_id", doc.id).order("creado_en"),
    f.reemplaza_factura_id ? supabase.from("facturas").select("id, codigo").eq("id", f.reemplaza_factura_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("facturas").select("id, codigo").eq("reemplaza_factura_id", id).limit(1).maybeSingle(),
    supabase.from("categorias_gastos").select("id, nombre").eq("activa", true).order("orden"),
    supabase.from("auditoria_vigente").select("semaforo, estado_sugerido, hallazgos, explicacion, creado_en").eq("factura_id", id).maybeSingle(),
    // La lista va de la más nueva a la más vieja: sigue la anterior en fecha y, al llegar al final, se vuelve al principio.
    sinDecidir().lt("creado_en", f.creado_en).limit(1).maybeSingle(),
    sinDecidir().limit(1),
    supabase.from("documentos").select("destino").eq("id", doc.id).maybeSingle(),
  ]);

  const deEmpresa = (f.cocinas as unknown as Uno<{ tipo?: string }>)?.tipo === "empresa";
  const compra = deEmpresa ? { paraCocina: (await cargarParaCocina(supabase, doc.id)).get(doc.id) ?? null, cocinas: await cargarCocinas(supabase) } : null;
  const o = (f.datos_ocr ?? {}) as Record<string, unknown>;
  const p = sesion?.permisos ?? new Set<string>();
  return {
    id: f.id, codigo: f.codigo, estado: f.estado, cocinaId: f.cocina_id, cocinaNombre: (f.cocinas as unknown as Uno<{ nombre: string }>)?.nombre ?? "", compra,
    encargado: doc.envios?.encargados?.nombre_completo ?? "administración", deEncargado: !!doc.envios?.encargado_id, recibido: doc.envios?.recibido_en ?? f.creado_en, fueraDePlazo: !!doc.envios?.fuera_de_plazo,
    documento: { id: doc.id, nombre: doc.nombre_original, tipo: doc.tipo_mime, url: firmada.data?.signedUrl ?? null },
    valores: {
      nombre_proveedor: f.nombre_proveedor, razon_social_proveedor: f.razon_social_proveedor, rnc_proveedor: f.rnc_proveedor,
      razon_social_comprador: f.razon_social_comprador, rnc_comprador: f.rnc_comprador, ncf: f.ncf, numero_factura: f.numero_factura,
      tipo_comprobante: f.tipo_comprobante, fecha_emision: f.fecha_emision, fecha_vencimiento: f.fecha_vencimiento,
      subtotal: num(f.subtotal), descuentos: num(f.descuentos), itbis: num(f.itbis), total_ocr: num(f.total_ocr), categoria_id: f.categoria_id,
    },
    totalAprobado: num(f.total_aprobado), confianza: num(f.confianza_ocr),
    ocr: {
      motor: (o.motor as string) ?? null, respaldo: !!o.respaldo, leidoEn: (o.leido_en as string) ?? null, tipoDocumento: (o.tipo_documento as string) ?? null,
      legible: typeof o.legible === "boolean" ? o.legible : null, motivoIlegible: (o.motivo_ilegible as string) ?? null, moneda: (o.moneda as string) ?? null,
      otrosCargos: num(o.otros_cargos), campos: (o.campos as DetalleFactura["ocr"]["campos"]) ?? {}, verificaciones: (o.verificaciones as DetalleFactura["ocr"]["verificaciones"]) ?? [],
      avisos: (o.avisos as string[]) ?? [], faltantes: (o.faltantes as string[]) ?? [], observaciones: (o.observaciones as string[]) ?? [], duplicadoDe: (o.duplicado_de as string) ?? null,
    },
    lineas: ((lineas.data ?? []) as LineaDetalle[]).map((l) => ({ ...l, cantidad: num(l.cantidad), precio_unitario: num(l.precio_unitario), subtotal: num(l.subtotal), itbis: num(l.itbis), descuento: num(l.descuento), confianza: num(l.confianza) })),
    correcciones: (correcciones.data ?? []).map((c) => ({ campo: c.campo, linea: c.linea, valorOcr: c.valor_ocr, anterior: c.valor_anterior, nuevo: c.valor_nuevo, motivo: c.motivo, usuario: nombre(c.usuarios), fecha: c.creado_en })),
    decisiones: (decisiones.data ?? []).map((d) => ({ anterior: d.estado_anterior, nuevo: d.estado_nuevo, motivo: d.motivo, total: num(d.total_aprobado), usuario: nombre(d.usuarios), fecha: d.creado_en })),
    lecturas: (lecturas.data ?? []).map((l) => ({ estado: l.estado, motor: l.motor, intento: l.intento, error: l.error, iniciado: l.iniciado_en, terminado: l.terminado_en })),
    observaciones: (observaciones.data ?? []).map((x) => ({ texto: x.texto, fecha: x.creado_en, autor: nombre(x.usuarios), esRespuesta: !!x.respuesta_a })),
    reemplazaA: reemplaza.data ?? null, reemplazadaPor: reemplazadaPor.data ?? null,
    categorias: categorias.data ?? [],
    auditoria: auditoria.data ? {
      semaforo: auditoria.data.semaforo, sugerido: auditoria.data.estado_sugerido, hallazgos: auditoria.data.hallazgos as Auditoria["hallazgos"],
      explicacion: auditoria.data.explicacion, fecha: auditoria.data.creado_en,
    } : null,
    permisos: { corregir: p.has("facturas.corregir"), revisar: p.has("facturas.revisar"), aprobar: p.has("facturas.aprobar"), procesar: p.has("documentos.recibir") || p.has("facturas.revisar"), excepcion: p.has("periodos.gestionar"), destino: p.has("caja_chica.gestionar") },
    destino: destino.data?.destino ?? null,
    semanaCerrada: (f.periodos_semanales as unknown as Uno<{ estado: string }>)?.estado === "cerrado",
    siguiente: anterior.data ?? primera.data?.[0] ?? null, porRevisar: primera.count ?? 0,
  };
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export type FilaAuditoria = {
  facturaId: string; codigo: string; cocinaId: string; estado: string; proveedor: string | null; ncf: string | null; total: number | null;
  semaforo: Auditoria["semaforo"]; sugerido: string; hallazgos: Auditoria["hallazgos"]; fecha: string;
};

/** Facturas sin decisión final con su auditoría más reciente. */
export async function cargarAuditoria() {
  const supabase = await crearClienteServidor();
  const sesion = await obtenerSesion();
  const cocinas = await cargarCocinas(supabase);
  const filas: FilaAuditoria[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await supabase.from("auditoria_vigente")
      .select("factura_id, semaforo, estado_sugerido, hallazgos, creado_en, facturas!inner(codigo, cocina_id, estado, nombre_proveedor, ncf, total_ocr)")
      .not("facturas.estado", "in", "(aprobada,rechazada)")
      .order("creado_en", { ascending: false }).range(desde, desde + 999);
    if (error) throw new Error(error.message);
    for (const a of data ?? []) {
      const f = a.facturas as unknown as { codigo: string; cocina_id: string; estado: string; nombre_proveedor: string | null; ncf: string | null; total_ocr: number | null };
      filas.push({
        facturaId: a.factura_id, codigo: f.codigo, cocinaId: f.cocina_id, estado: f.estado, proveedor: f.nombre_proveedor, ncf: f.ncf,
        total: f.total_ocr === null ? null : Number(f.total_ocr), semaforo: a.semaforo, sugerido: a.estado_sugerido,
        hallazgos: a.hallazgos as Auditoria["hallazgos"], fecha: a.creado_en,
      });
    }
    if (!data || data.length < 1000) break;
  }
  return { cocinas, filas, puedeAuditar: !!sesion?.permisos.has("facturas.revisar") };
}
