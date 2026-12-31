import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, MapPin, Users, FileText, AlertTriangle } from "lucide-react";
import { Suspense } from "react";
import { DATOS_DEMO } from "@/lib/demo-data";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { cargarDatosDashboard } from "@/lib/datos";
import { Cargando } from "@/components/sistema/Cargando";
import { enRango, indicadores } from "@/lib/metricas";
import { rangoPeriodo } from "@/lib/periodos";
import { fmtN, fmtRD } from "@/lib/formato";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";

export const metadata: Metadata = { title: "Cocinas" };

type Datos = typeof DATOS_DEMO;

async function CocinasReales() {
  return <Rejilla datos={await cargarDatosDashboard()} />;
}

export default function Cocinas() {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Unidades independientes" titulo="Las seis cocinas" descripcion="Cada cocina tiene su expediente documental, encargados, suplidores y controles propios. Los encargados solo ven la suya." />
      {supabaseConfigurado ? <Suspense fallback={<Cargando />}><CocinasReales /></Suspense> : <Rejilla datos={DATOS_DEMO} />}
    </div>
  );
}

function Rejilla({ datos }: { datos: Datos }) {
  const { cocinas: COCINAS, facturas: FACTURAS, encargados: ENCARGADOS, alertas: ALERTAS } = datos;
  const rango = rangoPeriodo("mes", datos.ahora);
  const betaagro = COCINAS.find((c) => c.esEmpresa);
  const kb = betaagro && indicadores(enRango(FACTURAS.filter((f) => f.cocinaId === betaagro.id), rango));
  return (
    <>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {COCINAS.filter((c) => !c.esEmpresa).map((c) => {
          const k = indicadores(enRango(FACTURAS.filter((f) => f.cocinaId === c.id), rango));
          const encs = ENCARGADOS.filter((e) => e.cocinaId === c.id);
          const alertas = ALERTAS.filter((a) => a.cocinaId === c.id && a.estado === "Nueva").length;
          return (
            <article key={c.id} id={c.id} className="group scroll-mt-24 overflow-hidden rounded-2xl border border-linea bg-panel">
              <div className="relative bg-petroleo-700 px-5 pb-5 pt-4 text-white">
                <span className="absolute inset-x-0 top-0 h-1" style={{ background: c.color }} />
                <div className="flex items-center justify-between">
                  <span className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-semibold tracking-[0.18em] text-dorado-400">{c.codigo}</span>
                  {alertas > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-coral-500/20 px-2 py-0.5 text-[11px] font-medium text-coral-500">
                      <AlertTriangle className="size-3" /> {alertas} {alertas === 1 ? "alerta" : "alertas"}
                    </span>
                  )}
                </div>
                <h2 className="mt-3 font-display text-xl font-semibold leading-tight">{c.nombre}</h2>
                <p className="mt-1 flex items-center gap-1 text-xs text-white/60"><MapPin className="size-3.5" /> {c.provincia}</p>
              </div>
              <dl className="grid grid-cols-2 gap-px bg-linea">
                <div className="bg-panel p-4"><dt className="text-[11px] text-suave">Registrado este mes</dt><dd className="num mt-0.5 font-semibold text-noche-800">{fmtRD(k.registrado)}</dd></div>
                <div className="bg-panel p-4"><dt className="text-[11px] text-suave">Aprobado</dt><dd className="num mt-0.5 font-semibold text-verde-600">{fmtRD(k.aprobado)}</dd></div>
                <div className="bg-panel p-4"><dt className="flex items-center gap-1 text-[11px] text-suave"><FileText className="size-3" /> Facturas</dt><dd className="num mt-0.5 font-semibold text-noche-800">{fmtN(k.facturas)}</dd></div>
                <div className="bg-panel p-4"><dt className="flex items-center gap-1 text-[11px] text-suave"><Users className="size-3" /> Encargados</dt><dd className="mt-0.5 truncate text-sm font-medium text-noche-800">{encs.length ? encs.map((e) => e.nombre.split(" ")[0]).join(", ") : "Sin asignar"}</dd></div>
              </dl>
            </article>
          );
        })}
      </div>
      {betaagro && kb && (
        <section className="space-y-3">
          <h2 className="font-display text-xl font-semibold text-noche-800">Empresa de compras</h2>
          <Link href="/betaagro" className="flex flex-wrap items-center gap-x-8 gap-y-3 rounded-2xl border border-linea bg-panel p-5 hover:border-petroleo-200">
            <div className="min-w-0 flex-1 basis-60"><h3 className="font-display text-lg font-semibold text-noche-800">{betaagro.nombre}</h3><p className="text-sm text-suave">Carnes, pescados, vegetales, frutas y víveres para las cocinas.</p></div>
            <div><p className="text-xs text-suave">Registrado este mes</p><p className="num mt-0.5 font-semibold text-noche-800">{fmtRD(kb.registrado)}</p></div>
            <div><p className="text-xs text-suave">Facturas</p><p className="num mt-0.5 font-semibold text-noche-800">{fmtN(kb.facturas)}</p></div>
            <ChevronRight className="size-5 text-suave" />
          </Link>
        </section>
      )}
    </>
  );
}
