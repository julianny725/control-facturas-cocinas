import type { Metadata } from "next";
import { Suspense } from "react";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { Cargando } from "@/components/sistema/Cargando";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { PanelCumplimiento } from "@/components/cumplimiento/PanelCumplimiento";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { cargarCumplimiento } from "@/lib/datos-cumplimiento";

export const metadata: Metadata = { title: "Cumplimiento de encargados" };

async function Real({ searchParams }: { searchParams: PageProps<"/cumplimiento">["searchParams"] }) {
  const sp = await searchParams;
  const n = [4, 8, 12, 26].includes(Number(sp.semanas)) ? Number(sp.semanas) : 8;
  const d = await cargarCumplimiento(n);
  return <PanelCumplimiento cocinas={d.cocinas} semanas={d.semanas} porCocina={d.porCocina} porEncargado={d.porEncargado} numSemanas={n} />;
}

export default function Cumplimiento(props: PageProps<"/cumplimiento">) {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Control" titulo="Cumplimiento de encargados"
        descripcion="Quién envió a tiempo, tarde o no envió, semana por semana, con las fechas reales de apertura y cierre." />
      {supabaseConfigurado ? <Suspense fallback={<Cargando texto="Calculando cumplimiento…" />}><Real searchParams={props.searchParams} /></Suspense> : <ConectarSupabase modulo="Cumplimiento" />}
    </div>
  );
}
