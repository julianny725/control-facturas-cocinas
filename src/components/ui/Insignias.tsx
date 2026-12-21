import clsx from "clsx";
import { SEMAFORO_POR_ESTADO, type EstadoDocumento, type Semaforo } from "@/lib/cocinas";

const ESTILO_SEMAFORO: Record<Semaforo, string> = {
  verde: "bg-verde-50 text-verde-600 ring-verde-500/25",
  amarillo: "bg-ambar-50 text-ambar-600 ring-ambar-500/30",
  rojo: "bg-rojo-50 text-rojo-600 ring-rojo-500/25",
};
const PUNTO: Record<Semaforo, string> = { verde: "bg-verde-500", amarillo: "bg-ambar-500", rojo: "bg-rojo-500" };

export function InsigniaEstado({ estado }: { estado: EstadoDocumento }) {
  const s = SEMAFORO_POR_ESTADO[estado];
  return (
    <span className={clsx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ring-1", ESTILO_SEMAFORO[s])}>
      <span className={clsx("size-1.5 rounded-full", PUNTO[s])} />
      {estado}
    </span>
  );
}

export function PuntoPrioridad({ prioridad }: { prioridad: "Alta" | "Media" | "Baja" }) {
  const c = prioridad === "Alta" ? "bg-rojo-500" : prioridad === "Media" ? "bg-coral-500" : "bg-petroleo-300";
  return <span className={clsx("mt-1.5 size-2 shrink-0 rounded-full ring-4", c, prioridad === "Alta" ? "ring-rojo-50" : prioridad === "Media" ? "ring-coral-50" : "ring-petroleo-50")} />;
}

export function InsigniaPrioridad({ prioridad }: { prioridad: "Alta" | "Media" | "Baja" }) {
  const c =
    prioridad === "Alta" ? "bg-rojo-50 text-rojo-600 ring-rojo-500/25"
    : prioridad === "Media" ? "bg-coral-50 text-coral-600 ring-coral-500/30"
    : "bg-petroleo-50 text-petroleo-700 ring-petroleo-300/40";
  return <span className={clsx("rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1", c)}>{prioridad}</span>;
}
