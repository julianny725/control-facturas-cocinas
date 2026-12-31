import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { crearClienteServidor } from "@/lib/supabase/server";
import { obtenerSesion } from "@/lib/sesion";
import { TIPO_LECTURA_DETENIDA } from "@/lib/ocr/detenida";

/** Franja visible en todo el panel mientras la lectura con Claude esté detenida. */
export async function AvisoLectura() {
  const s = await obtenerSesion();
  if (!s || s.rol === "encargado_cocina" || s.rol === "contable") return null;
  const supabase = await crearClienteServidor();
  const { data } = await supabase.from("alertas").select("motivo").eq("tipo", TIPO_LECTURA_DETENIDA).neq("estado", "resuelta").order("creado_en", { ascending: false }).limit(1).maybeSingle();
  const motivo = data?.motivo ?? (process.env.ANTHROPIC_API_KEY ? null : "Falta la clave de Claude en el servidor.");
  if (!motivo) return null;
  return (
    <div role="alert" className="no-print mb-6 flex items-start gap-3 rounded-2xl border border-rojo-500/30 bg-rojo-50 p-4 text-sm">
      <AlertTriangle className="mt-0.5 size-5 shrink-0 text-rojo-600" />
      <div>
        <p className="font-semibold text-rojo-600">La lectura de facturas está detenida</p>
        <p className="mt-0.5 text-noche-800">Las fotos se siguen recibiendo y guardando, pero no se leen. {motivo}</p>
        <p className="mt-1 text-noche-800">Cuando lo resuelva, entre a <Link href="/facturas" className="font-semibold text-petroleo-700 underline">Facturas</Link> y pulse «Leer pendientes». Este aviso se quita solo cuando una lectura sale bien.</p>
      </div>
    </div>
  );
}
