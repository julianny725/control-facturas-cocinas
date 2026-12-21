import { Suspense } from "react";
import { LinkIcon } from "lucide-react";
import { MotivoRechazo } from "./MotivoRechazo";

export default function EnlaceInvalido() {
  return (
    <div className="grid min-h-screen place-items-center bg-fondo p-6">
      <div className="w-full max-w-sm rounded-2xl border border-linea bg-white p-8 text-center">
        <div className="mx-auto grid size-14 place-items-center rounded-full bg-coral-50 text-coral-600"><LinkIcon className="size-6" /></div>
        <h1 className="mt-4 font-display text-2xl font-semibold text-noche-800">No se pudo abrir el enlace</h1>
        <Suspense><MotivoRechazo /></Suspense>
        <p className="mt-4 text-xs text-suave">Pida a administración que le envíe un enlace nuevo por WhatsApp.</p>
      </div>
    </div>
  );
}
