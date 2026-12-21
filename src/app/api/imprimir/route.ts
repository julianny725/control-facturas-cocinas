import { connection } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { obtenerSesion } from "@/lib/sesion";
import { construirArchivo } from "@/lib/expedientes/generar";
import type { Alcance } from "@/lib/expedientes/datos";

export const maxDuration = 300;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/**
 * PDF A4 listo para imprimir, generado al momento (no se guarda):
 *   ?factura=ID                                    una factura con su original
 *   ?semana=ID&cocina=ID|todas&tipo=completo|aprobadas|observadas|resumen
 *   ?mes=AAAA-MM&cocina=ID|todas&tipo=completo|aprobadas|observadas
 * Se abre en el navegador (inline) para imprimir con el diálogo del sistema.
 */
export async function GET(req: Request) {
  await connection();
  const sesion = await obtenerSesion();
  if (!sesion) return new Response("Inicie sesión.", { status: 401 });
  if (sesion.rol === "encargado_cocina") return new Response("No disponible para encargados.", { status: 403 });
  const u = new URL(req.url).searchParams;
  const supabase = await crearClienteServidor();
  const cocina = u.get("cocina");
  const cocinaId = cocina && UUID.test(cocina) ? cocina : null;
  const tipoP = u.get("tipo") ?? "completo";
  const tipo = (["completo", "aprobadas", "observadas", "resumen"].includes(tipoP) ? tipoP : "completo") as "completo" | "aprobadas" | "observadas" | "resumen";
  const lote = !u.get("factura");
  if (lote && !(sesion.permisos.has("expedientes.generar") || sesion.permisos.has("reportes.ver"))) return new Response("No tiene permiso para imprimir lotes.", { status: 403 });

  let alcance: Alcance, titulo: string | undefined, nombre: string;
  const factura = u.get("factura"), semana = u.get("semana"), mes = u.get("mes");
  if (factura && UUID.test(factura)) { alcance = { facturaId: factura }; nombre = "factura"; }
  else if (semana && UUID.test(semana)) { alcance = { periodoId: semana, cocinaId }; nombre = `semana_${tipo}`; }
  else if (mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) {
    const [y, m] = mes.split("-").map(Number);
    // Mes en hora de República Dominicana (UTC-4)
    const desde = new Date(Date.UTC(y, m - 1, 1, 4)).toISOString(), hasta = new Date(Date.UTC(y, m, 1, 4)).toISOString();
    alcance = { desde, hasta, cocinaId };
    titulo = `${tipo === "aprobadas" ? "Facturas aprobadas" : tipo === "observadas" ? "Facturas observadas" : "Facturas"} recibidas en ${MESES[m - 1]} ${y}`;
    nombre = `mes_${mes}_${tipo}`;
  } else return new Response("Indique factura, semana o mes.", { status: 400 });

  try {
    const esFactura = "facturaId" in alcance;
    // Semana: expediente del tipo pedido. Mes: relación + originales (todas, aprobadas u observadas). Factura: solo su original con ficha.
    const t = esFactura ? "impresion" : "periodoId" in alcance ? tipo : tipo === "aprobadas" || tipo === "observadas" ? tipo : "impresion";
    const a = await construirArchivo(supabase, alcance, t, sesion.nombre, esFactura ? { soloOriginales: true } : { titulo });
    if (esFactura && !a.datos.documentos.length) return new Response("Factura no encontrada.", { status: 404 });
    return pdf(a.bytes, nombre);
  } catch (e) {
    return new Response(`No se pudo generar el PDF: ${(e as Error).message}`, { status: 500 });
  }
}

const pdf = (bytes: Uint8Array, nombre: string) => new Response(new Uint8Array(bytes), {
  headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${nombre}.pdf"`, "Cache-Control": "private, no-store" },
});
