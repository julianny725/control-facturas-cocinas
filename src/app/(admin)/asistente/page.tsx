import type { Metadata } from "next";
import { Suspense } from "react";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { Cargando } from "@/components/sistema/Cargando";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { ConectarIA } from "@/components/sistema/ConectarIA";
import { ChatAsistente } from "@/components/asistente/ChatAsistente";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { obtenerSesion } from "@/lib/sesion";

export const metadata: Metadata = { title: "Asistente inteligente de control" };

async function Real() {
  const sesion = await obtenerSesion();
  if (!sesion?.permisos.has("asistente.usar")) return <p className="text-sm text-suave">Su usuario no tiene el permiso “Asistente IA”. Pídalo a un administrador.</p>;
  if (!process.env.ANTHROPIC_API_KEY) return <ConectarIA />;
  return <ChatAsistente nombre={sesion.nombre.split(" ")[0]} />;
}

export default function Asistente() {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Administración" titulo="Asistente inteligente de control"
        descripcion="Pregunte en sus palabras por gastos, envíos, facturas con problemas o precios. Responde solo con datos de la plataforma y enlaza las facturas que respaldan cada respuesta." />
      {supabaseConfigurado ? <Suspense fallback={<Cargando />}><Real /></Suspense> : <ConectarSupabase modulo="Asistente IA" />}
    </div>
  );
}
