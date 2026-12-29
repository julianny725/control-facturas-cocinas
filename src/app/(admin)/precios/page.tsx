import type { Metadata } from "next";
import { Suspense } from "react";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { Cargando } from "@/components/sistema/Cargando";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { PanelPrecios } from "@/components/precios/PanelPrecios";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { cargarPrecios } from "@/lib/datos-suplidores";

export const metadata: Metadata = { title: "Precios" };

async function Real() {
  const d = await cargarPrecios();
  return <PanelPrecios productos={d.productos} precios={d.precios} cocinas={d.cocinas} compras={d.compras} hoy={d.hoy} umbral={d.umbral} puedeGestionar={d.puedeGestionar} />;
}

export default function Precios() {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Control" titulo="Precios"
        descripcion="Compare lo que paga cada cocina por el mismo producto, vea cuál suplidor sale mejor y siga cómo cambian los precios. Solo cuenta facturas aprobadas." />
      {supabaseConfigurado ? <Suspense fallback={<Cargando texto="Cargando precios…" />}><Real /></Suspense> : <ConectarSupabase modulo="Precios" />}
    </div>
  );
}
