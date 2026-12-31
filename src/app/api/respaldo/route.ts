import { cronAutorizado } from "@/lib/cron";
import { copiaProgramada } from "@/lib/respaldo/hacer";

export const maxDuration = 300;

/** Tarea programada (cada hora): hace la copia de seguridad de la semana si todavía falta. */
export async function GET(req: Request) {
  if (!cronAutorizado(req)) return Response.json({ error: "No autorizado" }, { status: 401 });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return Response.json({ error: "Falta SUPABASE_SERVICE_ROLE_KEY" }, { status: 503 });
  const r = await copiaProgramada();
  return Response.json(r.estado === "hecha" || r.estado === "al_dia" ? { estado: r.estado, copia: r.copia.id } : r, { status: r.estado === "error" ? 500 : 200 });
}
