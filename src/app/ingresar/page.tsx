import type { Metadata } from "next";
import { Suspense } from "react";
import { ShieldCheck } from "lucide-react";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { FormularioIngreso } from "./FormularioIngreso";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";

export const metadata: Metadata = { title: "Ingresar" };

export default function Ingresar() {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-noche-800 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute -left-24 -top-24 size-96 rounded-full bg-petroleo-600/40 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <div className="grid size-11 place-items-center rounded-xl bg-gradient-to-br from-petroleo-500 to-petroleo-700 ring-1 ring-dorado-500/60"><ShieldCheck className="size-5 text-dorado-400" /></div>
          <div className="leading-tight">
            <p className="font-display text-lg font-semibold">Control Documental</p>
            <p className="text-[11px] uppercase tracking-[0.18em] text-dorado-400">Seis cocinas</p>
          </div>
        </div>
        <div className="relative">
          <p className="font-display text-4xl font-semibold leading-tight">Recepción, auditoría y control de facturas en un solo lugar.</p>
          <p className="mt-4 max-w-md text-sm text-white/60">Ningún documento original se pierde, ninguna factura desaparece del historial y ninguna aprobación ocurre sin dejar evidencia.</p>
        </div>
        <p className="relative text-xs text-white/40">Acceso exclusivo para personal autorizado.</p>
      </div>
      <div className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-sm">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-dorado-600">Administración</p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-noche-800">Ingresar</h1>
          <p className="mt-1 text-sm text-suave">Los encargados de cocina entran con su enlace personal enviado por WhatsApp.</p>
          <div className="mt-8">
            {supabaseConfigurado ? <Suspense><FormularioIngreso /></Suspense> : <ConectarSupabase modulo="Inicio de sesión" />}
          </div>
        </div>
      </div>
    </div>
  );
}
