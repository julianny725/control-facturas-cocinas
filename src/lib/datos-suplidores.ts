import "server-only";
import { crearClienteServidor } from "./supabase/server";
import { cargarCocinas } from "./datos";
import { obtenerSesion } from "./sesion";
import { restarDias, type Compra } from "./precios-comparacion";
import { calificarSuplidores, DIAS_CALIFICACION, type Calificacion, type FacturaCalificable } from "./calificacion-suplidores";

export type FilaSuplidor = {
  clave: string;                 // RNC o, si no hay, el nombre leído
  proveedorId: string | null;    // registrado en el catálogo
  nombre: string;
  razonSocial: string | null;
  rnc: string | null;
  telefono: string | null; contacto: string | null; notas: string | null;
  facturas: number; aprobado: number; enRevision: number; observadas: number;
  cocinas: string[]; ultima: string | null;
  calificacion: Calificacion | null; // null: sin facturas revisadas en el período
};
export type Producto = { id: string; nombre: string; unidad: string; alias: string[]; activo: boolean };
export type Precio = { producto: string; unidad: string; precio: number; fecha: string; cocinaId: string; proveedor: string | null; facturaId: string };

async function todas<T>(consulta: (desde: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const out: T[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await consulta(desde);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function cargarSuplidores() {
  const supabase = await crearClienteServidor();
  const sesion = await obtenerSesion(); // lee las cookies antes de consultar la hora
  const hoy = new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10);
  const desde = restarDias(hoy, DIAS_CALIFICACION);
  const [cocinas, compras, prods, auditorias, provs, facts] = await Promise.all([
    cargarCocinas(supabase), cargarCompras(supabase, desde),
    supabase.from("productos").select("nombre, unidad, alias, activo"),
    // La auditoría nunca es anterior a la factura, así que este filtro cubre todas las recibidas desde esa fecha.
    todas<{ factura_id: string; hallazgos: { codigo: string }[] | null }>((d) =>
      supabase.from("auditoria_vigente").select("factura_id, hallazgos").gte("creado_en", desde).order("factura_id").range(d, d + 999)),
    supabase.from("proveedores").select("id, nombre_comercial, razon_social, rnc, telefono, contacto, notas").order("nombre_comercial"),
    todas<{ id: string; codigo: string; creado_en: string; rnc_proveedor: string | null; nombre_proveedor: string | null; razon_social_proveedor: string | null; proveedor_id: string | null; estado: string; semaforo: string; total_ocr: number | null; total_aprobado: number | null; cocina_id: string; fecha_emision: string | null }>((d) =>
      supabase.from("facturas").select("id, codigo, creado_en, rnc_proveedor, nombre_proveedor, razon_social_proveedor, proveedor_id, estado, semaforo, total_ocr, total_aprobado, cocina_id, fecha_emision").order("id").range(d, d + 999)),
  ]);
  if (provs.error) throw new Error(provs.error.message);
  if (prods.error) throw new Error(prods.error.message);
  const hallazgos = new Map(auditorias.map((a) => [a.factura_id, (a.hallazgos ?? []).map((h) => h.codigo)]));
  const claveDe = new Map<string, string>();
  const calificables: FacturaCalificable[] = [];
  const mapa = new Map<string, FilaSuplidor>();
  for (const p of provs.data ?? []) {
    mapa.set(p.rnc ?? `id:${p.id}`, { clave: p.rnc ?? `id:${p.id}`, proveedorId: p.id, nombre: p.nombre_comercial, razonSocial: p.razon_social, rnc: p.rnc, telefono: p.telefono, contacto: p.contacto, notas: p.notas, facturas: 0, aprobado: 0, enRevision: 0, observadas: 0, cocinas: [], ultima: null, calificacion: null });
  }
  for (const f of facts) {
    const clave = f.rnc_proveedor ?? (f.nombre_proveedor ? `nombre:${f.nombre_proveedor.toLowerCase()}` : null);
    if (!clave) continue;
    claveDe.set(f.id, clave);
    if (f.creado_en >= desde) calificables.push({ id: f.id, codigo: f.codigo, clave, estado: f.estado, hallazgos: hallazgos.get(f.id) ?? [] });
    if (f.estado === "rechazada" || f.estado === "posible_duplicado") continue;
    let s = mapa.get(clave);
    if (!s) {
      s = { clave, proveedorId: null, nombre: f.nombre_proveedor ?? f.razon_social_proveedor ?? "Sin nombre", razonSocial: f.razon_social_proveedor, rnc: f.rnc_proveedor, telefono: null, contacto: null, notas: null, facturas: 0, aprobado: 0, enRevision: 0, observadas: 0, cocinas: [], ultima: null, calificacion: null };
      mapa.set(clave, s);
    }
    s.facturas++;
    if (f.estado === "aprobada") s.aprobado += Number(f.total_aprobado ?? 0); else s.enRevision += Number(f.total_ocr ?? 0);
    if (f.semaforo === "rojo") s.observadas++;
    if (!s.cocinas.includes(f.cocina_id)) s.cocinas.push(f.cocina_id);
    if (f.fecha_emision && (!s.ultima || f.fecha_emision > s.ultima)) s.ultima = f.fecha_emision;
  }
  // Los precios se agrupan con la misma clave de esta lista (RNC o nombre leído).
  const notas = calificarSuplidores(calificables, compras.map((c) => ({ ...c, suplidorClave: claveDe.get(c.facturaId) ?? null })), prods.data ?? []);
  for (const [clave, s] of mapa) s.calificacion = notas.get(clave) ?? null;
  const filas = [...mapa.values()].sort((a, b) => b.aprobado + b.enRevision - (a.aprobado + a.enRevision) || a.nombre.localeCompare(b.nombre));
  return { cocinas, filas, puedeGestionar: !!sesion?.permisos.has("proveedores.gestionar") };
}

type RenglonAprobado = {
  descripcion: string | null; unidad: string | null; cantidad: number | null; precio_unitario: number; descuento: number | null;
  facturas: { id: string; cocina_id: string; fecha_emision: string; rnc_proveedor: string | null; nombre_proveedor: string | null; razon_social_proveedor: string | null; proveedor_id: string | null; proveedores: { nombre_comercial: string } | null };
};

/** Renglones con precio de las facturas aprobadas del último año (comparación entre cocinas). */
async function cargarCompras(supabase: Awaited<ReturnType<typeof crearClienteServidor>>, desde: string): Promise<Compra[]> {
  const l = await todas<RenglonAprobado>((d) =>
    supabase.from("detalle_facturas")
      .select("descripcion, unidad, cantidad, precio_unitario, descuento, facturas!inner(id, cocina_id, fecha_emision, rnc_proveedor, nombre_proveedor, razon_social_proveedor, proveedor_id, proveedores(nombre_comercial))")
      .eq("facturas.estado", "aprobada").gte("facturas.fecha_emision", desde).eq("anulada", false).gt("precio_unitario", 0)
      .order("id").range(d, d + 999) as never);
  return l.map(({ facturas: f, ...x }) => {
    const nombre = f.proveedores?.nombre_comercial ?? f.nombre_proveedor ?? f.razon_social_proveedor;
    return {
      descripcion: x.descripcion ?? "", unidad: x.unidad, cantidad: x.cantidad === null ? null : Number(x.cantidad), precio: Number(x.precio_unitario),
      descuento: x.descuento === null ? null : Number(x.descuento), fecha: f.fecha_emision, cocinaId: f.cocina_id, facturaId: f.id,
      suplidorClave: f.rnc_proveedor ?? f.proveedor_id ?? (nombre ? `nombre:${nombre.trim().toLowerCase()}` : null), suplidor: nombre,
    };
  });
}

export async function cargarPrecios() {
  const supabase = await crearClienteServidor();
  const sesion = await obtenerSesion(); // lee las cookies antes de consultar la hora
  // Fecha de hoy en República Dominicana (UTC-4)
  const hoy = new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10);
  const [cocinas, compras, conf, prods, hist] = await Promise.all([
    cargarCocinas(supabase), cargarCompras(supabase, restarDias(hoy, 365)),
    supabase.from("configuraciones").select("valor").eq("clave", "alertas_precio").maybeSingle(),
    supabase.from("productos").select("id, nombre, unidad, alias, activo").order("nombre"),
    todas<{ producto_normalizado: string; unidad_normalizada: string; precio_unitario: number; fecha: string; cocina_id: string; factura_id: string; proveedores: { nombre_comercial: string } | null }>((d) =>
      supabase.from("historial_precios").select("producto_normalizado, unidad_normalizada, precio_unitario, fecha, cocina_id, factura_id, proveedores(nombre_comercial)").order("fecha").range(d, d + 999) as never),
  ]);
  if (prods.error) throw new Error(prods.error.message);
  const precios: Precio[] = hist.map((h) => ({ producto: h.producto_normalizado, unidad: h.unidad_normalizada, precio: Number(h.precio_unitario), fecha: h.fecha, cocinaId: h.cocina_id, proveedor: h.proveedores?.nombre_comercial ?? null, facturaId: h.factura_id }));
  const p = sesion?.permisos;
  const umbral = Number((conf.data?.valor as { diferencia_entre_cocinas?: number } | null)?.diferencia_entre_cocinas ?? 15);
  return { cocinas, hoy, compras, umbral, productos: (prods.data ?? []) as Producto[], precios, puedeGestionar: !!p && (p.has("proveedores.gestionar") || p.has("categorias.gestionar")) };
}
