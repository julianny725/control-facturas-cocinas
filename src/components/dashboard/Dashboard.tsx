"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  FileText, Files, Wallet, CheckCircle2, Clock, Eye, Copy, CalendarX2, UserCheck, UserX, Building2,
  Printer, ArrowRight, Filter, RotateCcw, Send, ScanText, Sparkles, ShieldCheck, Inbox,
} from "lucide-react";
import type { Cocina } from "@/lib/cocinas";
import type { Actividad, Alerta, Encargado, Entrega, Factura } from "@/lib/demo-data";
import { PERIODOS, rangoAnterior, rangoPeriodo, type ClavePeriodo } from "@/lib/periodos";
import {
  cumplimientoPorCocina, encargadosPendientes, enRango, gastosPorCategoria, gastosPorCocina, indicadores, serieMensual, serieSemanal,
} from "@/lib/metricas";
import { fmtFecha, fmtHora, fmtN, fmtRD, fmtRDc } from "@/lib/formato";
import { Boton, EncabezadoPagina, Tarjeta } from "@/components/ui/Tarjeta";
import { InsigniaPrioridad } from "@/components/ui/Insignias";
import { KpiTarjeta } from "./KpiTarjeta";
import { GraficoCategorias, GraficoCocinas, GraficoMensual, GraficoPrecios, GraficoSemanal } from "./Graficos";

export type DatosDashboard = {
  ahora: number;
  cocinas: Cocina[];
  facturas: Factura[];
  encargados: Encargado[];
  alertas: Alerta[];
  actividad: Actividad[];
  entregas: Entrega[];
  historialPrecios: Record<string, number | string>[];
  productosPrecio: { id: string; nombre: string }[];
};
const var_ = (a: number, b: number) => (b > 0 ? ((a - b) / b) * 100 : null);

const ICONO_ACT: Record<Actividad["tipo"], { i: React.ElementType; c: string }> = {
  envio: { i: Send, c: "bg-petroleo-50 text-petroleo-600" },
  sistema: { i: Inbox, c: "bg-noche-800 text-dorado-400" },
  ocr: { i: ScanText, c: "bg-dorado-100 text-dorado-600" },
  ia: { i: Sparkles, c: "bg-coral-50 text-coral-600" },
  admin: { i: ShieldCheck, c: "bg-verde-50 text-verde-600" },
};

const COLOR_PRECIO = ["#00849c", "#d08c1a", "#4c5fd0", "#c0508f"];

function Selector({ etiqueta, valor, onCambio, opciones }: { etiqueta: string; valor: string; onCambio: (v: string) => void; opciones: { v: string; t: string }[] }) {
  return (
    <label className="flex w-full flex-col gap-1 sm:w-auto">
      <span className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-suave">{etiqueta}</span>
      <select
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
        className="h-10 rounded-xl border border-linea bg-white px-3 pr-8 text-sm text-tinta outline-none focus:border-petroleo-400 focus:ring-2 focus:ring-petroleo-100 sm:min-w-44"
      >
        {opciones.map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}
      </select>
    </label>
  );
}

