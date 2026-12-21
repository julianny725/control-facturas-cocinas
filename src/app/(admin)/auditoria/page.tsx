import type { Metadata } from "next";
import { Suspense } from "react";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { Cargando } from "@/components/sistema/Cargando";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { PanelAuditoria } from "@/components/auditoria/PanelAuditoria";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { cargarAuditoria } from "@/lib/datos-facturas";

export const metadata: Metadata = { title: "Auditoría inteligente" };

async function AuditoriaReal() {
  const { cocinas, filas, puedeAuditar } = await cargarAuditoria();
  return <PanelAuditoria filas={filas} cocinas={cocinas} puedeAuditar={puedeAuditar} />;
}

export default function Auditoria() {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Documentos" titulo="Auditoría inteligente"
        descripcion="Cada factura se revisa al leerla y al corregirla: RNC del comprador autorizado, RNC del suplidor, fechas y período, tipo y vigencia del NCF, duplicados y montos." />
      {supabaseConfigurado
        ? <Suspense fallback={<Cargando texto="Cargando auditoría…" />}><AuditoriaReal /></Suspense>
        : <ConectarSupabase modulo="Auditoría inteligente" />}
    </div>
  );
}
