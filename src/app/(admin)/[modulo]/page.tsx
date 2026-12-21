import { notFound } from "next/navigation";
import { Construction } from "lucide-react";
import { TODAS_LAS_RUTAS } from "@/lib/navegacion";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";

const PENDIENTES = TODAS_LAS_RUTAS.filter((r) => r.fase);

export function generateStaticParams() {
  return PENDIENTES.map((r) => ({ modulo: r.href.slice(1) }));
}

export default async function ModuloPendiente({ params }: PageProps<"/[modulo]">) {
  const { modulo } = await params;
  const ruta = PENDIENTES.find((r) => r.href === `/${modulo}`);
  if (!ruta) notFound();
  const Icono = ruta.icono;
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo={`Fase ${ruta.fase}`} titulo={ruta.etiqueta} />
      <div className="grid place-items-center rounded-2xl border border-dashed border-petroleo-200 bg-white px-6 py-20 text-center">
        <div className="relative">
          <Icono className="size-12 text-petroleo-300" />
          <Construction className="absolute -bottom-1 -right-2 size-5 text-dorado-500" />
        </div>
        <p className="mt-4 font-display text-xl font-semibold text-noche-800">Módulo programado para la Fase {ruta.fase}</p>
        <p className="mt-1 max-w-md text-sm text-suave">El acceso ya está reservado en la navegación. Este módulo se construye y se conecta a la base de datos en su fase correspondiente.</p>
      </div>
    </div>
  );
}
