import "server-only";
import { colorCocina, ESTADO_DESDE_BD, type Cocina } from "./cocinas";
import { preciosPorSemana } from "./precios-tablero";
import type { Actividad, Alerta, Encargado, Entrega, Factura } from "./demo-data";
import { crearClienteServidor } from "./supabase/server";

type Cliente = Awaited<ReturnType<typeof crearClienteServidor>>;
const PAGINA = 1000;

/** Lee todas las filas de una consulta paginando (Supabase limita a 1000 por solicitud). */
async function todas<T>(consulta: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const filas: T[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await consulta(desde, desde + PAGINA - 1);
    if (error) throw new Error(error.message);
    filas.push(...(data ?? []));
    if (!data || data.length < PAGINA) return filas;
  }
}

/** Las seis cocinas y, al final, Betaagro. «*» porque la columna tipo llega con betaagro.sql. */
export async function cargarCocinas(supabase: Cliente, { soloCocinas = false } = {}): Promise<Cocina[]> {
  const { data, error } = await supabase.from("cocinas").select("*").eq("activa", true).order("codigo");
  if (error) throw new Error(error.message);
  const orden = ["SDV", "VRN", "HLT", "NSP", "ONG", "GBC"];
  const lugar = (c: string) => (orden.includes(c) ? orden.indexOf(c) : orden.length);
  return (data ?? [])
    .filter((c) => !soloCocinas || c.tipo !== "empresa")
    .sort((a, b) => lugar(a.codigo) - lugar(b.codigo))
    .map((c) => ({
      id: c.id, codigo: c.codigo, nombre: c.nombre, provincia: c.provincia, color: colorCocina(c.codigo), esEmpresa: c.tipo === "empresa",
      nombreCorto: c.nombre.replace(/^Cocina\s+/i, "").replace(/\s+(SRL|Corporation SRL|Investments SRL|Services SRL)$/i, "").replace(/^Grupo\s+/, ""),
    }));
}

const PRIORIDAD: Record<string, Alerta["prioridad"]> = { alta: "Alta", media: "Media", baja: "Baja" };
const ESTADO_ALERTA: Record<string, Alerta["estado"]> = { nueva: "Nueva", revisada: "Revisada", justificada: "Justificada", resuelta: "Resuelta", escalada: "Escalada" };
const TIPO_ACT = (entidad: string): Actividad["tipo"] =>
  entidad === "envios" || entidad === "documentos" ? "envio" : entidad === "auditorias_ia" || entidad === "alertas" ? "ia" : entidad === "facturas" ? "ocr" : "admin";

