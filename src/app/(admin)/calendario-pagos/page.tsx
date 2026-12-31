import type { Metadata } from "next";
import { Suspense } from "react";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { Cargando } from "@/components/sistema/Cargando";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { FaltaActualizacion, faltaMigracion } from "@/components/sistema/FaltaActualizacion";
import { CalendarioPagos } from "@/components/cuentas/CalendarioPagos";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { cargarCuentas } from "@/lib/datos-cuentas";

export const metadata: Metadata = { title: "Calendario de pagos" };

async function Real() {
  let d: Awaited<ReturnType<typeof cargarCuentas>>;
  try { d = await cargarCuentas(); } catch (e) {
    if (faltaMigracion(e)) return <FaltaActualizacion archivo="cuentas-por-pagar.sql" />;
    throw e;
  }
  return <CalendarioPagos cocinas={d.cocinas} cuentas={d.cuentas} hoy={d.hoy} />;
}

export default function PaginaCalendarioPagos() {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Control" titulo="Calendario de pagos"
        descripcion="Qué vence cada día y cuánto dinero necesita cada semana. Cuenta lo que falta por pagar de las facturas aprobadas." />
      {supabaseConfigurado ? <Suspense fallback={<Cargando />}><Real /></Suspense> : <ConectarSupabase modulo="Calendario de pagos" />}
    </div>
  );
}
