import "server-only";
import { crearClienteServidor } from "@/lib/supabase/server";
import { cargarCocinas } from "@/lib/datos";
import { facturasDeCaja } from "@/lib/datos-caja";
import { obtenerSesion } from "@/lib/sesion";
import { construirCuentas, type FacturaBase, type Pago } from "@/lib/cuentas-calculo";

type Pagina<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;
async function todas<T>(consulta: (desde: number, hasta: number) => Pagina<T>) {
  const filas: T[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await consulta(desde, desde + 999);
    if (error) throw new Error(error.message);
    filas.push(...(data ?? []));
    if (!data || data.length < 1000) return filas;
  }
}

const NO_SE_DEBEN = new Set(["rechazada", "posible_duplicado"]);

export async function cargarCuentas() {
  const supabase = await crearClienteServidor();
  const [cocinas, sesion, facturas, notas, pagos, plazosBD, vencimientos, suplidores, usuarios, deCaja] = await Promise.all([
    cargarCocinas(supabase),
    obtenerSesion(),
    todas<{ id: string; codigo: string; cocina_id: string; nombre_proveedor: string | null; rnc_proveedor: string | null; ncf: string | null; fecha_emision: string | null; fecha_vencimiento: string | null; estado: string; total_ocr: number | null; total_aprobado: number | null }>((a, b) =>
      supabase.from("facturas").select("id, codigo, cocina_id, nombre_proveedor, rnc_proveedor, ncf, fecha_emision, fecha_vencimiento, estado, total_ocr, total_aprobado").order("id").range(a, b)),
    todas<{ factura_original_id: string; monto: number }>((a, b) => supabase.from("notas_credito").select("factura_original_id, monto").eq("estado", "aprobada").order("id").range(a, b)),
    todas<{ id: string; factura_id: string; fecha: string; monto: number; metodo: string; referencia: string | null; registrado_por: string; anulado_en: string | null; motivo_anulacion: string | null }>((a, b) =>
      supabase.from("pagos_factura").select("id, factura_id, fecha, monto, metodo, referencia, registrado_por, anulado_en, motivo_anulacion").order("creado_en").order("id").range(a, b)),
    todas<{ rnc: string; dias: number | null }>((a, b) => supabase.from("plazos_pago").select("rnc, dias").order("rnc").range(a, b)),
    todas<{ factura_id: string; fecha: string | null }>((a, b) => supabase.from("vencimientos_pago").select("factura_id, fecha").order("factura_id").range(a, b)),
    todas<{ rnc: string | null; nombre_comercial: string }>((a, b) => supabase.from("proveedores").select("rnc, nombre_comercial").order("id").range(a, b)),
    supabase.from("usuarios").select("id, nombre_completo"),
    facturasDeCaja(supabase),
  ]);
  const hoy = new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10);
  const nombre = new Map((usuarios.data ?? []).map((u) => [u.id as string, u.nombre_completo as string]));
  const registrado = new Map(suplidores.flatMap((s) => (s.rnc ? [[s.rnc, s.nombre_comercial] as const] : [])));
  const creditos = new Map<string, number>();
  for (const n of notas) creditos.set(n.factura_original_id, (creditos.get(n.factura_original_id) ?? 0) + Number(n.monto));

  const aprobadas: FacturaBase[] = [];
  const sinAprobar = { facturas: 0, monto: 0 };
  const conPago = new Set(pagos.filter((p) => !p.anulado_en).map((p) => p.factura_id));
  const pagadasSinAprobar: { id: string; codigo: string }[] = [];
  for (const f of facturas) {
    // Lo de caja chica ya lo pagó el encargado en efectivo. Si alguna tiene un pago registrado, se sigue mostrando.
    if (deCaja.has(f.id) && !conPago.has(f.id)) continue;
    if (f.estado === "aprobada") {
      aprobadas.push({
        id: f.id, codigo: f.codigo, cocinaId: f.cocina_id, rnc: f.rnc_proveedor, ncf: f.ncf, emision: f.fecha_emision, fechaLeida: f.fecha_vencimiento,
        proveedor: (f.rnc_proveedor && registrado.get(f.rnc_proveedor)) || f.nombre_proveedor || (f.rnc_proveedor ? `RNC ${f.rnc_proveedor}` : "Suplidor sin identificar"),
        total: Number(f.total_aprobado ?? 0), creditos: creditos.get(f.id) ?? 0,
      });
      continue;
    }
    if (conPago.has(f.id)) pagadasSinAprobar.push({ id: f.id, codigo: f.codigo });
    if (!NO_SE_DEBEN.has(f.estado)) { sinAprobar.facturas++; sinAprobar.monto += Number(f.total_ocr ?? 0); }
  }
  const plazos = plazosBD.flatMap((p) => (p.dias === null ? [] : [[p.rnc, p.dias] as [string, number]]));
  const lista: Pago[] = pagos.map((p) => ({
    id: p.id, facturaId: p.factura_id, fecha: p.fecha, monto: Number(p.monto), metodo: p.metodo, referencia: p.referencia,
    registradoPor: nombre.get(p.registrado_por) ?? null, anulado: !!p.anulado_en, motivoAnulacion: p.motivo_anulacion,
  }));
  const manuales = new Map(vencimientos.flatMap((v) => (v.fecha ? [[v.factura_id, v.fecha] as const] : [])));
  return {
    cocinas, hoy, plazos, sinAprobar, pagadasSinAprobar,
    cuentas: construirCuentas(aprobadas, lista, new Map(plazos), manuales, hoy),
    puedePagar: !!sesion?.permisos.has("pagos.registrar"),
  };
}
