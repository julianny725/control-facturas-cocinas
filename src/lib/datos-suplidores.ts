import "server-only";
import { crearClienteServidor } from "./supabase/server";
import { cargarCocinas } from "./datos";
import { obtenerSesion } from "./sesion";

export type FilaSuplidor = {
  clave: string;                 // RNC o, si no hay, el nombre leído
  proveedorId: string | null;    // registrado en el catálogo
  nombre: string;
  razonSocial: string | null;
  rnc: string | null;
  telefono: string | null; contacto: string | null; notas: string | null;
  facturas: number; aprobado: number; enRevision: number; observadas: number;
  cocinas: string[]; ultima: string | null;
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
  const [cocinas, sesion, provs, facts] = await Promise.all([
    cargarCocinas(supabase), obtenerSesion(),
    supabase.from("proveedores").select("id, nombre_comercial, razon_social, rnc, telefono, contacto, notas").order("nombre_comercial"),
    todas<{ rnc_proveedor: string | null; nombre_proveedor: string | null; razon_social_proveedor: string | null; proveedor_id: string | null; estado: string; semaforo: string; total_ocr: number | null; total_aprobado: number | null; cocina_id: string; fecha_emision: string | null }>((d) =>
      supabase.from("facturas").select("rnc_proveedor, nombre_proveedor, razon_social_proveedor, proveedor_id, estado, semaforo, total_ocr, total_aprobado, cocina_id, fecha_emision").range(d, d + 999)),
  ]);
  if (provs.error) throw new Error(provs.error.message);
  const mapa = new Map<string, FilaSuplidor>();
  for (const p of provs.data ?? []) {
    mapa.set(p.rnc ?? `id:${p.id}`, { clave: p.rnc ?? `id:${p.id}`, proveedorId: p.id, nombre: p.nombre_comercial, razonSocial: p.razon_social, rnc: p.rnc, telefono: p.telefono, contacto: p.contacto, notas: p.notas, facturas: 0, aprobado: 0, enRevision: 0, observadas: 0, cocinas: [], ultima: null });
  }
  for (const f of facts) {
    if (f.estado === "rechazada" || f.estado === "posible_duplicado") continue;
    const clave = f.rnc_proveedor ?? (f.nombre_proveedor ? `nombre:${f.nombre_proveedor.toLowerCase()}` : null);
    if (!clave) continue;
    let s = mapa.get(clave);
    if (!s) {
      s = { clave, proveedorId: null, nombre: f.nombre_proveedor ?? f.razon_social_proveedor ?? "Sin nombre", razonSocial: f.razon_social_proveedor, rnc: f.rnc_proveedor, telefono: null, contacto: null, notas: null, facturas: 0, aprobado: 0, enRevision: 0, observadas: 0, cocinas: [], ultima: null };
      mapa.set(clave, s);
    }
    s.facturas++;
    if (f.estado === "aprobada") s.aprobado += Number(f.total_aprobado ?? 0); else s.enRevision += Number(f.total_ocr ?? 0);
    if (f.semaforo === "rojo") s.observadas++;
    if (!s.cocinas.includes(f.cocina_id)) s.cocinas.push(f.cocina_id);
    if (f.fecha_emision && (!s.ultima || f.fecha_emision > s.ultima)) s.ultima = f.fecha_emision;
  }
  const filas = [...mapa.values()].sort((a, b) => b.aprobado + b.enRevision - (a.aprobado + a.enRevision) || a.nombre.localeCompare(b.nombre));
  return { cocinas, filas, puedeGestionar: !!sesion?.permisos.has("proveedores.gestionar") };
}

export async function cargarPrecios() {
  const supabase = await crearClienteServidor();
  const [cocinas, sesion, prods, hist] = await Promise.all([
    cargarCocinas(supabase), obtenerSesion(),
    supabase.from("productos").select("id, nombre, unidad, alias, activo").order("nombre"),
    todas<{ producto_normalizado: string; unidad_normalizada: string; precio_unitario: number; fecha: string; cocina_id: string; factura_id: string; proveedores: { nombre_comercial: string } | null }>((d) =>
      supabase.from("historial_precios").select("producto_normalizado, unidad_normalizada, precio_unitario, fecha, cocina_id, factura_id, proveedores(nombre_comercial)").order("fecha").range(d, d + 999) as never),
  ]);
  if (prods.error) throw new Error(prods.error.message);
  const precios: Precio[] = hist.map((h) => ({ producto: h.producto_normalizado, unidad: h.unidad_normalizada, precio: Number(h.precio_unitario), fecha: h.fecha, cocinaId: h.cocina_id, proveedor: h.proveedores?.nombre_comercial ?? null, facturaId: h.factura_id }));
  const p = sesion?.permisos;
  return { cocinas, productos: (prods.data ?? []) as Producto[], precios, puedeGestionar: !!p && (p.has("proveedores.gestionar") || p.has("categorias.gestionar")) };
}
