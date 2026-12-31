import type { Metadata } from "next";
import { Suspense } from "react";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { Cargando } from "@/components/sistema/Cargando";
import { ConectarIA } from "@/components/sistema/ConectarIA";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { FaltaActualizacion, faltaMigracion } from "@/components/sistema/FaltaActualizacion";
import { PanelSubidas } from "@/components/subidas/PanelSubidas";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { cargarSubidas } from "@/lib/datos-subidas";
import { iaConfigurada } from "@/lib/ocr/procesar";

/** Las facturas se leen con Claude después de responder; una tanda grande tarda varios minutos. */
export const maxDuration = 300;

export const metadata: Metadata = { title: "Subir facturas" };

async function Real() {
  let d: Awaited<ReturnType<typeof cargarSubidas>>;
  try { d = await cargarSubidas(); } catch (e) {
    if (faltaMigracion(e)) return <FaltaActualizacion archivo="subir-facturas.sql" />;
    throw e;
  }
  return <>{!iaConfigurada() && <ConectarIA />}<PanelSubidas {...d} /></>;
}

export default function SubirFacturas() {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Documentos" titulo="Subir facturas"
        descripcion="Las facturas de suplidores que usted maneja: arroz, carne y demás. El programa las lee y las lleva a su cocina o a Betaagro, su suplidor y su categoría. No tocan la caja chica." />
      {supabaseConfigurado ? <Suspense fallback={<Cargando />}><Real /></Suspense> : <ConectarSupabase modulo="Subir facturas" />}
    </div>
  );
}
