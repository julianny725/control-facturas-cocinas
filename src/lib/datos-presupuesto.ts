import "server-only";
import { cargarCocinas } from "./datos";
import { semanaDe } from "./gastos-calculo";
import { hoyRD } from "./periodos";
import { cargarMovimientos, cargarPresupuesto } from "./presupuesto";
import { gastoSemana, sumarDias } from "./presupuesto-calculo";
import { obtenerSesion } from "./sesion";
import { crearClienteServidor } from "./supabase/server";

/** Semana vigente y las cuatro anteriores de cada cocina, filtradas por RLS. */
export async function cargarPantallaPresupuesto() {
  const supabase = await crearClienteServidor();
  const semana = semanaDe(hoyRD());
  const anteriores = [1, 2, 3, 4].map((n) => sumarDias(semana, -7 * n));
  const [cocinas, presupuesto, { facturas, notas }, sesion] = await Promise.all([
    cargarCocinas(supabase), cargarPresupuesto(supabase), cargarMovimientos(supabase, anteriores[3]), obtenerSesion(),
  ]);
  return {
    semana, fin: sumarDias(semana, 6), avisoPct: presupuesto.avisoPct, puedeEditar: !!sesion?.permisos.has("configuracion.gestionar"),
    filas: cocinas.map((c) => {
      const previas = anteriores.map((s) => gastoSemana(facturas, notas, c.id, s)).filter((g) => g.facturas > 0);
      return {
        cocina: c, limite: presupuesto.limites[c.id]?.monto ?? null, gasto: gastoSemana(facturas, notas, c.id, semana),
        promedio: previas.length ? previas.reduce((s, g) => s + g.total, 0) / previas.length : null, semanasPromedio: previas.length,
      };
    }),
  };
}
export type PantallaPresupuesto = Awaited<ReturnType<typeof cargarPantallaPresupuesto>>;
