import "server-only";
import { crearClienteServidor } from "./supabase/server";
import { cargarCocinas } from "./datos";
import { fmtFecha, fmtRD2 } from "./formato";
import type { ExtraArchivo, FilaArchivo } from "@/components/archivo/ArchivoDigital";

const TIPO_NOTA: Record<string, string> = { nota_credito: "Nota de crédito", devolucion: "Devolución", anulacion: "Anulación", ajuste: "Ajuste" };
const TIPO_INFORME: Record<string, string> = { completo: "Expediente completo", aprobadas: "Facturas aprobadas", observadas: "Facturas observadas", resumen: "Resumen de la semana", excel: "Excel de gastos" };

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
        recibido: env?.recibido_en ?? d.subido_en, fueraDePlazo: !!env?.fuera_de_plazo, encargado: env?.encargados?.nombre_completo ?? "Administración",
        esCorreccion: !!d.documento_original_id,
        factura: f ? {
          codigo: f.codigo, estado: f.estado, ncf: f.ncf, rnc: f.rnc_proveedor, suplidor: f.nombre_proveedor,
          total: f.total_aprobado ?? f.total_ocr, emision: f.fecha_emision, categoria: f.categorias_gastos?.nombre ?? null,
        } : null,
      });
    }
    if (!data || data.length < 1000) break;
  }

  // Notas e informes no son documentos enviados: se muestran en su carpeta con un enlace a su pantalla o a su archivo.
  const [notas, informes] = await Promise.all([
    supabase.from("notas_credito").select("id, cocina_id, tipo, ncf, monto, estado, creado_en, facturas(id, codigo)").order("creado_en", { ascending: false }).limit(1000),
    supabase.from("expedientes").select("id, cocina_id, tipo, generado_en, periodos_semanales(apertura, cierre)").order("generado_en", { ascending: false }).limit(1000),
  ]);
  if (notas.error) throw new Error(notas.error.message);
  if (informes.error) throw new Error(informes.error.message);
  const extras: ExtraArchivo[] = [
    ...(notas.data ?? []).map((n): ExtraArchivo => {
      const f = n.facturas as unknown as { id: string; codigo: string } | null;
      return {
        id: n.id, carpeta: "notas", cocinaId: n.cocina_id, fecha: n.creado_en, titulo: `${TIPO_NOTA[n.tipo] ?? "Nota"}${n.ncf ? ` ${n.ncf}` : ""}`,
        detalle: `${f ? `De la factura ${f.codigo} · ` : ""}${fmtRD2(Number(n.monto))} · ${n.estado}`, href: "/notas-credito", archivo: false,
      };
    }),
    ...(informes.data ?? []).map((e): ExtraArchivo => {
      const p = e.periodos_semanales as unknown as { apertura: string; cierre: string } | null;
      return {
        id: e.id, carpeta: "informes", cocinaId: e.cocina_id, fecha: p?.apertura ?? e.generado_en, titulo: TIPO_INFORME[e.tipo] ?? "Informe",
        detalle: `${e.cocina_id ? "" : "Las seis cocinas · "}${p ? `Semana del ${fmtFecha(p.apertura)} al ${fmtFecha(p.cierre)} · ` : ""}generado el ${fmtFecha(e.generado_en)}`,
        href: `/api/expedientes/${e.id}`, archivo: true,
      };
    }),
  ];
  return { cocinas, filas, extras };
}
