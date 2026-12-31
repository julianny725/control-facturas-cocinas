"use server";

import { mensajeError } from "@/lib/errores";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { avisarCorreccion } from "@/lib/notificaciones/enviar";
import { crearClienteServidor } from "@/lib/supabase/server";
import { revisarCajas } from "@/lib/avisos-caja";
import { revisarPresupuestos } from "@/lib/presupuesto";
import { obtenerSesion } from "@/lib/sesion";
import { procesarDocumento, procesarPendientes, type Solicitante } from "@/lib/ocr/procesar";

type R<T> = { ok: true; datos: T } | { ok: false; error: string };

async function conPermiso(...permisos: string[]) {
  const s = await obtenerSesion();
  if (!s) return null;
  return permisos.some((p) => s.permisos.has(p)) ? s : null;
}

/** La relectura cambia el estado con la sesión de quien la pide: decidir_factura() comprueba su permiso y deja evidencia. */
const solicitante = (id: string): Solicitante => ({
  id,
  decidir: async (facturaId, estado, motivo) => {
    const supabase = await crearClienteServidor();
    const { error } = await supabase.rpc("decidir_factura", { p_factura: facturaId, p_estado: estado, p_total_aprobado: null, p_motivo: motivo });
    return error?.message ?? null;
  },
});

/** Lee hasta 20 documentos recibidos que todavía no tienen factura. */
export async function leerPendientes(): Promise<R<{ leidas: number; errores: string[]; omitidas: number }>> {
  const s = await conPermiso("documentos.recibir", "facturas.revisar");
  if (!s) return { ok: false, error: "No tiene permiso para procesar documentos." };
  try {
    const r = await procesarPendientes(20, solicitante(s.id));
    revalidatePath("/facturas");
    return {
      ok: true,
      datos: {
        leidas: r.filter((x) => x.resultado === "factura").length,
        omitidas: r.filter((x) => x.resultado === "omitido").length,
        errores: [...new Set(r.flatMap((x) => (x.resultado === "error" ? [mensajeError(x.motivo, "Lectura")] : [])))],
      },
    };
  } catch (e) {
    return { ok: false, error: mensajeError(e as Error, "Leer pendientes") };
  }
}

/** Vuelve a intentar la lectura de un documento sin factura (por ejemplo, tras un error del servicio). */
export async function releerDocumento(documentoId: string): Promise<R<string>> {
  const s = await conPermiso("documentos.recibir", "facturas.revisar");
  if (!s) return { ok: false, error: "No tiene permiso para procesar documentos." };
  const r = await procesarDocumento(documentoId, solicitante(s.id));
  after(revisarPresupuestos);
  after(revisarCajas);
  revalidatePath("/facturas");
  if (r.resultado === "factura") return { ok: true, datos: r.facturaId };
  return { ok: false, error: mensajeError(r.motivo, "Lectura") };
}

type CamposCorregibles = Partial<Record<
  "nombre_proveedor" | "razon_social_proveedor" | "rnc_proveedor" | "razon_social_comprador" | "rnc_comprador" | "ncf" | "numero_factura"
  | "tipo_comprobante" | "fecha_emision" | "fecha_vencimiento" | "subtotal" | "descuentos" | "itbis" | "total_ocr" | "categoria_id",
  string | number | null>>;
export type LineaCorregida = { linea: number; descripcion?: string | null; unidad?: string | null; cantidad?: number | null; precio_unitario?: number | null; subtotal?: number | null; anulada?: boolean };

/** Guarda correcciones. Cada campo cambiado queda registrado con autor, motivo, valor leído, anterior y nuevo. */
export async function corregirFactura(facturaId: string, campos: CamposCorregibles, lineas: LineaCorregida[], motivo: string): Promise<R<number>> {
  if (!motivo.trim()) return { ok: false, error: "Indique el motivo de la corrección." };
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("corregir_factura", { p_factura: facturaId, p_campos: campos, p_lineas: lineas, p_motivo: motivo.trim() });
  if (error) return { ok: false, error: mensajeError(error, "Factura") };
  after(revisarPresupuestos);
  after(revisarCajas);
  revalidatePath(`/facturas/${facturaId}`);
  revalidatePath("/facturas");
  return { ok: true, datos: data as number };
}

const ESTADOS_REVISION = ["pendiente_revision", "datos_incompletos", "documento_ilegible", "aprobada", "rechazada"] as const;

/**
 * Cambia el estado mediante decidir_factura() (deja evidencia en aprobaciones).
 * Aprobar exige los datos fiscales completos y el total aprobado: la lectura de la IA nunca aprueba sola.
 */
