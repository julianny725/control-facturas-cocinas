import type { Metadata } from "next";
import { Suspense } from "react";
import { PanelBetaagro } from "@/components/betaagro/PanelBetaagro";
import { Cargando } from "@/components/sistema/Cargando";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { FaltaActualizacion } from "@/components/sistema/FaltaActualizacion";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { cargarBetaagro } from "@/lib/datos-betaagro";
import { supabaseConfigurado } from "@/lib/supabase/config";

export const metadata: Metadata = { title: "Betaagro" };

async function Real() {
  const d = await cargarBetaagro();
  return d ? <PanelBetaagro {...d} /> : <FaltaActualizacion archivo="betaagro.sql" />;
}

export default function Betaagro() {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Empresa de compras" titulo="Betaagro"
        descripcion="Las carnes, el pollo, los pescados, los vegetales, las frutas y los víveres se compran solo a nombre de Betaagro. Aquí ve las facturas que usted sube y para qué cocina fue cada compra. Las que envían los encargados van a su caja chica." />
      {supabaseConfigurado ? <Suspense fallback={<Cargando />}><Real /></Suspense> : <ConectarSupabase modulo="Betaagro" />}
    </div>
  );
}
