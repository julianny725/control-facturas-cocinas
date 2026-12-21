import type { Metadata } from "next";
import { Suspense } from "react";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { Cargando } from "@/components/sistema/Cargando";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { PanelNotificacionesEnvio } from "@/components/notificaciones/PanelNotificacionesEnvio";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { cargarNotificaciones } from "@/lib/datos-notificaciones";

export const metadata: Metadata = { title: "WhatsApp y correo" };

async function Real() {
  const d = await cargarNotificaciones();
  return <PanelNotificacionesEnvio {...d} />;
}

export default function Notificaciones() {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Administración" titulo="WhatsApp y correo"
        descripcion="Recepción de facturas por WhatsApp, avisos a encargados y resúmenes de alertas por correo. Cada mensaje queda registrado con su resultado real: si falta una credencial, se indica y no se da por enviado." />
      {supabaseConfigurado ? <Suspense fallback={<Cargando texto="Cargando notificaciones…" />}><Real /></Suspense> : <ConectarSupabase modulo="WhatsApp y correo" />}
    </div>
  );
}
