import "server-only";
import { crearClienteServidor } from "@/lib/supabase/server";
import { cargarCocinas } from "@/lib/datos";
import { obtenerSesion } from "@/lib/sesion";
import type { FacturaGasto, NotaGasto } from "@/lib/gastos-calculo";

type Linea = { categoria_id: string | null; subtotal: number | null; producto_normalizado: string | null; descripcion: string | null; unidad: string | null; unidad_normalizada: string | null; cantidad: number | null; anulada: boolean | null };

/** Facturas con sus líneas y notas de crédito aprobadas, filtradas por RLS. El cálculo se hace en gastos-calculo.ts. */
export async function cargarGastos() {
  const supabase = await crearClienteServidor();
  const [cocinas, cats, sesion] = await Promise.all([
    cargarCocinas(supabase),
    supabase.from("categorias_gastos").select("id, nombre, orden, activa, padre_id").order("orden"),
    obtenerSesion(),
  ]);
  const nombreCat = new Map((cats.data ?? []).map((c) => [c.id, c.nombre]));

  const filas: Record<string, unknown>[] = [];
  for (let desde = 0; desde < 50000; desde += 1000) {
    const { data, error } = await supabase.from("facturas")
      .select("id, codigo, cocina_id, nombre_proveedor, rnc_proveedor, ncf, fecha_emision, creado_en, estado, total_ocr, total_aprobado, categoria_id, detalle_facturas(categoria_id, subtotal, producto_normalizado, descripcion, unidad, unidad_normalizada, cantidad, anulada)")
      .order("creado_en").range(desde, desde + 999);
    if (error) throw new Error(error.message);
    filas.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  const facturas: FacturaGasto[] = filas.map((f) => {
    const x = f as { id: string; codigo: string; cocina_id: string; nombre_proveedor: string | null; rnc_proveedor: string | null; ncf: string | null; fecha_emision: string | null; creado_en: string; estado: string; total_ocr: number | null; total_aprobado: number | null; categoria_id: string | null; detalle_facturas: Linea[] };
    return {
      id: x.id, codigo: x.codigo, cocinaId: x.cocina_id, proveedor: x.nombre_proveedor ?? (x.rnc_proveedor ? `RNC ${x.rnc_proveedor}` : "Suplidor sin identificar"),
      rnc: x.rnc_proveedor, ncf: x.ncf,
      fecha: x.fecha_emision ?? new Date(new Date(x.creado_en).getTime() - 4 * 3600000).toISOString().slice(0, 10), fechaEstimada: !x.fecha_emision,
      estado: x.estado, totalOcr: x.total_ocr === null ? null : Number(x.total_ocr), totalAprobado: x.total_aprobado === null ? null : Number(x.total_aprobado),
      categoria: x.categoria_id ? nombreCat.get(x.categoria_id) ?? null : null,
      lineas: (x.detalle_facturas ?? []).filter((l) => !l.anulada).map((l) => ({
        categoria: l.categoria_id ? nombreCat.get(l.categoria_id) ?? null : null, subtotal: l.subtotal === null ? null : Number(l.subtotal),
        producto: l.producto_normalizado ?? (l.descripcion ? l.descripcion.trim().toUpperCase().slice(0, 60) : null), unidad: l.unidad_normalizada ?? l.unidad, cantidad: l.cantidad === null ? null : Number(l.cantidad),
      })),
    };
  });
  const { data: nc, error: eNc } = await supabase.from("notas_credito").select("id, factura_original_id, cocina_id, fecha, monto, tipo, ncf").eq("estado", "aprobada");
  if (eNc) throw new Error(eNc.message);
  const notas: NotaGasto[] = (nc ?? []).map((n) => ({ id: n.id, facturaId: n.factura_original_id, cocinaId: n.cocina_id, fecha: n.fecha, monto: Number(n.monto), tipo: n.tipo, ncf: n.ncf }));
  return {
    cocinas, facturas, notas,
    categorias: (cats.data ?? []).map((c) => ({ id: c.id, nombre: c.nombre, orden: c.orden, activa: c.activa })),
    puedeCategorias: !!sesion?.permisos.has("categorias.gestionar"),
    hoy: new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10),
  };
}
