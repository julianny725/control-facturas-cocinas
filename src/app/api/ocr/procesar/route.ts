import { timingSafeEqual } from "node:crypto";
import { iaConfigurada, procesarPendientes } from "@/lib/ocr/procesar";

export const maxDuration = 300;

function autorizado(req: Request) {
  const secreto = process.env.CRON_SECRET;
  const recibido = req.headers.get("authorization") ?? "";
  if (!secreto) return false;
  const a = Buffer.from(recibido), b = Buffer.from(`Bearer ${secreto}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Tarea programada: lee documentos que quedaron sin factura (p. ej. si la lectura inmediata se interrumpió). */
export async function GET(req: Request) {
  if (!autorizado(req)) return Response.json({ error: "No autorizado" }, { status: 401 });
  if (!iaConfigurada()) return Response.json({ error: "Falta ANTHROPIC_API_KEY o SUPABASE_SERVICE_ROLE_KEY" }, { status: 503 });
  const r = await procesarPendientes(8);
  return Response.json({
    leidas: r.filter((x) => x.resultado === "factura").length,
    errores: r.filter((x) => x.resultado === "error").map((x) => (x.resultado === "error" ? x.motivo : "")),
  });
}
