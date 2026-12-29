import type { Metadata } from "next";
import { Suspense } from "react";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { Cargando } from "@/components/sistema/Cargando";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { FaltaActualizacion, faltaMigracion } from "@/components/sistema/FaltaActualizacion";
import { PanelCuentas } from "@/components/cuentas/PanelCuentas";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { cargarCuentas } from "@/lib/datos-cuentas";

export const metadata: Metadata = { title: "Cuentas por pagar" };

async function Real() {
  let d: Awaited<ReturnType<typeof cargarCuentas>>;
  try { d = await cargarCuentas(); } catch (e) {
    if (faltaMigracion(e)) return <FaltaActualizacion archivo="cuentas-por-pagar.sql" />;
    throw e;
  }
  return <PanelCuentas {...d} />;
}

export default function CuentasPorPagar() {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Control" titulo="Cuentas por pagar"
        descripcion="Lo que se debe de las facturas aprobadas, a quién y cuándo vence. Aquí se anotan los pagos que usted ya hizo; la plataforma no mueve dinero." />
      {supabaseConfigurado ? <Suspense fallback={<Cargando />}><Real /></Suspense> : <ConectarSupabase modulo="Cuentas por pagar" />}
    </div>
  );
}
