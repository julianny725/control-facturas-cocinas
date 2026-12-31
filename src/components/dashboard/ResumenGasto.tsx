"use client";

import type { indicadores } from "@/lib/metricas";
import { fmtN, fmtRD } from "@/lib/formato";
import { NumeroAnimado } from "@/components/ui/NumeroAnimado";
import { Variacion } from "./KpiTarjeta";

/** Cifra principal del período y cómo se reparte entre aprobado, pendiente y observado. */
export function ResumenGasto({ k, titulo, variacion, variacionFacturas, semanal, datos }: {
  k: ReturnType<typeof indicadores>;
  titulo: string;
  variacion: number | null;
  variacionFacturas: number | null;
  semanal: { semana: string; Registrado: number }[];
  datos: { etiqueta: string; valor: string }[];
}) {
  const partes = [
    { nombre: "Aprobado", valor: k.aprobado, color: "#3fb981", nota: "decidido por administración" },
    { nombre: "Pendiente", valor: k.pendiente, color: "#e0a325", nota: "en revisión o incompleto" },
    { nombre: "Observado", valor: k.observado, color: "#ef7a5f", nota: "RNC o fuera del corte" },
  ];
  const suma = partes.reduce((s, p) => s + p.valor, 0);
  const mayor = Math.max(1, ...semanal.map((s) => s.Registrado));
  return (
    <section className="overflow-hidden rounded-3xl bg-petroleo-600 text-white">
      <div className="grid gap-6 p-5 sm:p-7 lg:grid-cols-[1fr_auto] lg:items-end">
        <div>
          <h2 className="text-sm text-white/80">{titulo}</h2>
          <p className="num mt-2 font-display text-[40px] font-bold leading-none tracking-[-0.04em] sm:text-[60px]"><NumeroAnimado valor={k.registrado} formato={fmtRD} /></p>
          <p className="mt-3 flex flex-wrap items-center gap-x-2 text-[13px] text-white/80"><Variacion valor={variacion} buena="baja" oscuro /> sin duplicados ni rechazadas</p>
        </div>
        <div className="hidden lg:block">
          <div className="flex h-20 items-end gap-1.5" role="img" aria-label="Gasto registrado en las últimas 12 semanas">
            {semanal.map((s, i) => (
              <span key={s.semana} title={`Semana del ${s.semana}: ${fmtRD(s.Registrado)}`}
                className={`w-4 rounded transition-[height] duration-500 ${i === semanal.length - 1 ? "bg-dorado-400" : "bg-petroleo-300 hover:bg-petroleo-200"}`}
                style={{ height: `${Math.max(4, (s.Registrado / mayor) * 100)}%` }} />
            ))}
          </div>
          <p className="mt-2 flex justify-between text-xs text-white/80"><span>12 semanas</span><span className="text-dorado-300">esta semana</span></p>
        </div>
      </div>

      <div className="px-5 pb-5 sm:px-7 sm:pb-6">
        <div className="crecer flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-petroleo-800" aria-hidden>
          {suma > 0 && partes.map((p) => <span key={p.nombre} className="transition-[width] duration-500" style={{ width: `${(p.valor / suma) * 100}%`, background: p.color }} />)}
        </div>
        <dl className="mt-4 grid gap-3 sm:grid-cols-3 sm:gap-6">
          {partes.map((p) => (
            <div key={p.nombre} className="grid grid-cols-[1fr_auto] items-baseline gap-x-3 sm:block">
              <dt className="flex items-center gap-2 text-[13px] text-white/80"><span className="size-2 rounded-full" style={{ background: p.color }} />{p.nombre}<span className="num text-white/80">{suma > 0 ? `${Math.round((p.valor / suma) * 100)} %` : ""}</span></dt>
              <dd className="num font-display text-lg font-bold tracking-[-0.02em] sm:mt-1 sm:text-2xl"><NumeroAnimado valor={p.valor} formato={fmtRD} /></dd>
              <dd className="hidden text-xs text-white/80 sm:block">{p.nota}</dd>
            </div>
          ))}
        </dl>
      </div>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 bg-petroleo-700 px-5 py-4 sm:px-7 lg:grid-cols-4">
        <Dato etiqueta="Facturas recibidas" valor={fmtN(k.facturas)}><Variacion valor={variacionFacturas} buena="sube" oscuro /></Dato>
        <Dato etiqueta="Fotografías y PDF" valor={fmtN(k.documentos)} />
        {datos.map((d) => <Dato key={d.etiqueta} {...d} />)}
      </dl>
    </section>
  );
}

function Dato({ etiqueta, valor, children }: { etiqueta: string; valor: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col-reverse justify-end">
      <dt className="text-xs text-white/80">{etiqueta}</dt>
      <dd className="num flex items-baseline gap-2 text-base font-semibold">{valor}<span className="text-xs">{children}</span></dd>
    </div>
  );
}
