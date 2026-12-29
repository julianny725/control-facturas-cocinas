import type { Metadata } from "next";
import { Suspense } from "react";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { Cargando } from "@/components/sistema/Cargando";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { FaltaActualizacion, faltaMigracion } from "@/components/sistema/FaltaActualizacion";
import { PanelGastos } from "@/components/gastos/PanelGastos";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { cargarGastos } from "@/lib/datos-gastos";
import { obtenerSesion } from "@/lib/sesion";

export const metadata: Metadata = { title: "Gastos y estadísticas" };

async function Real() {
  const sesion = await obtenerSesion();
  if (!sesion?.permisos.has("reportes.ver")) return <p className="text-sm text-suave">Su usuario no tiene el permiso “Reportes”. Pídalo a un administrador.</p>;
  let d: Awaited<ReturnType<typeof cargarGastos>>;
  try { d = await cargarGastos(); } catch (e) {
    if (faltaMigracion(e)) return <FaltaActualizacion archivo="fase-12-gastos-notas-credito.sql" />;
    throw e;
  }
  return <PanelGastos {...d} />;
}

export default function Gastos() {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Control" titulo="Gastos y estadísticas"
        descripcion="Consolidado de las seis cocinas por semana, mes, año, suplidor, categoría y producto. Lo aprobado por administración se muestra separado de lo leído automáticamente que aún no se aprueba." />
      {supabaseConfigurado ? <Suspense fallback={<Cargando texto="Calculando gastos…" />}><Real /></Suspense> : <ConectarSupabase modulo="Gastos y estadísticas" />}
    </div>
  );
}
