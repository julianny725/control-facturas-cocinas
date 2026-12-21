import type { Metadata } from "next";
import { Suspense } from "react";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { Cargando } from "@/components/sistema/Cargando";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { FaltaActualizacion, faltaMigracion } from "@/components/sistema/FaltaActualizacion";
import { PanelCortes } from "@/components/cortes/PanelCortes";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { cargarCortes } from "@/lib/datos-cortes";
import { obtenerSesion } from "@/lib/sesion";

export const metadata: Metadata = { title: "Cortes semanales" };
// Cerrar la semana genera los expedientes (con las fotos originales): puede tardar.
export const maxDuration = 300;

async function Real({ searchParams }: { searchParams: PageProps<"/cortes">["searchParams"] }) {
  const sesion = await obtenerSesion();
  if (!sesion || !["periodos.gestionar", "expedientes.generar", "reportes.ver"].some((p) => sesion.permisos.has(p)))
    return <p className="text-sm text-suave">Su usuario no tiene permiso para ver los cortes semanales. Pídalo a un administrador.</p>;
  const sp = await searchParams;
  const semana = typeof sp.semana === "string" ? sp.semana : undefined;
  let d: Awaited<ReturnType<typeof cargarCortes>>;
  try { d = await cargarCortes(semana); } catch (e) {
    if (faltaMigracion(e)) return <FaltaActualizacion archivo="fase-13-cortes-expedientes.sql" />;
    throw e;
  }
  return <PanelCortes {...d} />;
}

export default function Cortes(props: PageProps<"/cortes">) {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Control" titulo="Cortes semanales"
        descripcion="Qué se recibió cada semana, qué falta por revisar y quién no envió. Desde aquí se cierra la semana y se generan los expedientes listos para imprimir." />
      {supabaseConfigurado ? <Suspense fallback={<Cargando texto="Cargando semanas…" />}><Real searchParams={props.searchParams} /></Suspense> : <ConectarSupabase modulo="Cortes semanales" />}
    </div>
  );
}
