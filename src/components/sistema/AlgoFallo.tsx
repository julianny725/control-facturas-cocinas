"use client";

import { useEffect } from "react";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { Boton } from "@/components/ui/Tarjeta";

/** Pantalla cuando una página no pudo cargar. El detalle técnico no se muestra; el código sirve para buscarlo en el registro. */
export function AlgoFallo({ error, reintentar }: { error: unknown; reintentar: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  const codigo = (error as { digest?: string } | null)?.digest;
  return (
    <div role="alert" className="mx-auto my-10 max-w-md rounded-2xl border border-linea bg-panel p-8 text-center">
      <TriangleAlert className="mx-auto size-8 text-coral-600" />
      <h1 className="mt-3 font-display text-xl font-semibold text-noche-800">Esta pantalla no pudo cargar</h1>
      <p className="mt-2 text-sm text-suave">Puede ser la conexión. Sus datos no se han perdido. Toque el botón para intentar de nuevo; si sigue igual, espere unos minutos.</p>
      <div className="mt-5 flex justify-center"><Boton onClick={reintentar}><RefreshCw className="size-4" /> Intentar de nuevo</Boton></div>
      {codigo && <p className="mt-4 text-[11px] text-suave">Código del error: {codigo}</p>}
    </div>
  );
}