export function Dashboard({ datos }: { datos: DatosDashboard }) {
  const { ahora: AHORA, cocinas: COCINAS, facturas: FACTURAS, encargados: ENCARGADOS, alertas: ALERTAS, actividad: ACTIVIDAD, entregas: ENTREGAS, historialPrecios: HISTORIAL_PRECIOS, productosPrecio } = datos;
  const SERIES_PRECIO = productosPrecio.map((p, i) => ({ ...p, color: COLOR_PRECIO[i] }));
  const cocinaPorId = (id: string) => COCINAS.find((c) => c.id === id);
  const [periodo, setPeriodo] = useState<ClavePeriodo>("mes");
  const [cocina, setCocina] = useState("todas");
  const [encargado, setEncargado] = useState("todos");

  const encsVisibles = ENCARGADOS.filter((e) => cocina === "todas" || e.cocinaId === cocina);
  const cocinaIds = cocina === "todas" ? COCINAS.map((c) => c.id) : [cocina];

  const d = useMemo(() => {
    const base = FACTURAS.filter((f) => cocinaIds.includes(f.cocinaId) && (encargado === "todos" || f.encargadoId === encargado));
    const rango = rangoPeriodo(periodo, AHORA);
    const actual = enRango(base, rango);
    const previo = enRango(base, rangoAnterior(rango));
    const k = indicadores(actual);
    const kp = indicadores(previo);
    const encs = encargado === "todos" ? encsVisibles : encsVisibles.filter((e) => e.id === encargado);
    const pendientes = encargadosPendientes(ENTREGAS, encs, AHORA);
    // Una cocina sin encargados activos no cuenta como "completa": no tiene quién entregue.
    const cocinasCompletas = COCINAS.filter((c) => cocinaIds.includes(c.id)).filter((c) => {
      const propios = ENCARGADOS.filter((e) => e.cocinaId === c.id && e.activo);
      return propios.length > 0 && encargadosPendientes(ENTREGAS, propios, AHORA).length === 0;
    }).length;

    const precios = HISTORIAL_PRECIOS.map((fila) => {
      const out: Record<string, number | string> = { semana: fila.semana };
      for (const p of productosPrecio) {
        const base = HISTORIAL_PRECIOS.find((x) => x[p.id] !== undefined)?.[p.id] as number | undefined;
        if (base && fila[p.id] !== undefined) out[p.id] = ((fila[p.id] as number) / base) * 100;
      }
      return out;
    });

    return {
      k, kp, pendientes, cocinasCompletas, precios,
      activos: encs.filter((e) => e.activo).length,
      porCocina: gastosPorCocina(actual, COCINAS.filter((c) => cocinaIds.includes(c.id))),
      porCategoria: gastosPorCategoria(actual),
      semanal: serieSemanal(base, AHORA),
      mensual: serieMensual(base, AHORA),
      cumplimiento: cumplimientoPorCocina(ENTREGAS, ENCARGADOS, COCINAS, AHORA).filter((c) => cocinaIds.includes(c.id)),
      alertas: ALERTAS.filter((a) => a.estado === "Nueva" && cocinaIds.includes(a.cocinaId) && a.prioridad !== "Baja").slice(0, 5),
      actividad: ACTIVIDAD.filter((a) => (cocina === "todas" && !a.cocinaId) || cocinaIds.includes(a.cocinaId)).slice(0, 7),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodo, cocina, encargado, datos]);

  const etiquetaPeriodo = PERIODOS.find((p) => p.clave === periodo)!.etiqueta.toLowerCase();
  const hayFiltros = periodo !== "mes" || cocina !== "todas" || encargado !== "todos";

  return (
    <div className="space-y-6">
      <EncabezadoPagina
        antetitulo="Administración central"
        titulo="Tablero general"
        descripcion="Recepción, auditoría y gastos de las seis cocinas en una sola vista. Los importes aprobados se separan siempre de los leídos automáticamente."
        acciones={
          <>
            <Boton variante="secundario" onClick={() => window.print()}><Printer className="size-4" /> Imprimir</Boton>
            <Link href="/alertas" className="inline-flex items-center gap-2 rounded-xl bg-petroleo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-petroleo-700">
              Revisar alertas <ArrowRight className="size-4" />
            </Link>
          </>
        }
      />

      {/* Filtros */}
      <div className="no-print flex flex-wrap items-end gap-3 rounded-2xl border border-linea bg-white p-4">
        <Filter className="mb-2.5 hidden size-4 text-petroleo-600 sm:block" />
        <Selector etiqueta="Período" valor={periodo} onCambio={(v) => setPeriodo(v as ClavePeriodo)} opciones={PERIODOS.map((p) => ({ v: p.clave, t: p.etiqueta }))} />
        <Selector etiqueta="Cocina" valor={cocina} onCambio={(v) => { setCocina(v); setEncargado("todos"); }} opciones={[{ v: "todas", t: "Las seis cocinas" }, ...COCINAS.map((c) => ({ v: c.id, t: c.nombreCorto }))]} />
        <Selector etiqueta="Encargado" valor={encargado} onCambio={setEncargado} opciones={[{ v: "todos", t: "Todos los encargados" }, ...encsVisibles.map((e) => ({ v: e.id, t: e.nombre }))]} />
        {hayFiltros && (
          <Boton variante="fantasma" onClick={() => { setPeriodo("mes"); setCocina("todas"); setEncargado("todos"); }}>
            <RotateCcw className="size-4" /> Restablecer
          </Boton>
        )}
        <p className="hidden text-xs text-suave lg:ml-auto lg:block lg:self-center">Variaciones frente al período anterior equivalente</p>
      </div>

      {/* Indicadores */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
        <KpiTarjeta destacado etiqueta="Total de gastos registrados" valor={fmtRD(d.k.registrado)} icono={Wallet} variacion={var_(d.k.registrado, d.kp.registrado)} variacionBuena="baja" detalle="sin duplicados ni rechazadas" />
        <KpiTarjeta etiqueta="Total aprobado" valor={fmtRD(d.k.aprobado)} icono={CheckCircle2} tono="verde" detalle={d.k.registrado ? `${Math.round((d.k.aprobado / d.k.registrado) * 100)} % de lo registrado` : undefined} />
        <KpiTarjeta etiqueta="Total pendiente" valor={fmtRD(d.k.pendiente)} icono={Clock} tono="ambar" detalle="en revisión o incompleto" />
        <KpiTarjeta etiqueta="Total observado" valor={fmtRD(d.k.observado)} icono={Eye} tono="coral" detalle="RNC o fuera del corte" />
        <KpiTarjeta etiqueta="Facturas recibidas" valor={fmtN(d.k.facturas)} icono={FileText} variacion={var_(d.k.facturas, d.kp.facturas)} detalle={etiquetaPeriodo} />
        <KpiTarjeta etiqueta="Total de documentos" valor={fmtN(d.k.documentos)} icono={Files} detalle="fotografías y PDF" />
        <KpiTarjeta etiqueta="Posibles duplicados" valor={fmtN(d.k.duplicados)} icono={Copy} tono="rojo" variacion={var_(d.k.duplicados, d.kp.duplicados)} variacionBuena="baja" />
        <KpiTarjeta etiqueta="Facturas fuera del corte" valor={fmtN(d.k.fueraCorte)} icono={CalendarX2} tono="coral" variacion={var_(d.k.fueraCorte, d.kp.fueraCorte)} variacionBuena="baja" />
        <KpiTarjeta etiqueta="Encargados activos" valor={fmtN(d.activos)} icono={UserCheck} tono="petroleo" detalle={`de ${encsVisibles.length} registrados`} />
        <KpiTarjeta etiqueta="Encargados pendientes" valor={fmtN(d.pendientes.length)} icono={UserX} tono="coral" detalle="sin envío esta semana" />
        <KpiTarjeta etiqueta="Cocinas con entregas completas" valor={`${d.cocinasCompletas} / ${cocinaIds.length}`} icono={Building2} tono="verde" detalle="semana vigente" />
        <KpiTarjeta etiqueta="Alertas prioritarias" valor={fmtN(ALERTAS.filter((a) => a.estado === "Nueva" && cocinaIds.includes(a.cocinaId)).length)} icono={ShieldCheck} tono="rojo" detalle="nuevas, sin revisar" />
      </div>

      {/* Gastos por cocina + alertas */}
      <div className="grid gap-4 xl:grid-cols-5">
        <Tarjeta className="xl:col-span-3" titulo="Gastos por cocina" subtitulo={`Importe por estado administrativo · ${etiquetaPeriodo}`}>
          <GraficoCocinas datos={d.porCocina} />
        </Tarjeta>
        <Tarjeta
          className="xl:col-span-2"
          titulo="Alertas prioritarias"
          subtitulo="Requieren decisión de administración"
          accion={<Link href="/alertas" className="text-xs font-semibold text-petroleo-600 hover:underline">Ver todas</Link>}
          cuerpoClassName="p-0"
        >
          <ul className="divide-y divide-linea">
            {d.alertas.length === 0 && <li className="px-5 py-10 text-center text-sm text-suave">No hay alertas prioritarias.</li>}
            {d.alertas.map((a) => (
              <li key={a.id} className="flex gap-3 px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <InsigniaPrioridad prioridad={a.prioridad} />
                    <p className="text-[13.5px] font-semibold text-tinta">{a.tipo}</p>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-suave">{a.motivo}</p>
                  <p className="mt-1 text-[11px] text-suave">
                    <span className="font-medium text-noche-700">{cocinaPorId(a.cocinaId)?.nombreCorto}</span> · {a.facturaId ? <Link href={`/facturas/${a.facturaId}`} className="font-semibold text-petroleo-700 underline">{a.documento}</Link> : a.documento} · {fmtFecha(a.fecha)} {fmtHora(a.fecha)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </Tarjeta>
      </div>

      {/* Comparaciones */}
      <div className="grid gap-4 xl:grid-cols-2">
        <Tarjeta titulo="Comparación semanal" subtitulo="Registrado frente a aprobado · últimas 12 semanas">
          <GraficoSemanal datos={d.semanal} />
        </Tarjeta>
        <Tarjeta titulo="Comparación mensual" subtitulo="Registrado frente a aprobado · últimos 12 meses">
          <GraficoMensual datos={d.mensual} />
        </Tarjeta>
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <Tarjeta className="xl:col-span-2" titulo="Gastos por categoría" subtitulo={`Gasto registrado · ${etiquetaPeriodo}`}>
          {d.porCategoria.length ? <GraficoCategorias datos={d.porCategoria} /> : <p className="py-10 text-center text-sm text-suave">Sin facturas en el período.</p>}
        </Tarjeta>
        <Tarjeta className="xl:col-span-3" titulo="Evolución de precios" subtitulo="100 = primer precio de cada producto en las últimas 15 semanas">
          {d.precios.length < 2 ? <p className="mx-auto max-w-md py-16 text-center text-sm text-suave">{d.precios.length === 0 ? <>Aún no hay precios para comparar. Se llenan al aprobar facturas que tengan los productos que usted agregó en <Link href="/precios" className="font-semibold text-petroleo-700 underline">Precios</Link>.</> : "Ya hay precios de esta semana. La gráfica aparece cuando haya al menos dos semanas."}</p> : <>
          <GraficoPrecios datos={d.precios} series={SERIES_PRECIO} />
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {SERIES_PRECIO.map((s) => {
              const v = d.precios[d.precios.length - 1][s.id] as number;
              return (
                <div key={s.id} className="rounded-xl bg-fondo px-3 py-2">
                  <p className="flex items-center gap-1.5 text-[11px] text-suave"><span className="h-0.5 w-3 rounded" style={{ background: s.color }} />{s.nombre}</p>
                  <p className={`num text-sm font-semibold ${v - 100 > 5 ? "text-coral-600" : "text-tinta"}`}>{v >= 100 ? "+" : ""}{(v - 100).toFixed(1)} %</p>
                </div>
              );
            })}
          </div></>}
        </Tarjeta>
      </div>

      {/* Cumplimiento + actividad */}
      <div className="grid gap-4 xl:grid-cols-5">
        <Tarjeta className="xl:col-span-3" titulo="Indicadores de cumplimiento" subtitulo="Envíos recibidos antes del cierre · últimas 8 semanas cerradas">
          <ul className="space-y-4">
            {d.cumplimiento.map((c) => {
              const tono = (c.pct ?? 0) >= 85 ? "bg-verde-500" : (c.pct ?? 0) >= 65 ? "bg-ambar-500" : "bg-coral-500";
              const pend = d.pendientes.filter((e) => e.cocinaId === c.id);
              return (
                <li key={c.id}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-medium text-tinta">{c.cocina}</span>
                    <span className="flex items-baseline gap-3">
                      {pend.length > 0 && <span className="text-[11px] text-coral-600">{pend.length} sin enviar esta semana</span>}
                      <span className="num font-semibold text-noche-800">{c.pct === null ? "Sin semanas cerradas" : `${c.pct} %`}</span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-fondo">
                    <div className={`h-full rounded-full ${tono}`} style={{ width: `${c.pct ?? 0}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </Tarjeta>
        <Tarjeta className="xl:col-span-2" titulo="Actividad reciente" subtitulo="Línea de actividad automática">
          <ol className="relative space-y-4 before:absolute before:inset-y-2 before:left-[15px] before:w-px before:bg-linea">
            {d.actividad.map((a) => {
              const { i: I, c } = ICONO_ACT[a.tipo];
              return (
                <li key={a.id} className="relative flex gap-3">
                  <span className={`relative z-10 grid size-8 shrink-0 place-items-center rounded-full ring-4 ring-white ${c}`}><I className="size-3.5" /></span>
                  <div className="min-w-0 pt-1">
                    <p className="text-[13px] leading-snug text-tinta">{a.texto}</p>
                    <p className="num text-[11px] text-suave">{fmtHora(a.fecha)}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </Tarjeta>
      </div>

      <p className="text-center text-[11px] text-suave">
        Montos en pesos dominicanos (RD$). Totales del período: registrado {fmtRDc(d.k.registrado)} · aprobado {fmtRDc(d.k.aprobado)}.
      </p>
    </div>
  );
}
