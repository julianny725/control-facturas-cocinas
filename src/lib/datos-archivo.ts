import "server-only";
import { crearClienteServidor } from "./supabase/server";
import { cargarCocinas } from "./datos";
import type { FilaArchivo } from "@/components/archivo/ArchivoDigital";

export async function cargarArchivo() {
  const supabase = await crearClienteServidor();
  const cocinas = await cargarCocinas(supabase);
  const filas: FilaArchivo[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await supabase.from("documentos")
      .select("id, nombre_original, tipo_mime, tamano_bytes, subido_en, cocina_id, documento_original_id, envios(recibido_en, fuera_de_plazo, encargados(nombre_completo)), facturas(codigo, estado, ncf, rnc_proveedor, nombre_proveedor, total_ocr, total_aprobado, fecha_emision, categorias_gastos(nombre))")
      .order("subido_en", { ascending: false }).range(desde, desde + 999);
    if (error) throw new Error(error.message);
    for (const d of data ?? []) {
      const env = d.envios as unknown as { recibido_en: string; fuera_de_plazo: boolean; encargados: { nombre_completo: string } | null } | null;
      const f = ((d.facturas as unknown as Record<string, unknown>[] | null) ?? [])[0] as
        | { codigo: string; estado: string; ncf: string | null; rnc_proveedor: string | null; nombre_proveedor: string | null; total_ocr: number | null; total_aprobado: number | null; fecha_emision: string | null; categorias_gastos: { nombre: string } | null }
        | undefined;
      filas.push({
        id: d.id, nombre: d.nombre_original, tipo: d.tipo_mime, tamano: d.tamano_bytes, cocinaId: d.cocina_id,
        recibido: env?.recibido_en ?? d.subido_en, fueraDePlazo: !!env?.fuera_de_plazo, encargado: env?.encargados?.nombre_completo ?? "",
        esCorreccion: !!d.documento_original_id,
        factura: f ? {
          codigo: f.codigo, estado: f.estado, ncf: f.ncf, rnc: f.rnc_proveedor, suplidor: f.nombre_proveedor,
          total: f.total_aprobado ?? f.total_ocr, emision: f.fecha_emision, categoria: f.categorias_gastos?.nombre ?? null,
        } : null,
      });
    }
    if (!data || data.length < 1000) break;
  }
  return { cocinas, filas };
}
