"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Bell, Copy, CalendarX2, UserX,
  Printer, ArrowRight, RotateCcw, Send, ScanText, Sparkles, ShieldCheck, Inbox,
} from "lucide-react";
import clsx from "clsx";
import type { Cocina } from "@/lib/cocinas";
import type { Actividad, Alerta, Encargado, Entrega, Factura } from "@/lib/demo-data";
import { PERIODOS, rangoAnterior, rangoPeriodo, type ClavePeriodo } from "@/lib/periodos";
import {
  cumplimientoPorCocina, encargadosPendientes, enRango, gastosPorCategoria, gastosPorCocina, indicadores, serieMensual, serieSemanal,
} from "@/lib/metricas";
import { fmtFecha, fmtHora, fmtRDc } from "@/lib/formato";
import { Boton, EncabezadoPagina, Tarjeta } from "@/components/ui/Tarjeta";
import { InsigniaPrioridad } from "@/components/ui/Insignias";
import { KpiTarjeta } from "./KpiTarjeta";
import { ResumenGasto } from "./ResumenGasto";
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
  sistema: { i: Inbox, c: "bg-petroleo-700 text-dorado-400" },
  ocr: { i: ScanText, c: "bg-dorado-100 text-dorado-600" },
  ia: { i: Sparkles, c: "bg-coral-50 text-coral-600" },
  admin: { i: ShieldCheck, c: "bg-verde-50 text-verde-600" },
};

const COLOR_PRECIO = ["#0095af", "#c98616", "#6f80ea", "#d0609f"];

const PERIODO_CORTO: Record<ClavePeriodo, string> = {
  semana: "Semana", "semana-anterior": "Sem. anterior", mes: "Mes", trimestre: "3 meses", anio: "Año", "12m": "12 meses",
};

/** Grupo de opciones en una sola línea; en el teléfono se desliza. */
function Opciones<T extends string>({ etiqueta, valor, onCambio, opciones }: { etiqueta: string; valor: T; onCambio: (v: T) => void; opciones: { v: T; t: string; titulo?: string }[] }) {
  return (
    <div role="group" aria-label={etiqueta} className="sin-barra flex max-w-full gap-0.5 overflow-x-auto rounded-xl bg-linea/60 p-1">
      {opciones.map((o) => (
        <button key={o.v} onClick={() => onCambio(o.v)} aria-pressed={valor === o.v} title={o.titulo}
          className={clsx("h-8 shrink-0 whitespace-nowrap rounded-lg px-3 text-[13px] font-medium transition-colors", valor === o.v ? "bg-petroleo-600 text-white shadow-sm" : "text-suave hover:text-noche-800")}>
          {o.t}
        </button>
      ))}
    </div>
  );
}

