import type { Metadata } from "next";
import { Suspense } from "react";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { Cargando } from "@/components/sistema/Cargando";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { FaltaActualizacion, faltaMigracion } from "@/components/sistema/FaltaActualizacion";
import { PanelNotas } from "@/components/notas/PanelNotas";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { cargarNotas } from "@/lib/datos-notas";

export const metadata: Metadata = { title: "Notas de crédito" };

async function Real() {
  let d: Awaited<ReturnType<typeof cargarNotas>>;
  try { d = await cargarNotas(); } catch (e) {
    if (faltaMigracion(e)) return <FaltaActualizacion archivo="fase-12-gastos-notas-credito.sql" />;
    throw e;
  }
  return <PanelNotas {...d} />;
}

export default function NotasCredito() {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Documentos" titulo="Notas de crédito y devoluciones"
        descripcion="Notas de crédito, devoluciones, anulaciones y ajustes, cada una relacionada con su factura original. Solo se descuentan del gasto cuando administración las aprueba, y nunca por encima del total de la factura." />
      {supabaseConfigurado ? <Suspense fallback={<Cargando />}><Real /></Suspense> : <ConectarSupabase modulo="Notas de crédito" />}
    </div>
  );
}
