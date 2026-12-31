import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { Cargando } from "@/components/sistema/Cargando";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { crearClienteServidor } from "@/lib/supabase/server";
import { cargarCocinas } from "@/lib/datos";
import { obtenerSesion } from "@/lib/sesion";
import { INICIO_CONTABLE } from "@/lib/contable";
import { ahoraServidor, inicioSemana } from "@/lib/periodos";
import { TablaEncargados, type FilaEncargado } from "@/components/encargados/TablaEncargados";

export const metadata: Metadata = { title: "Encargados y accesos" };

async function Contenido() {
  const supabase = await crearClienteServidor();
  const sesion = await obtenerSesion();
  if (sesion?.rol === "contable") redirect(INICIO_CONTABLE); // teléfonos y enlaces de los encargados
  const ahora = ahoraServidor();
  const semana = new Date(inicioSemana(ahora)).toISOString();
  const [cocinas, { data, error }] = await Promise.all([
    cargarCocinas(supabase),
    supabase.from("encargados")
      .select("id, nombre_completo, telefono, whatsapp, correo, usuario, cocina_id, estado_acceso, fecha_registro, ultima_actividad, enlaces_acceso(expira_en, revocado_en, ultimo_uso), envios(recibido_en)")
      .order("nombre_completo"),
  ]);
  if (error) throw new Error(error.message);
  const filas: FilaEncargado[] = (data ?? []).map((e) => {
    const enlaces = (e.enlaces_acceso ?? []) as { expira_en: string; revocado_en: string | null; ultimo_uso: string | null }[];
    const envios = (e.envios ?? []) as { recibido_en: string }[];
    const vigente = enlaces.find((l) => !l.revocado_en && new Date(l.expira_en).getTime() > ahora);
    return {
      id: e.id, nombre: e.nombre_completo, telefono: e.telefono, whatsapp: e.whatsapp, correo: e.correo, usuario: e.usuario,
      cocinaId: e.cocina_id, estado: e.estado_acceso, registro: e.fecha_registro, ultimaActividad: e.ultima_actividad,
      enlaceVigenteHasta: vigente?.expira_en ?? null, enlaceSinRevocar: enlaces.some((l) => !l.revocado_en),
      enviosTotales: envios.length,
      enviosSemana: envios.filter((x) => x.recibido_en >= semana).length,
    };
  });
  return <TablaEncargados filas={filas} cocinas={cocinas} puedeGestionar={!!sesion?.permisos.has("encargados.gestionar")} />;
}

export default function Encargados() {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Administración" titulo="Encargados y accesos"
        descripcion="Registre a los encargados, asígneles su cocina y envíeles su enlace personal y seguro por WhatsApp. Cada encargado solo puede ver su propia cocina." />
      {supabaseConfigurado
        ? <Suspense fallback={<Cargando texto="Cargando encargados…" />}><Contenido /></Suspense>
        : <ConectarSupabase modulo="Encargados y accesos" />}
    </div>
  );
}
