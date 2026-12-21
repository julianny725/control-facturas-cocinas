import clsx from "clsx";
import type { LucideIcon } from "lucide-react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";

export type TonoKpi = "petroleo" | "verde" | "ambar" | "coral" | "rojo" | "noche";

const TONOS: Record<TonoKpi, string> = {
  petroleo: "bg-petroleo-50 text-petroleo-600",
  verde: "bg-verde-50 text-verde-600",
  ambar: "bg-ambar-50 text-ambar-600",
  coral: "bg-coral-50 text-coral-600",
  rojo: "bg-rojo-50 text-rojo-600",
  noche: "bg-noche-800 text-dorado-400",
};

export function KpiTarjeta({
  etiqueta, valor, detalle, icono: Icono, tono = "petroleo", variacion, variacionBuena = "sube", destacado,
}: {
  etiqueta: string;
  valor: string;
  detalle?: string;
  icono: LucideIcon;
  tono?: TonoKpi;
  variacion?: number | null;
  variacionBuena?: "sube" | "baja";
  destacado?: boolean;
}) {
  const hayVar = variacion !== undefined && variacion !== null && Number.isFinite(variacion);
  const bueno = hayVar && (variacionBuena === "sube" ? variacion! >= 0 : variacion! <= 0);
  return (
    <div className={clsx(
      "relative overflow-hidden rounded-2xl border p-4 sm:p-5",
      destacado ? "border-noche-700 bg-noche-800 text-white" : "border-linea bg-white",
    )}>
      {destacado && <div className="pointer-events-none absolute -right-10 -top-10 size-32 rounded-full bg-petroleo-600/40 blur-2xl" />}
      <div className="relative flex items-start justify-between gap-2">
        <p className={clsx("text-[12px] font-medium leading-snug", destacado ? "text-white/70" : "text-suave")}>{etiqueta}</p>
        <span className={clsx("grid size-8 shrink-0 place-items-center rounded-lg", destacado ? "bg-white/10 text-dorado-400" : TONOS[tono])}>
          <Icono className="size-4" />
        </span>
      </div>
      <p className={clsx("num relative mt-2 font-display text-[22px] font-semibold tracking-tight sm:text-[26px]", destacado ? "text-white" : "text-noche-800")}>{valor}</p>
      <div className="relative mt-1 flex min-h-5 flex-wrap items-center gap-x-2 text-[11.5px]">
        {hayVar && (
          <span className={clsx("inline-flex items-center gap-0.5 font-semibold", Math.abs(variacion!) < 0.05 ? (destacado ? "text-white/60" : "text-suave") : bueno ? "text-verde-500" : "text-coral-500")}>
            {variacion! >= 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
            {Math.abs(variacion!).toFixed(1)} %
          </span>
        )}
        {detalle && <span className={destacado ? "text-white/55" : "text-suave"}>{detalle}</span>}
      </div>
    </div>
  );
}
