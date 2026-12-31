import "server-only";
import { crearClienteServidor } from "./supabase/server";
import { ahoraServidor } from "./periodos";
import { cargarCajaPortal } from "./datos-caja";
import { sesionRevocada } from "./revocacion";
import type { DatosPortal } from "@/components/portal/PortalEncargado";

const PENDIENTES = ["pendiente_revision", "datos_incompletos", "documento_ilegible", "rnc_no_coincide", "fuera_del_corte", "posible_duplicado"];
const CON_MOTIVO = ["rechazada", "documento_ilegible", "datos_incompletos"];

/** Datos del portal del encargado. Devuelve null si el usuario no es un encargado activo. */
export async function cargarPortal(): Promise<DatosPortal | null> {
  const supabase = await crearClienteServidor();
  const { data: claims } = await supabase.auth.getClaims();
  const uid = claims?.claims?.sub;
  if (!uid) return null;
  const { data: enc } = await supabase.from("encargados").select("id, nombre_completo, estado_acceso, cocina_id, cocinas(nombre, provincia)").eq("usuario_id", uid).maybeSingle();
  if (!enc || enc.estado_acceso !== "activo" || (await sesionRevocada(enc.id, claims.claims))) return null;
  const cocina = enc.cocinas as unknown as { nombre: string; provincia: string };

  const [{ data: periodo }, { data: envios }, { data: docs }, { data: obs }, caja] = await Promise.all([
    supabase.rpc("periodo_actual"),
    supabase.from("envios").select("id, recibido_en, cantidad_archivos, estado_procesamiento, fuera_de_plazo, envio_corregido_id, periodo_id").eq("encargado_id", enc.id).order("recibido_en", { ascending: false }).limit(100),
    supabase.from("documentos").select("id, nombre_original, tipo_mime, tamano_bytes, subido_en, envio_id, documento_original_id, envios!inner(encargado_id), facturas(estado, nombre_proveedor, aprobaciones(estado_nuevo, motivo, creado_en))").eq("envios.encargado_id", enc.id).order("subido_en", { ascending: false }).limit(200),
    supabase.from("observaciones").select("id, texto, creado_en, autor_id, respuesta_a, leida_en, solicita_correccion, documento_id, documentos(nombre_original, envio_id)").eq("encargado_id", enc.id).order("creado_en", { ascending: false }).limit(100),
    cargarCajaPortal(supabase, enc.cocina_id),
  ]);

  const p = periodo as { id: string; apertura: string; cierre: string } | null;
  const enviosSemana = (envios ?? []).filter((e) => p && e.periodo_id === p.id);
  const idsSemana = new Set(enviosSemana.map((e) => e.id));
  const documentos = (docs ?? []).map((d) => {
    const f = ((d.facturas as unknown as { estado: string; nombre_proveedor: string | null; aprobaciones: { estado_nuevo: string; motivo: string | null; creado_en: string }[] | null }[] | null) ?? [])[0];
    const decision = (f?.aprobaciones ?? []).filter((a) => a.estado_nuevo === f.estado).sort((a, b) => b.creado_en.localeCompare(a.creado_en))[0];
    return {
    id: d.id, nombre: d.nombre_original, tipo: d.tipo_mime, tamano: d.tamano_bytes, subido: d.subido_en, envioId: d.envio_id,
    estado: f?.estado ?? null, suplidor: f?.nombre_proveedor ?? null, motivo: f && CON_MOTIVO.includes(f.estado) ? decision?.motivo ?? null : null, esCorreccion: !!d.documento_original_id, originalId: d.documento_original_id,
    };
  });

  return {
    nombre: enc.nombre_completo, cocina: cocina.nombre, provincia: cocina.provincia, cocinaId: enc.cocina_id, caja,
    periodo: p ? { apertura: p.apertura, cierre: p.cierre } : null,
    ahora: ahoraServidor(),
    stats: {
      enviosSemana: enviosSemana.length,
      documentosSemana: documentos.filter((d) => idsSemana.has(d.envioId)).length,
      facturasSemana: documentos.filter((d) => idsSemana.has(d.envioId) && d.estado).length,
      pendientes: documentos.filter((d) => !d.estado || PENDIENTES.includes(d.estado)).length,
    },
    observaciones: (obs ?? []).map((o) => ({
      id: o.id, texto: o.texto, creado: o.creado_en, mia: o.autor_id === uid, respuestaA: o.respuesta_a, leida: !!o.leida_en,
      correccion: o.solicita_correccion, documento: (o.documentos as unknown as { nombre_original: string } | null)?.nombre_original ?? null,
      documentoId: o.documento_id, envioId: (o.documentos as unknown as { envio_id: string } | null)?.envio_id ?? null,
    })),
    envios: (envios ?? []).map((e) => ({ id: e.id, recibido: e.recibido_en, archivos: e.cantidad_archivos, estado: e.estado_procesamiento, fueraDePlazo: e.fuera_de_plazo, corrige: !!e.envio_corregido_id })),
    documentos,
  };
}
