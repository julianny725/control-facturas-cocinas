import type { Metadata } from "next";
import { Suspense } from "react";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { Cargando } from "@/components/sistema/Cargando";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { ListaSuplidores } from "@/components/suplidores/ListaSuplidores";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { cargarSuplidores } from "@/lib/datos-suplidores";

export const metadata: Metadata = { title: "Suplidores" };

async function Real({ searchParams }: { searchParams: Promise<{ buscar?: string | string[] }> }) {
  const { buscar } = await searchParams;
  const inicial = typeof buscar === "string" ? buscar : "";
  const { cocinas, filas, puedeGestionar } = await cargarSuplidores();
  return <ListaSuplidores key={inicial} inicial={inicial} filas={filas} cocinas={cocinas} puedeGestionar={puedeGestionar} />;
}

export default function Suplidores(props: PageProps<"/suplidores">) {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Control" titulo="Suplidores" descripcion="Todos los suplidores que aparecen en las facturas, con su nota, lo aprobado y lo que está en revisión. Los que no están registrados se pueden dar de alta con un clic." />
      {supabaseConfigurado ? <Suspense fallback={<Cargando texto="Cargando suplidores…" />}><Real searchParams={props.searchParams} /></Suspense> : <ConectarSupabase modulo="Suplidores" />}
    </div>
  );
}
