import type { Metadata } from "next";
import { Suspense } from "react";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { Cargando } from "@/components/sistema/Cargando";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { PanelPrecios } from "@/components/precios/PanelPrecios";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { cargarPrecios } from "@/lib/datos-suplidores";

export const metadata: Metadata = { title: "Inteligencia de precios" };

async function Real() {
  const d = await cargarPrecios();
  return <PanelPrecios productos={d.productos} precios={d.precios} cocinas={d.cocinas} puedeGestionar={d.puedeGestionar} />;
}

export default function Precios() {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Control" titulo="Inteligencia de precios"
        descripcion="Precios unitarios de facturas aprobadas, por producto, cocina y suplidor. Avisa cuando un precio sube más de lo configurado o cuando otra cocina compra lo mismo más barato." />
      {supabaseConfigurado ? <Suspense fallback={<Cargando texto="Cargando precios…" />}><Real /></Suspense> : <ConectarSupabase modulo="Inteligencia de precios" />}
    </div>
  );
}
