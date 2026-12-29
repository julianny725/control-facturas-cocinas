import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Recuadro } from "@/components/sesion/Recuadro";
import { Cargando } from "@/components/sistema/Cargando";
import { obtenerSesion } from "@/lib/sesion";

export const metadata: Metadata = { title: "Cambiar de cuenta" };

async function Pregunta({ searchParams }: { searchParams: Promise<{ enlace?: string }> }) {
  const { enlace } = await searchParams;
  if (!enlace || !/^[A-Za-z0-9_-]{43}$/.test(enlace)) redirect("/acceso/invalido?motivo=enlace");
  const s = await obtenerSesion();
  if (!s || s.rol === "encargado_cocina") redirect(`/acceso/${enlace}`);
  // Son enlaces normales (<a>): el enlace del encargado no debe abrirse por adelantado.
  return (
    <Recuadro titulo="Este enlace es de un encargado" texto={<>En este navegador está abierta la cuenta de <strong>{s.nombre}</strong>. Si abre el portal del encargado aquí, saldrá de esa cuenta.</>}>
      <div className="grid gap-2">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="flex h-11 items-center justify-center rounded-xl bg-petroleo-600 text-sm font-semibold text-white">Seguir en mi cuenta</a>
        <a href={`/acceso/${enlace}?cambiar=si`} rel="nofollow" className="flex h-11 items-center justify-center rounded-xl border border-linea text-sm font-medium text-noche-700">Salir y abrir el portal</a>
      </div>
      <p className="mt-4 text-xs text-suave">Para probar el portal sin salir de su cuenta, abra el enlace en una ventana de incógnito o en otro teléfono.</p>
    </Recuadro>
  );
}

export default function CambiarCuenta({ searchParams }: { searchParams: Promise<{ enlace?: string }> }) {
  return <Suspense fallback={<Cargando />}><Pregunta searchParams={searchParams} /></Suspense>;
}
