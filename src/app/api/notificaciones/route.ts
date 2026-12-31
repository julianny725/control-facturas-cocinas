import { cronAutorizado } from "@/lib/cron";
import { revisarCajas } from "@/lib/avisos-caja";
import { revisarPresupuestos } from "@/lib/presupuesto";
import { avisarAlertasAltas, enviarRecordatorios } from "@/lib/notificaciones/enviar";
import { enviarResumenSemanal } from "@/lib/notificaciones/resumen";

export const maxDuration = 120;

/**
 * Tarea programada (cada hora): recordatorios a cocinas sin envío cuando faltan menos de 24 h para el cierre,
 * alertas de presupuesto y de caja chica, resumen por correo de alertas de prioridad alta nuevas
 * y, a las 8:00 a. m. siguientes al cierre, el resumen semanal para administración. Cada aviso se registra una sola vez.
 */
export async function GET(req: Request) {
  if (!cronAutorizado(req)) return Response.json({ error: "No autorizado" }, { status: 401 });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return Response.json({ error: "Falta SUPABASE_SERVICE_ROLE_KEY" }, { status: 503 });
  const [presupuestos, cajas] = await Promise.all([revisarPresupuestos(), revisarCajas()]); // antes de los resúmenes, para que incluyan las que cree
  const [recordatorios, alertas, resumen] = await Promise.all([
    enviarRecordatorios(), avisarAlertasAltas(),
    // Una falla del resumen no debe tumbar los demás avisos; se reintenta en la próxima hora.
    enviarResumenSemanal().catch((e: Error) => { console.error("Resumen semanal", e.message); return null; }),
  ]);
  const cuenta = (l: string[]) => l.reduce<Record<string, number>>((m, x) => ({ ...m, [x]: (m[x] ?? 0) + 1 }), {});
  return Response.json({ recordatorios: cuenta(recordatorios.avisos), alertas, presupuestos, cajas, resumen: resumen ? cuenta(resumen) : "error" });
}
