import "server-only";
import { faltaMigracion } from "@/components/sistema/FaltaActualizacion";
import { cargarCocinas } from "./datos";
import type { FacturaGasto, NotaGasto } from "./gastos-calculo";
import { hoyRD } from "./periodos";
import { obtenerSesion } from "./sesion";
import { crearClienteServidor } from "./supabase/server";

type Cliente = Awaited<ReturnType<typeof crearClienteServidor>>;

/** Documento → cocina anotada. Vacío si falta betaagro.sql. */
export async function cargarParaCocina(supabase: Cliente, documentoId?: string) {
  const m = new Map<string, string>();
  for (let desde = 0; ; desde += 1000) {
    let q = supabase.from("compras_cocina").select("documento_id, cocina_id").not("cocina_id", "is", null);
    if (documentoId) q = q.eq("documento_id", documentoId);
    const { data, error } = await q.order("documento_id").range(desde, desde + 999);
    if (error) { if (faltaMigracion(error)) return m; throw new Error(error.message); }
    for (const x of data) m.set(x.documento_id, x.cocina_id);
    if (data.length < 1000) return m;
  }
}

export type CompraBetaagro = FacturaGasto & {
  documentoId: string;
  /** Cocina para la que fue: la anotada o, si la mandó un encargado, la suya. */
  paraCocina: string | null;
  /** Está en el renglón de Betaagro y se le puede anotar la cocina. */
  propia: boolean;
  cajaChica: boolean;
};
export type CompraAjena = { id: string; codigo: string; fecha: string; proveedor: string; comprador: string; categoria: string; cocinaId: string; estado: string; total: number | null };

type Fila = {
  id: string; codigo: string; documento_id: string; cocina_id: string; nombre_proveedor: string | null; rnc_proveedor: string | null; ncf: string | null; rnc_comprador: string | null; razon_social_comprador: string | null;
  fecha_emision: string | null; creado_en: string; estado: string; total_ocr: number | null; total_aprobado: number | null; categoria_id: string | null;
  documentos: { destino: string } | null; detalle_facturas: { categoria_id: string | null; subtotal: number | null; anulada: boolean | null }[];
};
const num = (v: number | null) => (v === null ? null : Number(v));
const letras = (t: string | null) => (t ?? "").toLowerCase().replace(/[^a-z]/g, "");

/** Los últimos 12 meses de Betaagro. Null si falta la actualización de la base de datos. */
export async function cargarBetaagro() {
  const supabase = await crearClienteServidor();
  const sesion = await obtenerSesion();
  const hoy = hoyRD();
  const [a, m] = hoy.split("-").map(Number);
  const desde = new Date(Date.UTC(a, m - 12, 1)).toISOString().slice(0, 10);
  const [cocinas, cats] = await Promise.all([cargarCocinas(supabase), supabase.from("categorias_gastos").select("*")]);
  if (cats.error) throw new Error(cats.error.message);
  const betaagro = cocinas.find((c) => c.esEmpresa);
  if (!betaagro) return null;
  const { data: dueno, error: eD } = await supabase.from("cocinas").select("empresas(rnc)").eq("id", betaagro.id).single();
  if (eD) throw new Error(eD.message);
  const rnc = (dueno.empresas as unknown as { rnc: string | null } | null)?.rnc ?? null;
  const nombreCat = new Map(cats.data.map((c) => [c.id as string, c.nombre as string]));
  const solo = cats.data.filter((c) => c.solo_empresa_id).map((c) => c.id as string);

  const partes = [`cocina_id.eq.${betaagro.id}`, ...(rnc ? [`rnc_comprador.eq.${rnc}`] : []), ...(solo.length ? [`categoria_id.in.(${solo.join(",")})`] : [])];
  const filas: Fila[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await supabase.from("facturas")
      .select("id, codigo, documento_id, cocina_id, nombre_proveedor, rnc_proveedor, ncf, rnc_comprador, razon_social_comprador, fecha_emision, creado_en, estado, total_ocr, total_aprobado, categoria_id, documentos(destino), detalle_facturas(categoria_id, subtotal, anulada)")
      .or(partes.join(",")).or(`fecha_emision.gte.${desde},fecha_emision.is.null`).order("creado_en", { ascending: false }).order("id").range(i, i + 999);
    if (error) throw new Error(error.message);
    filas.push(...(data as unknown as Fila[]));
    if (data.length < 1000) break;
  }
  const [anotadas, notas] = await Promise.all([
    cargarParaCocina(supabase),
    supabase.from("notas_credito").select("id, factura_original_id, cocina_id, fecha, monto, tipo, ncf").eq("estado", "aprobada").gte("fecha", desde).limit(1000),
  ]);
  if (notas.error) throw new Error(notas.error.message);

  const fecha = (f: Fila) => f.fecha_emision ?? new Date(Date.parse(f.creado_en) - 4 * 3600000).toISOString().slice(0, 10);
  const proveedor = (f: Fila) => f.nombre_proveedor ?? (f.rnc_proveedor ? `RNC ${f.rnc_proveedor}` : "Suplidor sin identificar");
  const compras: CompraBetaagro[] = [], ajenas: CompraAjena[] = [];
  for (const f of filas) {
    const propia = f.cocina_id === betaagro.id;
    if (propia || (rnc !== null && f.rnc_comprador === rnc)) {
      compras.push({
        id: f.id, codigo: f.codigo, documentoId: f.documento_id, cocinaId: f.cocina_id, proveedor: proveedor(f), rnc: f.rnc_proveedor, ncf: f.ncf, fecha: fecha(f), fechaEstimada: !f.fecha_emision,
        estado: f.estado, totalOcr: num(f.total_ocr), totalAprobado: num(f.total_aprobado), categoria: f.categoria_id ? nombreCat.get(f.categoria_id) ?? null : null,
        lineas: f.detalle_facturas.filter((l) => !l.anulada).map((l) => ({ categoria: l.categoria_id ? nombreCat.get(l.categoria_id) ?? null : null, subtotal: num(l.subtotal), producto: null, unidad: null, cantidad: null })),
        propia, paraCocina: propia ? anotadas.get(f.documento_id) ?? null : f.cocina_id, cajaChica: f.documentos?.destino === "caja_chica",
      });
    } else if (f.estado !== "rechazada" && (f.rnc_comprador || f.razon_social_comprador) && !letras(f.razon_social_comprador).includes("betaagro")) {
      // Misma regla que la alerta (app.auditar_factura).
      ajenas.push({ id: f.id, codigo: f.codigo, fecha: fecha(f), proveedor: proveedor(f), comprador: f.razon_social_comprador ?? `RNC ${f.rnc_comprador}`, categoria: nombreCat.get(f.categoria_id!) ?? "", cocinaId: f.cocina_id, estado: f.estado, total: num(f.total_aprobado) ?? num(f.total_ocr) });
    }
  }
  const ids = new Set(compras.map((c) => c.id));
  const creditos: NotaGasto[] = notas.data.filter((n) => ids.has(n.factura_original_id)).map((n) => ({ id: n.id, facturaId: n.factura_original_id, cocinaId: n.cocina_id, fecha: n.fecha, monto: Number(n.monto), tipo: n.tipo, ncf: n.ncf }));
  return {
    cocinas: cocinas.filter((c) => !c.esEmpresa), compras, creditos, ajenas, hoy, rnc,
    puedeAnotar: !!sesion && (sesion.permisos.has("documentos.recibir") || sesion.permisos.has("facturas.corregir")),
  };
}
export type DatosBetaagro = NonNullable<Awaited<ReturnType<typeof cargarBetaagro>>>;
