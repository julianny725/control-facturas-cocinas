import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Camera, ChefHat } from "lucide-react";
import { crearClienteServidor } from "@/lib/supabase/server";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { Cargando } from "@/components/sistema/Cargando";

export const metadata: Metadata = { title: "Mi portal" };

async function Contenido() {
  if (!supabaseConfigurado) redirect("/ingresar");
  const supabase = await crearClienteServidor();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/acceso/invalido?motivo=enlace");
  const { data: enc } = await supabase.from("encargados").select("nombre_completo, cocinas(nombre, provincia)").eq("usuario_id", claims.claims.sub).maybeSingle();
  if (!enc) redirect("/");
  const cocina = enc.cocinas as unknown as { nombre: string; provincia: string } | null;
  return (
    <div className="mx-auto max-w-md p-5">
      <div className="rounded-2xl bg-noche-800 p-5 text-white">
        <p className="text-[11px] uppercase tracking-[0.18em] text-dorado-400">Portal del encargado</p>
        <h1 className="mt-1 font-display text-2xl font-semibold">{enc.nombre_completo}</h1>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-white/70"><ChefHat className="size-4" /> {cocina?.nombre} · {cocina?.provincia}</p>
      </div>
      <div className="mt-5 rounded-2xl border border-dashed border-petroleo-200 bg-white p-6 text-center">
        <Camera className="mx-auto size-10 text-petroleo-300" />
        <p className="mt-3 font-display text-lg font-semibold text-noche-800">Su acceso está activo</p>
        <p className="mt-1 text-sm text-suave">El envío de fotografías y facturas se habilita en la siguiente etapa del sistema (Fase 3).</p>
      </div>
    </div>
  );
}

export default function Portal() {
  return <main className="min-h-screen bg-fondo"><Suspense fallback={<Cargando />}><Contenido /></Suspense></main>;
}