/** Datos reales del dashboard (últimos 13 meses), filtrados por RLS según el usuario. */
export async function cargarDatosDashboard() {
  const supabase = await crearClienteServidor();
  const ahora = Date.now();
  const desde = new Date(ahora - 400 * 86400000).toISOString().slice(0, 10);

  const [cocinas, facturas, encargados, alertas, actividad, envios, precios] = await Promise.all([
    cargarCocinas(supabase),
    todas<{
      id: string; codigo: string; cocina_id: string; proveedor_id: string | null; ncf: string | null; total_ocr: number | null;
      total_aprobado: number | null; estado: string; fecha_emision: string | null; creado_en: string;
      categorias_gastos: { nombre: string } | null; documentos: { envios: { encargado_id: string | null; recibido_en: string } | null } | null;
    }>((a, b) =>
      supabase.from("facturas")
        .select("id, codigo, cocina_id, proveedor_id, ncf, total_ocr, total_aprobado, estado, fecha_emision, creado_en, categorias_gastos(nombre), documentos(envios(encargado_id, recibido_en))")
        .or(`fecha_emision.gte.${desde},fecha_emision.is.null`)
        .order("creado_en").range(a, b) as never),
    supabase.from("encargados").select("id, nombre_completo, cocina_id, estado_acceso, fecha_registro"),
    supabase.from("alertas").select("id, tipo, prioridad, cocina_id, encargado_id, motivo, accion_recomendada, estado, creado_en, facturas(id, codigo), documentos(facturas(id, codigo))").order("creado_en", { ascending: false }).limit(200),
    supabase.from("actividad").select("id, ocurrido_en, cocina_id, accion, entidad, entidad_id, motivo").order("id", { ascending: false }).limit(50),
    todas<{ encargado_id: string; recibido_en: string; fuera_de_plazo: boolean }>((a, b) =>
      supabase.from("envios").select("encargado_id, recibido_en, fuera_de_plazo").not("encargado_id", "is", null).gt("cantidad_archivos", 0).gte("recibido_en", new Date(ahora - 70 * 86400000).toISOString()).order("recibido_en").range(a, b)),
    todas<{ producto_normalizado: string; precio_unitario: number; fecha: string }>((a, b) =>
      supabase.from("historial_precios").select("producto_normalizado, precio_unitario, fecha").gte("fecha", new Date(ahora - 120 * 86400000).toISOString().slice(0, 10)).order("fecha").order("id").range(a, b)),
  ]);

  const f: Factura[] = facturas.map((x) => {
    const recibido = x.documentos?.envios?.recibido_en ?? x.creado_en;
    return {
      id: x.codigo, cocinaId: x.cocina_id, encargadoId: x.documentos?.envios?.encargado_id ?? "", suplidorId: x.proveedor_id ?? "",
      ncf: x.ncf ?? "", categoria: x.categorias_gastos?.nombre ?? "Sin clasificar",
      totalOCR: Number(x.total_ocr ?? 0), totalAprobado: x.total_aprobado == null ? null : Number(x.total_aprobado),
      estado: ESTADO_DESDE_BD[x.estado] ?? "Pendiente de revisión",
      fechaEmision: x.fecha_emision ? `${x.fecha_emision}T12:00:00-04:00` : recibido,
      fechaRecepcion: recibido, archivos: 1,
    };
  });

  const e: Encargado[] = (encargados.data ?? []).map((x) => ({ id: x.id, nombre: x.nombre_completo, cocinaId: x.cocina_id, activo: x.estado_acceso === "activo", registro: x.fecha_registro }));
  const entregas: Entrega[] = envios.map((x) => ({ encargadoId: x.encargado_id, recibido: x.recibido_en, tarde: x.fuera_de_plazo }));
  const evolucion = preciosPorSemana(precios.map((x) => ({ producto: x.producto_normalizado, fecha: x.fecha, precio: Number(x.precio_unitario) })), ahora);

  const al: Alerta[] = (alertas.data ?? []).map((x) => {
    const porDocumento = (x.documentos as unknown as { facturas: { id: string; codigo: string } | { id: string; codigo: string }[] | null } | null)?.facturas;
    const fac = (x.facturas as unknown as { id: string; codigo: string } | null) ?? (Array.isArray(porDocumento) ? porDocumento[0] : porDocumento) ?? null;
    return {
    id: x.id, tipo: x.tipo, prioridad: PRIORIDAD[x.prioridad] ?? "Media", cocinaId: x.cocina_id ?? "", encargadoId: x.encargado_id ?? "",
    documento: fac?.codigo ?? "—", facturaId: fac?.id ?? null, motivo: x.motivo, accion: x.accion_recomendada ?? "",
    fecha: x.creado_en, estado: ESTADO_ALERTA[x.estado] ?? "Nueva",
    };
  });

  const ac: Actividad[] = (actividad.data ?? []).map((x) => ({
    id: String(x.id), fecha: x.ocurrido_en, cocinaId: x.cocina_id ?? "", tipo: TIPO_ACT(x.entidad),
    texto: `${x.accion === "insert" ? "Registro" : x.accion === "update" ? "Cambio" : x.accion} en ${x.entidad}${x.motivo ? `: ${x.motivo}` : ""}`,
  }));

  return { ahora, cocinas, facturas: f, encargados: e, alertas: al, actividad: ac, entregas, historialPrecios: evolucion.filas, productosPrecio: evolucion.productos };
}
