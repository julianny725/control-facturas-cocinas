import Link from "next/link";
import { Suspense } from "react";
import { LinkIcon } from "lucide-react";
import { MotivoRechazo } from "./MotivoRechazo";

export default function EnlaceInvalido() {
  return (
    <div className="grid min-h-screen place-items-center bg-fondo p-6">
      <div className="w-full max-w-sm rounded-2xl border border-linea bg-panel p-8 text-center">
        <div className="mx-auto grid size-14 place-items-center rounded-full bg-coral-50 text-coral-600"><LinkIcon className="size-6" /></div>
        <Suspense><MotivoRechazo /></Suspense>
        <Link href="/ingresar" className="mt-6 block text-xs text-suave underline">Soy de administración</Link>
      </div>
    </div>
  );
}
