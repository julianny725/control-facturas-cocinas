import "server-only";
import { crearClienteServidor } from "@/lib/supabase/server";
import { faltaMigracion } from "@/components/sistema/FaltaActualizacion";
import { obtenerSesion } from "@/lib/sesion";
import { CAMPOS_606, construir606, finDeMes, mesAnterior, mesValido, type Datos606, type Fuente606, type Pago } from "@/lib/reporte-606";

type Cliente = Awaited<ReturnType<typeof crearClienteServidor>>;
const num = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

const COLUMNAS = "id, codigo, estado, cocina_id, nombre_proveedor, razon_social_proveedor, rnc_proveedor, rnc_comprador, ncf, fecha_emision, creado_en, subtotal, descuentos, itbis, total_ocr, total_aprobado, categoria_id, otros_cargos:datos_ocr->otros_cargos, moneda:datos_ocr->>moneda, detalle_facturas(categoria_id, subtotal, anulada)";
type FilaF = {
  id: string; codigo: string; estado: string; cocina_id: string; nombre_proveedor: string | null; razon_social_proveedor: string | null; rnc_proveedor: string | null; rnc_comprador: string | null;
  ncf: string | null; fecha_emision: string | null; creado_en: string; subtotal: number | null; descuentos: number | null; itbis: number | null; total_ocr: number | null; total_aprobado: number | null;
  categoria_id: string | null; otros_cargos: unknown; moneda: string | null; detalle_facturas: { categoria_id: string | null; subtotal: number | null; anulada: boolean | null }[];
};

async function porPartes<T>(ids: string[], pedir: (parte: string[]) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const partes: string[][] = [];
  for (let i = 0; i < ids.length; i += 100) partes.push(ids.slice(i, i + 100));
  const res = await Promise.all(partes.map(pedir));
  return res.flatMap((r) => { if (r.error) throw new Error(r.error.message); return (r.data ?? []) as T[]; });
}

/** Facturas emitidas en el mes, más las que no tienen fecha y se recibieron ese mes. */
async function facturasDelMes(supabase: Cliente, mes: string) {
  const fin = finDeMes(mes);
  const siguiente = new Date(new Date(`${fin}T04:00:00Z`).getTime() + 86400000).toISOString(); // medianoche en RD
  const filas: FilaF[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await supabase.from("facturas").select(COLUMNAS)
      .or(`and(fecha_emision.gte.${mes}-01,fecha_emision.lte.${fin}),and(fecha_emision.is.null,creado_en.gte.${mes}-01T04:00:00Z,creado_en.lt.${siguiente})`)
      .order("id").range(desde, desde + 999);
    if (error) throw new Error(error.message);
    filas.push(...(data as unknown as FilaF[]));
    if (data.length < 1000) return filas;
  }
}

type NotaF = { id: string; tipo: string; ncf: string | null; ncf_modificado: string | null; fecha: string; monto: number; estado: string; facturas: FilaF };

