import type { Metadata } from "next";
import { Suspense } from "react";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { Cargando } from "@/components/sistema/Cargando";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { FaltaActualizacion, faltaMigracion } from "@/components/sistema/FaltaActualizacion";
import { PanelCaja } from "@/components/caja/PanelCaja";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { cargarCajas } from "@/lib/datos-caja";

export const metadata: Metadata = { title: "Caja chica" };

async function Real() {
  let d: Awaited<ReturnType<typeof cargarCajas>>;
  try { d = await cargarCajas(); } catch (e) {
    if (faltaMigracion(e)) return <FaltaActualizacion archivo="facturas-a-caja-chica.sql" />;
    throw e;
  }
  return <PanelCaja {...d} />;
}

export default function CajaChica() {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Control" titulo="Caja chica"
        descripcion="El efectivo que tiene cada cocina para gastos pequeños. Cada factura que envía el encargado por su enlace se descuenta sola de su caja." />
      {supabaseConfigurado ? <Suspense fallback={<Cargando />}><Real /></Suspense> : <ConectarSupabase modulo="Caja chica" />}
    </div>
  );
}
