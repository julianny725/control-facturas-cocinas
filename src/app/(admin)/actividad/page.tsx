import type { Metadata } from "next";
import { Suspense } from "react";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { Cargando } from "@/components/sistema/Cargando";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { PanelActividad } from "@/components/actividad/PanelActividad";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { cargarActividad, POR_PAGINA } from "@/lib/datos-actividad";

export const metadata: Metadata = { title: "Registro de actividad" };

async function Real({ searchParams }: { searchParams: PageProps<"/actividad">["searchParams"] }) {
  const sp = await searchParams;
  const uno = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const pagina = Math.max(1, Number(uno("pagina")) || 1);
  const d = await cargarActividad({ cocina: uno("cocina"), entidad: uno("entidad"), actor: uno("actor"), desde: uno("desde"), hasta: uno("hasta"), pagina });
  return <PanelActividad cocinas={d.cocinas} filas={d.filas} total={d.total} usuarios={d.usuarios} pagina={pagina} porPagina={POR_PAGINA} />;
}

export default function Actividad(props: PageProps<"/actividad">) {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Administración" titulo="Registro de actividad"
        descripcion="Quién envió, recibió, revisó, aprobó, rechazó o modificó cada registro, cuándo, en qué cocina, con qué motivo, y el estado anterior y nuevo." />
      {supabaseConfigurado ? <Suspense fallback={<Cargando texto="Cargando historial…" />}><Real searchParams={props.searchParams} /></Suspense> : <ConectarSupabase modulo="Registro de actividad" />}
    </div>
  );
}
