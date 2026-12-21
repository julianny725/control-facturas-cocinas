import type { Metadata } from "next";
import { Suspense } from "react";
import { CentroAlertas } from "@/components/alertas/CentroAlertas";
import { Cargando } from "@/components/sistema/Cargando";
import { DATOS_DEMO } from "@/lib/demo-data";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { cargarDatosDashboard } from "@/lib/datos";

export const metadata: Metadata = { title: "Centro de alertas" };

async function AlertasReales() {
  const d = await cargarDatosDashboard();
  return <CentroAlertas alertas={d.alertas} cocinas={d.cocinas} encargados={d.encargados} demo={false} />;
}

export default function Alertas() {
  if (!supabaseConfigurado) return <CentroAlertas alertas={DATOS_DEMO.alertas} cocinas={DATOS_DEMO.cocinas} encargados={DATOS_DEMO.encargados} demo />;
  return <Suspense fallback={<Cargando />}><AlertasReales /></Suspense>;
}
