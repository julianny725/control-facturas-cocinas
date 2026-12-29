import type { Metadata } from "next";
import { EncabezadoPagina, Tarjeta } from "@/components/ui/Tarjeta";
import { FormularioClave } from "@/components/sesion/FormularioClave";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { supabaseConfigurado } from "@/lib/supabase/config";

export const metadata: Metadata = { title: "Mi contraseña" };

export default function Cuenta() {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Mi cuenta" titulo="Mi contraseña" descripcion="Cámbiela si cree que otra persona la conoce o si entró con una contraseña temporal." />
      {supabaseConfigurado ? <Tarjeta className="max-w-md"><FormularioClave modo="cambiar" /></Tarjeta> : <ConectarSupabase modulo="Mi contraseña" />}
    </div>
  );
}
