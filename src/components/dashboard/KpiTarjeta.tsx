import clsx from "clsx";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowDownRight, ArrowUpRight, ChevronRight } from "lucide-react";
import { fmtN } from "@/lib/formato";
import { NumeroAnimado } from "@/components/ui/NumeroAnimado";

/** Cambio frente al período anterior. `buena` indica si subir es buena o mala noticia. */
export function Variacion({ valor, buena, oscuro }: { valor?: number | null; buena: "sube" | "baja"; oscuro?: boolean }) {
  if (valor === undefined || valor === null || !Number.isFinite(valor)) return null;
  const neutra = Math.abs(valor) < 0.05;
  const bien = buena === "sube" ? valor >= 0 : valor <= 0;
  const color = neutra ? (oscuro ? "text-white/80" : "text-suave")
    : bien ? (oscuro ? "text-[#8fe3bb]" : "text-verde-600")
    : oscuro ? "text-[#ffb8a6]" : "text-coral-600";
  return (
    <span className={clsx("inline-flex items-center gap-0.5 font-semibold", color)} title="Frente al período anterior equivalente">
      {!neutra && (valor > 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />)}
      {Math.abs(valor).toFixed(1)} %
    </span>
  );
}

/** Indicador que requiere atención; toda la tarjeta lleva a la pantalla donde se resuelve. */
export function KpiTarjeta({ href, etiqueta, valor, detalle, icono: Icono, tono, variacion }: {
  href: string;
  etiqueta: string;
  valor: number;
  detalle?: string;
  icono: LucideIcon;
  tono: "coral" | "rojo";
  variacion?: number | null;
}) {
  const color = valor === 0 ? "text-verde-600" : tono === "rojo" ? "text-rojo-500" : "text-coral-600";
  return (
    <Link href={href} className="group flex flex-col rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(12,26,46,0.05),0_8px_24px_-16px_rgba(12,26,46,0.18)] transition duration-200 hover:shadow-[0_0_0_1px_var(--color-petroleo-300),0_14px_28px_-16px_rgba(12,26,46,0.3)] motion-safe:hover:-translate-y-0.5 sm:p-5">
      <span className="flex items-center gap-2 text-[13px] font-medium leading-snug text-noche-700">
        <Icono className={clsx("size-4 shrink-0", color)} />
        <span className="flex-1">{etiqueta}</span>
        <ChevronRight className="size-4 shrink-0 text-suave/50 transition-transform group-hover:translate-x-0.5 group-hover:text-petroleo-600" />
      </span>
      <span className="num mt-auto pt-3 font-display text-[30px] font-bold leading-none tracking-[-0.03em] text-noche-800"><NumeroAnimado valor={valor} formato={fmtN} /></span>
      <span className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-suave">
        <Variacion valor={variacion} buena="baja" />
        {detalle}
      </span>
    </Link>
  );
}