export function Dashboard({ datos }: { datos: DatosDashboard }) {
  const { ahora: AHORA, cocinas: COCINAS, facturas: FACTURAS, encargados: ENCARGADOS, alertas: ALERTAS, actividad: ACTIVIDAD, entregas: ENTREGAS, historialPrecios: HISTORIAL_PRECIOS, productosPrecio } = datos;
  const SERIES_PRECIO = productosPrecio.map((p, i) => ({ ...p, color: COLOR_PRECIO[i] }));
  const cocinaPorId = (id: string) => COCINAS.find((c) => c.id === id);
  const [periodo, setPeriodo] = useState<ClavePeriodo>("mes");
  const [cocina, setCocina] = useState("todas");
  const [encargado, setEncargado] = useState("todos");
  const [comparar, setComparar] = useState<"semanas" | "meses">("semanas");
  const elegirCocina = (id: string) => { setCocina(id === cocina ? "todas" : id); setEncargado("todos"); };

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
      cumplimiento: cumplimientoPorCocina(ENTREGAS, ENCARGADOS, COCINAS.filter((c) => !c.esEmpresa), AHORA).filter((c) => cocinaIds.includes(c.id)),
      alertasNuevas: ALERTAS.filter((a) => a.estado === "Nueva" && cocinaIds.includes(a.cocinaId)).length,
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
        titulo="Tablero general"
        acciones={
          <>
            <Boton variante="secundario" onClick={() => window.print()}><Printer className="size-4" /> Imprimir</Boton>
            <Link href="/alertas" className="inline-flex items-center gap-2 rounded-xl bg-petroleo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-petroleo-700 active:scale-[0.98]">
              Revisar alertas <ArrowRight className="size-4" />
            </Link>
          </>
        }
      />

      {/* Filtros: un toque cambia todo el tablero */}
      <div className="no-print space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <Opciones etiqueta="Período" valor={periodo} onCambio={setPeriodo} opciones={PERIODOS.map((p) => ({ v: p.clave, t: PERIODO_CORTO[p.clave], titulo: p.etiqueta }))} />
          <select value={encargado} onChange={(e) => setEncargado(e.target.value)} aria-label="Encargado"
            className="h-10 min-w-0 flex-1 rounded-xl border border-linea bg-panel px-3 text-[13px] font-medium text-noche-700 outline-none focus:border-petroleo-400 focus:ring-2 focus:ring-petroleo-100 sm:max-w-60">
            <option value="todos">Todos los encargados</option>
            {encsVisibles.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
          </select>
          {hayFiltros && (
            <Boton variante="fantasma" onClick={() => { setPeriodo("mes"); setCocina("todas"); setEncargado("todos"); }}>
              <RotateCcw className="size-4" /> Restablecer
            </Boton>
          )}
        </div>
        <div role="group" aria-label="Cocina" className="sin-barra -mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 sm:mx-0 sm:flex-wrap sm:px-0.5">
          {[{ id: "todas", nombreCorto: "Todas las cocinas", color: "" }, ...COCINAS].map((c) => (
            <button key={c.id} onClick={() => elegirCocina(c.id)} aria-pressed={cocina === c.id}
              className={clsx("flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium ring-1 transition active:scale-[0.97]",
                cocina === c.id ? "bg-dorado-400 text-noche-900 ring-dorado-400" : "bg-panel text-noche-700 ring-linea hover:ring-petroleo-300")}>
              {c.color && <span className="size-2 rounded-full" style={{ background: c.color }} />}
              {c.nombreCorto}
            </button>
          ))}
        </div>
      </div>

      <ResumenGasto k={d.k} variacion={var_(d.k.registrado, d.kp.registrado)} variacionFacturas={var_(d.k.facturas, d.kp.facturas)}
        titulo={`Gasto registrado · ${cocina === "todas" ? "todas las cocinas" : cocinaPorId(cocina)?.nombreCorto} · ${etiquetaPeriodo}`} semanal={d.semanal}
        datos={[
          { etiqueta: "Encargados activos", valor: `${d.activos} de ${encsVisibles.length}` },
          { etiqueta: "Cocinas con entregas completas", valor: `${d.cocinasCompletas} de ${cocinaIds.length}` },
        ]} />

      {/* Lo que requiere atención: cada tarjeta abre su pantalla */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <KpiTarjeta href="/alertas" etiqueta="Alertas nuevas" valor={d.alertasNuevas} icono={Bell} tono="rojo" detalle="sin revisar" />
        <KpiTarjeta href="/auditoria" etiqueta="Posibles duplicados" valor={d.k.duplicados} icono={Copy} tono="rojo" variacion={var_(d.k.duplicados, d.kp.duplicados)} detalle={etiquetaPeriodo} />
        <KpiTarjeta href="/facturas" etiqueta="Facturas fuera del corte" valor={d.k.fueraCorte} icono={CalendarX2} tono="coral" variacion={var_(d.k.fueraCorte, d.kp.fueraCorte)} detalle={etiquetaPeriodo} />
        <KpiTarjeta href="/cumplimiento" etiqueta="Encargados pendientes" valor={d.pendientes.length} icono={UserX} tono="coral" detalle="sin envío esta semana" />
      </div>

      {/* Gastos por cocina + alertas */}
      <div className="grid gap-4 xl:grid-cols-5">
        <Tarjeta className="xl:col-span-3" titulo="Gastos por cocina" subtitulo="Toque una cocina para ver solo sus datos">
          <GraficoCocinas datos={d.porCocina} onElegir={(n) => { const c = COCINAS.find((x) => x.nombreCorto === n); if (c) elegirCocina(c.id); }} />
        </Tarjeta>
        <Tarjeta
          className="xl:col-span-2"
          titulo="Alertas prioritarias"
          subtitulo="Requieren decisión de administración"
          accion={<Link href="/alertas" className="toque text-xs font-semibold text-petroleo-600 hover:underline">Ver todas</Link>}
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
      <Tarjeta titulo="Registrado frente a aprobado" subtitulo={comparar === "semanas" ? "Últimas 12 semanas" : "Últimos 12 meses"}
        accion={<Opciones etiqueta="Comparar por" valor={comparar} onCambio={setComparar} opciones={[{ v: "semanas", t: "Por semana" }, { v: "meses", t: "Por mes" }]} />}>
        {comparar === "semanas" ? <GraficoSemanal datos={d.semanal} /> : <GraficoMensual datos={d.mensual} />}
      </Tarjeta>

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
                    <div className={`crecer h-full rounded-full ${tono}`} style={{ width: `${c.pct ?? 0}%` }} />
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
                  <span className={`relative z-10 grid size-8 shrink-0 place-items-center rounded-full ring-4 ring-panel ${c}`}><I className="size-3.5" /></span>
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
