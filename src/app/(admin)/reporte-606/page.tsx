import type { Metadata } from "next";
import { Suspense } from "react";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { Cargando } from "@/components/sistema/Cargando";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { FaltaActualizacion } from "@/components/sistema/FaltaActualizacion";
import { Panel606 } from "@/components/reporte606/Panel606";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { cargar606 } from "@/lib/datos-606";

export const metadata: Metadata = { title: "Reporte 606" };
type Busqueda = Promise<{ empresa?: string | string[]; mes?: string | string[] }>;
const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

async function Real({ searchParams }: { searchParams: Busqueda }) {
  const b = await searchParams;
  const d = await cargar606(uno(b.empresa), uno(b.mes));
  if (!d) return <p className="text-sm text-suave">Para ver el 606 su usuario necesita los permisos “Reportes” y “Ver las seis cocinas”. Pídalos a un administrador.</p>;
  return (
    <div className="space-y-6">
      {!d.instalada && <FaltaActualizacion archivo="reporte-606.sql" />}
      <Panel606 key={`${d.empresa?.id}-${d.mes}`} empresas={d.empresas} empresa={d.empresa} mes={d.mes} hoy={d.hoy} reporte={d.reporte} sinEmpresa={d.sinEmpresa} puedeEditar={d.puedeEditar} />
    </div>
  );
}

export default function Pagina606({ searchParams }: { searchParams: Busqueda }) {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Control" titulo="Reporte 606 para la DGII"
        descripcion="Las compras del mes de cada empresa, con los datos ya leídos de las facturas aprobadas. Complete lo que falte, descargue el archivo y páselo a su contable." />
      {supabaseConfigurado ? <Suspense fallback={<Cargando texto="Preparando el 606…" />}><Real searchParams={searchParams} /></Suspense> : <ConectarSupabase modulo="Reporte 606" />}
    </div>
  );
}
