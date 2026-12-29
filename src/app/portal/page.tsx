import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { obtenerSesion } from "@/lib/sesion";
import { cargarPortal } from "@/lib/datos-portal";
import { PORTAL_DEMO } from "@/lib/demo-data";
import { PortalEncargado } from "@/components/portal/PortalEncargado";
import { Cargando } from "@/components/sistema/Cargando";

export const metadata: Metadata = { title: "Mi portal" };

async function PortalReal() {
  const datos = await cargarPortal();
  if (!datos) {
    const s = await obtenerSesion();
    redirect(s && s.rol !== "encargado_cocina" ? "/" : "/acceso/invalido?motivo=inactivo");
  }
  return <PortalEncargado datos={datos} demo={false} />;
}

export default function Portal() {
  if (!supabaseConfigurado) return <PortalEncargado datos={PORTAL_DEMO} demo />;
  return <Suspense fallback={<Cargando />}><PortalReal /></Suspense>;
}