export async function decidirFactura(facturaId: string, estado: (typeof ESTADOS_REVISION)[number], motivo: string, totalAprobado?: number, motivoExcepcion?: string): Promise<R<{ alertas: number }>> {
  if (!ESTADOS_REVISION.includes(estado)) return { ok: false, error: "Estado no permitido." };
  const supabase = await crearClienteServidor();
  const { data: actual } = await supabase.from("facturas").select("estado").eq("id", facturaId).maybeSingle();
  if (!actual) return { ok: false, error: "Factura no encontrada." };
  if (actual.estado === "aprobada" || actual.estado === "rechazada") {
    // Una decisión final solo se deshace volviendo a revisión, con motivo. La decisión anterior queda en el historial.
    if (estado !== "pendiente_revision") return { ok: false, error: "Esta factura ya tiene una decisión. Primero vuelva a ponerla en revisión." };
    if (!motivo.trim()) return { ok: false, error: "Escriba por qué se cambia la decisión." };
    if (!(await conPermiso("facturas.aprobar"))) return { ok: false, error: "No tiene permiso para cambiar una decisión." };
    const { count, error } = await supabase.from("notas_credito").select("id", { count: "exact", head: true }).eq("factura_original_id", facturaId).eq("estado", "aprobada");
    if (error) return { ok: false, error: "No se pudo comprobar si la factura tiene notas de crédito. Intente de nuevo." };
    if (count) return { ok: false, error: "Esta factura tiene una nota de crédito aprobada, por eso su decisión no se puede cambiar." };
  }
  if (estado === "aprobada") {
    const { data: f } = await supabase.from("facturas").select("rnc_proveedor, rnc_comprador, ncf, fecha_emision, total_ocr").eq("id", facturaId).maybeSingle();
    if (!f) return { ok: false, error: "Factura no encontrada." };
    const faltan = [!f.rnc_proveedor && "RNC del suplidor", !f.rnc_comprador && "RNC del comprador", !f.ncf && "NCF", !f.fecha_emision && "fecha de emisión"].filter(Boolean);
    if (faltan.length) return { ok: false, error: `No se puede aprobar sin evidencia completa. Falta: ${faltan.join(", ")}.` };
    if (typeof totalAprobado !== "number" || !(totalAprobado >= 0)) return { ok: false, error: "Indique el total aprobado." };
  }
  // Si la semana ya se cerró, la decisión solo entra como excepción autorizada (queda registrada aparte).
  const { data: per } = await supabase.from("facturas").select("periodos_semanales(estado)").eq("id", facturaId).maybeSingle();
  const cerrada = (per?.periodos_semanales as unknown as { estado: string } | null)?.estado === "cerrado";
  if (cerrada && (motivoExcepcion ?? "").trim().length < 10) return { ok: false, error: "La semana de esta factura ya está cerrada. Explique la excepción (mínimo 10 caracteres)." };
  const total = estado === "aprobada" ? totalAprobado : null;
  const { error } = cerrada
    ? await supabase.rpc("decidir_factura_excepcion", { p_factura: facturaId, p_estado: estado, p_total_aprobado: total, p_motivo: motivo.trim() || null, p_motivo_excepcion: (motivoExcepcion ?? "").trim() })
    : await supabase.rpc("decidir_factura", { p_factura: facturaId, p_estado: estado, p_total_aprobado: total, p_motivo: motivo.trim() || null });
  if (error) return { ok: false, error: mensajeError(error, "Factura") };
  after(revisarPresupuestos);
  after(revisarCajas);
  const alertas = estado === "aprobada" || estado === "rechazada" ? await cerrarAlertas(facturaId, estado, motivo.trim()) : 0;
  revalidatePath(`/facturas/${facturaId}`);
  revalidatePath("/facturas");
  revalidatePath("/alertas");
  return { ok: true, datos: { alertas } };
}

/** La decisión final responde a las alertas de la factura. Las escaladas siguen abiertas: alguien pidió que se miraran aparte. */
async function cerrarAlertas(facturaId: string, estado: string, motivo: string): Promise<number> {
  const supabase = await crearClienteServidor();
  const { data: f } = await supabase.from("facturas").select("codigo, documento_id").eq("id", facturaId).maybeSingle();
  if (!f || !(await conPermiso("alertas.gestionar"))) return 0;
  const { data, error } = await supabase.from("alertas").select("id").or(`factura_id.eq.${facturaId},and(factura_id.is.null,documento_id.eq.${f.documento_id})`).in("estado", ["nueva", "revisada"]);
  if (error) { console.error("Alertas de", f.codigo, error.message); return 0; }
  const texto = `Factura ${f.codigo} ${estado}.${motivo ? ` ${motivo}` : ""}`;
  const r = await Promise.all((data ?? []).map((a) => supabase.rpc("gestionar_alerta", { p_alerta: a.id, p_estado: "resuelta", p_motivo: texto })));
  for (const x of r) if (x.error) console.error("Cerrar alerta de", f.codigo, x.error.message);
  return r.filter((x) => !x.error).length;
}

/** Pide al encargado una foto nueva. Le aparece en su portal como observación con corrección solicitada. */
export async function pedirNuevaFoto(facturaId: string, texto: string): Promise<R<null>> {
  if (!texto.trim()) return { ok: false, error: "Escriba qué debe corregir el encargado." };
  const supabase = await crearClienteServidor();
  const { data: f } = await supabase.from("facturas").select("id, cocina_id, documento_id, documentos(envios(encargado_id))").eq("id", facturaId).maybeSingle();
  const enc = (f?.documentos as unknown as { envios: { encargado_id: string } | null } | null)?.envios?.encargado_id;
  if (!f || !enc) return { ok: false, error: "Factura no encontrada." };
  const { data: obs, error } = await supabase.from("observaciones").insert({ cocina_id: f.cocina_id, encargado_id: enc, documento_id: f.documento_id, factura_id: f.id, texto: texto.trim(), solicita_correccion: true }).select("id").single();
  if (error || !obs) return { ok: false, error: mensajeError(error, "Pedir foto") };
  // El aviso por WhatsApp/correo sale después de responder; queda registrado en Notificaciones con su resultado real.
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) after(() => avisarCorreccion(obs.id).then(() => undefined, (e) => console.error("Aviso de corrección", obs.id, e)));
  revalidatePath(`/facturas/${facturaId}`);
  return { ok: true, datos: null };
}

/** Vuelve a ejecutar las reglas de auditoría (una factura o todas las que no tienen decisión final). */
export async function reauditar(facturaId?: string): Promise<R<number>> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("reauditar", { p_factura: facturaId ?? null });
  if (error) return { ok: false, error: mensajeError(error, "Factura") };
  revalidatePath("/auditoria");
  if (facturaId) revalidatePath(`/facturas/${facturaId}`);
  return { ok: true, datos: data as number };
}
