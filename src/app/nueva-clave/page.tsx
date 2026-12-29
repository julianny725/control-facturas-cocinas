import type { Metadata } from "next";
import { FormularioClave } from "@/components/sesion/FormularioClave";
import { Recuadro } from "@/components/sesion/Recuadro";

export const metadata: Metadata = { title: "Contraseña nueva" };

export default function NuevaClave() {
  return (
    <Recuadro titulo="Cree su contraseña nueva" texto="Al guardarla entrará a la plataforma.">
      <FormularioClave modo="nueva" />
    </Recuadro>
  );
}