/** null si el usuario no puede ver el reporte completo: un 606 con cocinas ocultas saldría incompleto. */
export async function cargar606(empresaPedida: string | null, mesPedido: string | null) {
  const sesion = await obtenerSesion();
  if (!sesion?.permisos.has("reportes.ver") || !sesion.permisos.has("cocinas.ver_todas")) return null;
  const supabase = await crearClienteServidor();
  const hoy = new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10);
  const mes = mesValido(mesPedido) ? mesPedido : mesAnterior(hoy);
  const [emp, cats, coc] = await Promise.all([
    supabase.from("empresas").select("id, razon_social, nombre_comercial, rnc").eq("activa", true).order("razon_social"),
    supabase.from("categorias_gastos").select("id, nombre"),
    supabase.from("cocinas").select("id, nombre"),
  ]);
  for (const r of [emp, cats, coc]) if (r.error) throw new Error(r.error.message);
  const empresas = (emp.data ?? []).map((e) => ({ id: e.id as string, nombre: (e.nombre_comercial ?? e.razon_social) as string, razonSocial: e.razon_social as string, rnc: e.rnc as string | null }));
  const empresa = empresas.find((e) => e.id === empresaPedida) ?? empresas.find((e) => e.rnc) ?? empresas[0] ?? null;
  const nombreCat = new Map((cats.data ?? []).map((c) => [c.id, c.nombre as string]));
  const nombreCoc = new Map((coc.data ?? []).map((c) => [c.id, (c.nombre as string).replace(/^Cocina /, "")]));

  const [todas, resNotas] = await Promise.all([
    facturasDelMes(supabase, mes),
    supabase.from("notas_credito").select(`id, tipo, ncf, ncf_modificado, fecha, monto, estado, facturas(${COLUMNAS})`).gte("fecha", `${mes}-01`).lte("fecha", finDeMes(mes)).order("id").limit(1000),
  ]);
  if (resNotas.error) throw new Error(resNotas.error.message);
  const rncs = new Set(empresas.map((e) => e.rnc).filter(Boolean));
  const sinEmpresa = todas.filter((f) => f.estado !== "rechazada" && (!f.rnc_comprador || !rncs.has(f.rnc_comprador)))
    .map((f) => ({ id: f.id, codigo: f.codigo, proveedor: f.nombre_proveedor ?? "Suplidor sin identificar", comprador: f.rnc_comprador, cocina: nombreCoc.get(f.cocina_id) ?? "" }));
  const facturas = empresa?.rnc ? todas.filter((f) => f.rnc_comprador === empresa.rnc) : [];
  const notas = empresa?.rnc ? (resNotas.data as unknown as NotaF[]).filter((n) => n.facturas?.rnc_comprador === empresa.rnc) : [];

  // Datos completados por administración. Si falta la actualización de la base, el reporte se ve pero no se puede completar.
  let instalada = true;
  const datos = new Map<string, Partial<Datos606>>();
  const camposBd = CAMPOS_606.join(", ");
  try {
    const { error } = await supabase.from("datos_606").select("id").limit(1);
    if (error) throw new Error(error.message);
    type D = Record<string, unknown> & { factura_id: string | null; nota_id: string | null };
    const [df, dn] = await Promise.all([
      porPartes<D>(facturas.map((f) => f.id), (p) => supabase.from("datos_606").select(`factura_id, nota_id, ${camposBd}`).in("factura_id", p)),
      porPartes<D>(notas.map((n) => n.id), (p) => supabase.from("datos_606").select(`factura_id, nota_id, ${camposBd}`).in("nota_id", p)),
    ]);
    for (const d of [...df, ...dn]) {
      const v = Object.fromEntries(CAMPOS_606.map((c) => [c, c === "fecha_pago" || c === "ncf_modificado" ? d[c] ?? null : num(d[c])]));
      datos.set((d.factura_id ?? d.nota_id)!, v as Partial<Datos606>);
    }
  } catch (e) { if (!faltaMigracion(e)) throw e; instalada = false; }

  // Pagos registrados en Cuentas por pagar, si esa parte está instalada.
  let pagos: Map<string, Pago[]> | null = new Map();
  try {
    const { error } = await supabase.from("pagos_factura").select("factura_id").limit(1);
    if (error) throw new Error(error.message);
    const lista = await porPartes<{ factura_id: string; fecha: string; monto: number; metodo: string }>(facturas.map((f) => f.id),
      (p) => supabase.from("pagos_factura").select("factura_id, fecha, monto, metodo").in("factura_id", p).is("anulado_en", null));
    for (const p of lista) pagos.set(p.factura_id, [...(pagos.get(p.factura_id) ?? []), { fecha: p.fecha, monto: Number(p.monto), metodo: p.metodo }]);
  } catch (e) { if (!faltaMigracion(e)) throw e; pagos = null; }

  const comun = (f: FilaF) => ({
    facturaId: f.id, cocina: nombreCoc.get(f.cocina_id) ?? "", proveedor: f.nombre_proveedor ?? f.razon_social_proveedor ?? "Suplidor sin identificar", rnc: f.rnc_proveedor,
    categoria: f.categoria_id ? nombreCat.get(f.categoria_id) ?? null : null,
    lineas: f.detalle_facturas.filter((l) => !l.anulada).map((l) => ({ categoria: l.categoria_id ? nombreCat.get(l.categoria_id) ?? null : null, subtotal: num(l.subtotal) })),
  });
  const fuentes: Fuente606[] = [
    ...facturas.map((f): Fuente606 => ({
      ...comun(f), origen: "factura", id: f.id, codigo: f.codigo, estado: f.estado, ncf: f.ncf, ncfModificado: null, fecha: f.fecha_emision, moneda: f.moneda,
      total: num(f.total_ocr) ?? num(f.total_aprobado), totalAprobado: num(f.total_aprobado), subtotal: num(f.subtotal), descuentos: num(f.descuentos), itbis: num(f.itbis), otros: num(f.otros_cargos),
      datos: datos.get(f.id) ?? null, pagos: pagos?.get(f.id) ?? null,
    })),
    ...notas.map((n): Fuente606 => {
      const f = n.facturas, total = num(f.total_ocr) ?? num(f.total_aprobado), itbis = num(f.itbis), monto = Number(n.monto);
      return {
        ...comun(f), origen: "nota", id: n.id, codigo: `Nota de ${f.codigo}`, estado: n.estado, ncf: n.ncf, ncfModificado: n.ncf_modificado ?? f.ncf, fecha: n.fecha, moneda: f.moneda,
        total: monto, totalAprobado: monto, subtotal: null, descuentos: null, itbis: total && itbis !== null ? Math.round((monto * itbis * 100) / total) / 100 : null, otros: null,
        datos: datos.get(n.id) ?? null, pagos: null,
      };
    }),
  ];
  return { empresas, empresa, mes, hoy, fuentes, reporte: construir606(fuentes, mes), sinEmpresa, instalada, puedeEditar: instalada && sesion.permisos.has("facturas.corregir") };
}
export type Datos606Pagina = NonNullable<Awaited<ReturnType<typeof cargar606>>>;
