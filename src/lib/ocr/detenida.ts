import "server-only";
import type { crearClienteAdmin } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof crearClienteAdmin>;
export const TIPO_LECTURA_DETENIDA = "Lectura detenida";

let turno: Promise<void> = Promise.resolve();

/** Deja una sola alerta abierta cuando la lectura se detiene por la clave, el saldo o la cuenta de Claude. Va por turnos porque se leen varias fotos a la vez. */
export function avisarLecturaDetenida(admin: Admin, causa: string) {
  turno = turno.then(() => avisar(admin, causa)).catch((e) => console.error("Alerta de lectura detenida", e));
  return turno;
}

async function avisar(admin: Admin, causa: string) {
  const { data: abierta, error } = await admin.from("alertas").select("id").eq("tipo", TIPO_LECTURA_DETENIDA).neq("estado", "resuelta").limit(1).maybeSingle();
  if (error || abierta) return;
  const { error: e2 } = await admin.from("alertas").insert({
    tipo: TIPO_LECTURA_DETENIDA, prioridad: "alta", motivo: causa.slice(0, 500),
    accion_recomendada: "Revisar la clave y el saldo de Claude. Cuando esté resuelto, pulsar «Leer pendientes» en Facturas.",
  });
  if (e2) console.error("Alerta de lectura detenida", e2.message);
}

/** Una lectura terminó bien: la alerta ya no aplica. */
export async function lecturaFunciona(admin: Admin) {
  const { error } = await admin.from("alertas").update({ estado: "resuelta" }).eq("tipo", TIPO_LECTURA_DETENIDA).neq("estado", "resuelta");
  if (error) console.error("Cierre de alerta de lectura", error.message);
}
