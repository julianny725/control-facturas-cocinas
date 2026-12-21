import "server-only";
import { crearClienteServidor } from "@/lib/supabase/server";
import { cargarCocinas } from "@/lib/datos";
import { obtenerSesion } from "@/lib/sesion";

export type FilaNota = {
  id: string; cocinaId: string; tipo: string; ncf: string | null; ncfModificado: string | null; fecha: string; monto: number; estado: string; motivo: string | null;
  motivoDecision: string | null; registradoPor: string | null; decididoPor: string | null; decididoEn: string | null; creadoEn: string;
  factura: { id: string; codigo: string; ncf: string | null; proveedor: string | null; total: number | null; aprobada: boolean };
};
export type FacturaElegible = { id: string; codigo: string; ncf: string | null; proveedor: string | null; total: number | null; estado: string; cocinaId: string; acreditado: number };

export async function cargarNotas() {
  const supabase = await crearClienteServidor();
  const [cocinas, sesion, notas, facturas, usuarios] = await Promise.all([
    cargarCocinas(supabase),
    obtenerSesion(),
    supabase.from("notas_credito").select("id, cocina_id, tipo, ncf, ncf_modificado, fecha, monto, estado, motivo, motivo_decision, registrado_por, decidido_por, decidido_en, creado_en, facturas(id, codigo, ncf, nombre_proveedor, total_aprobado, total_ocr, estado)").order("creado_en", { ascending: false }).limit(500),
    supabase.from("facturas").select("id, codigo, ncf, nombre_proveedor, total_aprobado, total_ocr, estado, cocina_id").in("estado", ["aprobada", "pendiente_revision"]).order("creado_en", { ascending: false }).limit(1000),
    supabase.from("usuarios").select("id, nombre_completo"),
  ]);
  if (notas.error) throw new Error(notas.error.message);
  const nombre = new Map((usuarios.data ?? []).map((u) => [u.id, u.nombre_completo]));
  type F = { id: string; codigo: string; ncf: string | null; nombre_proveedor: string | null; total_aprobado: number | null; total_ocr: number | null; estado: string };
  const lista: FilaNota[] = (notas.data ?? []).map((n) => {
    const f = n.facturas as unknown as F;
    return {
      id: n.id, cocinaId: n.cocina_id, tipo: n.tipo, ncf: n.ncf, ncfModificado: n.ncf_modificado, fecha: n.fecha, monto: Number(n.monto), estado: n.estado, motivo: n.motivo,
      motivoDecision: n.motivo_decision, registradoPor: n.registrado_por ? nombre.get(n.registrado_por) ?? null : null, decididoPor: n.decidido_por ? nombre.get(n.decidido_por) ?? null : null,
      decididoEn: n.decidido_en, creadoEn: n.creado_en,
      factura: { id: f.id, codigo: f.codigo, ncf: f.ncf, proveedor: f.nombre_proveedor, total: f.total_aprobado ?? f.total_ocr, aprobada: f.estado === "aprobada" },
    };
  });
  const acreditado = new Map<string, number>();
  for (const n of lista) if (n.estado !== "rechazada") acreditado.set(n.factura.id, (acreditado.get(n.factura.id) ?? 0) + n.monto);
  const elegibles: FacturaElegible[] = (facturas.data ?? []).map((f) => ({
    id: f.id, codigo: f.codigo, ncf: f.ncf, proveedor: f.nombre_proveedor, total: f.total_aprobado ?? f.total_ocr, estado: f.estado, cocinaId: f.cocina_id, acreditado: acreditado.get(f.id) ?? 0,
  }));
  return {
    cocinas, notas: lista, elegibles,
    puede: { registrar: !!sesion?.permisos.has("facturas.corregir"), decidir: !!sesion?.permisos.has("facturas.aprobar") },
    hoy: new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10),
  };
}
