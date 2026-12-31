import type { Metadata } from "next";
import { Suspense } from "react";
import { EncabezadoPagina, Tarjeta } from "@/components/ui/Tarjeta";
import { Cargando } from "@/components/sistema/Cargando";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { PanelRespaldo } from "@/components/respaldo/PanelRespaldo";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { cargarRespaldo, puedeRespaldar } from "@/lib/datos-respaldo";

export const metadata: Metadata = { title: "Copia de seguridad" };
/** «Hacer una copia ahora» copia fotos durante varios minutos si hay muchas. */
export const maxDuration = 300;

async function Contenido() {
  if (!(await puedeRespaldar())) return <Tarjeta><p className="text-sm text-suave">Solo la administradora general puede ver las copias de seguridad.</p></Tarjeta>;
  return <PanelRespaldo estado={await cargarRespaldo()} />;
}

export default function Respaldo() {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Administración" titulo="Copia de seguridad"
        descripcion="Una vez por semana se guardan solos todos los datos y las fotos de las facturas en un lugar aparte de Supabase." />
      {supabaseConfigurado ? <Suspense fallback={<Cargando />}><Contenido /></Suspense> : <ConectarSupabase modulo="Copia de seguridad" />}
    </div>
  );
}
