import type { Metadata } from "next";
import { Suspense } from "react";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { Cargando } from "@/components/sistema/Cargando";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { EnVivo } from "@/components/sistema/EnVivo";
import { FaltaActualizacion, faltaMigracion } from "@/components/sistema/FaltaActualizacion";
import { PanelMonitoreo } from "@/components/monitoreo/PanelMonitoreo";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { cargarMonitoreo } from "@/lib/datos-monitoreo";

export const metadata: Metadata = { title: "Monitoreo de envíos" };

const TABLAS = ["envios", "documentos", "facturas", "lecturas_ocr", "auditorias_ia", "alertas", "aprobaciones", "observaciones"];

async function Real() {
  let d: Awaited<ReturnType<typeof cargarMonitoreo>>;
  try {
    d = await cargarMonitoreo();
  } catch (e) {
    if (faltaMigracion(e)) return <FaltaActualizacion archivo="fase-9-whatsapp-correo.sql" />;
    throw e;
  }
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><EnVivo tablas={TABLAS} generado={d.generado} /></div>
      <PanelMonitoreo {...d} />
    </div>
  );
}

export default function Monitoreo() {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="General" titulo="Monitoreo de envíos"
        descripcion="Lo que llega de cada cocina en este momento: envíos, documentos, lectura OCR, auditoría y alertas, sin recargar la página." />
      {supabaseConfigurado ? <Suspense fallback={<Cargando texto="Conectando…" />}><Real /></Suspense> : <ConectarSupabase modulo="Monitoreo de envíos" />}
    </div>
  );
}
