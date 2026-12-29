import type { Metadata } from "next";
import { Suspense } from "react";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { Cargando } from "@/components/sistema/Cargando";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { PanelPresupuesto } from "@/components/presupuesto/PanelPresupuesto";
import { cargarPantallaPresupuesto } from "@/lib/datos-presupuesto";
import { obtenerSesion } from "@/lib/sesion";
import { supabaseConfigurado } from "@/lib/supabase/config";

export const metadata: Metadata = { title: "Presupuesto por cocina" };

async function Real() {
  const sesion = await obtenerSesion();
  if (!sesion?.permisos.has("reportes.ver")) return <p className="text-sm text-suave">Su usuario no tiene el permiso “Reportes”. Pídalo a un administrador.</p>;
  return <PanelPresupuesto {...await cargarPantallaPresupuesto()} />;
}

export default function Presupuesto() {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Control" titulo="Presupuesto por cocina"
        descripcion="Ponga cuánto puede gastar cada cocina por semana. La plataforma crea una alerta cuando se acerca al límite y otra si se pasa." />
      {supabaseConfigurado ? <Suspense fallback={<Cargando texto="Calculando la semana…" />}><Real /></Suspense> : <ConectarSupabase modulo="Presupuesto por cocina" />}
    </div>
  );
}
