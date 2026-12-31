import { cronAutorizado } from "@/lib/cron";
import { avisarLecturaDetenida } from "@/lib/ocr/detenida";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { iaConfigurada, procesarPendientes } from "@/lib/ocr/procesar";
import { retomarSubidas } from "@/lib/subidas";

export const maxDuration = 300;

/** Tarea programada: lee documentos que quedaron sin factura (p. ej. si la lectura inmediata se interrumpió). */
export async function GET(req: Request) {
  if (!cronAutorizado(req)) return Response.json({ error: "No autorizado" }, { status: 401 });
  if (!process.env.ANTHROPIC_API_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY) await avisarLecturaDetenida(crearClienteAdmin(), "Falta la clave de Claude en el servidor.");
  if (!iaConfigurada()) return Response.json({ error: "Falta ANTHROPIC_API_KEY o SUPABASE_SERVICE_ROLE_KEY" }, { status: 503 });
  const inicio = Date.now();
  const r = await procesarPendientes(60);
  await retomarSubidas(200 - (Date.now() - inicio) / 1000);
  return Response.json({
    leidas: r.filter((x) => x.resultado === "factura").length,
    errores: r.filter((x) => x.resultado === "error").map((x) => (x.resultado === "error" ? x.motivo : "")),
  });
}
