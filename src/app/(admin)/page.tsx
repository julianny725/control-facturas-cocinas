import { Suspense } from "react";
import { Dashboard } from "@/components/dashboard/Dashboard";
import { DATOS_DEMO } from "@/lib/demo-data";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { cargarDatosDashboard } from "@/lib/datos";
import { Cargando } from "@/components/sistema/Cargando";

async function DashboardReal() {
  const datos = await cargarDatosDashboard();
  return <Dashboard datos={datos} />;
}

export default function Inicio() {
  if (!supabaseConfigurado) return <Dashboard datos={DATOS_DEMO} />;
  return (
    <Suspense fallback={<Cargando texto="Cargando indicadores…" />}>
      <DashboardReal />
    </Suspense>
  );
}
