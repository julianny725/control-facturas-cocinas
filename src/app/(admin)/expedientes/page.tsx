import type { Metadata } from "next";
import { Suspense } from "react";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { Cargando } from "@/components/sistema/Cargando";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { FaltaActualizacion, faltaMigracion } from "@/components/sistema/FaltaActualizacion";
import { PanelExpedientes } from "@/components/expedientes/PanelExpedientes";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { crearClienteServidor } from "@/lib/supabase/server";
import { cargarCocinas } from "@/lib/datos";
import { cargarExpedientes } from "@/lib/datos-cortes";
import { obtenerSesion } from "@/lib/sesion";
import { hoyRD } from "@/lib/periodos";

export const metadata: Metadata = { title: "Expedientes semanales" };

async function Real() {
  const sesion = await obtenerSesion();
  if (!sesion || !["expedientes.generar", "reportes.ver"].some((p) => sesion.permisos.has(p)))
    return <p className="text-sm text-suave">Su usuario no tiene el permiso «Expedientes». Pídalo a un administrador.</p>;
  let d: Awaited<ReturnType<typeof cargar>>;
  try { d = await cargar(); } catch (e) {
    if (faltaMigracion(e)) return <FaltaActualizacion archivo="fase-13-cortes-expedientes.sql" />;
    throw e;
  }
  return <PanelExpedientes {...d} />;
}

async function cargar() {
  const supabase = await crearClienteServidor();
  await supabase.rpc("periodo_actual", {});
  const [cocinas, expedientes, semanas] = await Promise.all([
    cargarCocinas(supabase),
    cargarExpedientes(supabase),
    supabase.from("periodos_semanales").select("id, apertura, cierre, estado").is("cocina_id", null).lte("apertura", new Date().toISOString()).order("apertura", { ascending: false }).limit(52),
  ]);
  if (semanas.error) throw new Error(semanas.error.message);
  return { cocinas, expedientes, semanas: semanas.data ?? [], hoy: hoyRD().slice(0, 7) };
}

export default function Expedientes() {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Documentos" titulo="Expedientes e impresión"
        descripcion="Expedientes semanales guardados y centro de impresión en A4: portada, índice, numeración de páginas y fotografías originales sin recortes." />
      {supabaseConfigurado ? <Suspense fallback={<Cargando texto="Cargando expedientes…" />}><Real /></Suspense> : <ConectarSupabase modulo="Expedientes" />}
    </div>
  );
}
