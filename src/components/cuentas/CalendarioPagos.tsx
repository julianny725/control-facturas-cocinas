"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { CalendarCheck, ChevronLeft, ChevronRight } from "lucide-react";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import type { Cocina } from "@/lib/cocinas";
import type { Cuenta } from "@/lib/cuentas-calculo";
import { moverMes, resumenCalendario, semanasDelMes, venceEntre, type Grupo } from "@/lib/calendario-calculo";
import { fmtN, fmtRD, fmtRD2, fmtRDc } from "@/lib/formato";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const nombreMes = (d: string) => MESES[Number(d.slice(5, 7)) - 1];
const diaMes = (d: string) => `${Number(d.slice(8, 10))} de ${nombreMes(d)}`;
const corta = (d: string) => `${Number(d.slice(8, 10))} ${nombreMes(d).slice(0, 3)}`;
const conSemana = (d: string) => `${DIAS[(new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7]} ${diaMes(d)}`;
const mayuscula = (t: string) => t[0].toUpperCase() + t.slice(1);
const facturas = (n: number) => `${fmtN(n)} ${n === 1 ? "factura" : "facturas"}`;

type Seleccion = { tipo: "actual" } | { tipo: "vencido" } | { tipo: "mes" } | { tipo: "sin_fecha" } | { tipo: "dia"; fecha: string } | { tipo: "semana"; desde: string; hasta: string };

export function CalendarioPagos({ cocinas, cuentas, hoy }: { cocinas: Cocina[]; cuentas: Cuenta[]; hoy: string }) {
  const [cocina, setCocina] = useState("");
  const [mes, setMes] = useState(hoy.slice(0, 7));
  const [sel, setSel] = useState<Seleccion>({ tipo: "actual" });

  const lista = useMemo(() => cuentas.filter((c) => !cocina || c.cocinaId === cocina), [cuentas, cocina]);
  const semanas = useMemo(() => semanasDelMes(lista, mes, hoy), [lista, mes, hoy]);
  const r = useMemo(() => resumenCalendario(lista, mes, hoy), [lista, mes, hoy]);
  const nombreCocina = (id: string) => cocinas.find((c) => c.id === id)?.nombreCorto ?? "";
  const tituloMes = `${nombreMes(mes)} ${mes.slice(0, 4)}`;

  // El detalle queda debajo del calendario en casi todas las pantallas: al tocar algo se lleva a la vista.
  const detalle = useRef<HTMLDivElement>(null);
  const elegir = (s: Seleccion) => {
    setSel(s);
    const suave = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() => detalle.current?.scrollIntoView({ block: "nearest", behavior: suave ? "smooth" : "auto" }));
  };
  const irA = (m: string) => {
    setMes(m);
    // El detalle no debe quedarse mostrando un día o un mes que ya no se ve.
    if (sel.tipo !== "vencido" && sel.tipo !== "sin_fecha") setSel(m === hoy.slice(0, 7) ? { tipo: "actual" } : { tipo: "mes" });
  };

  const [titulo, grupo]: [string, Grupo] =
    sel.tipo === "actual" ? ["Lo que hay que pagar esta semana", r.semana]
    : sel.tipo === "vencido" ? ["Vencido y sin pagar", r.vencido]
    : sel.tipo === "mes" ? [`Vence en ${tituloMes}`, r.mes]
    : sel.tipo === "sin_fecha" ? ["Sin fecha límite", r.sinFecha]
    : sel.tipo === "dia" ? [mayuscula(conSemana(sel.fecha)), venceEntre(lista, sel.fecha, sel.fecha)]
    : [`Semana del ${diaMes(sel.desde)} al ${diaMes(sel.hasta)}`, venceEntre(lista, sel.desde, sel.hasta)];
  const fechas = [...new Set(grupo.cuentas.map((c) => c.vence))];

  const kpis: ["actual" | "mes" | "vencido" | "sin_fecha", string, Grupo, string, string][] = [
    ["actual", "Necesita esta semana", r.semana, r.atrasado.monto ? `incluye ${fmtRD2(r.atrasado.monto)} atrasado` : facturas(r.semana.cuentas.length), "text-noche-800"],
    ["mes", `Vence en ${nombreMes(mes)}`, r.mes, facturas(r.mes.cuentas.length), "text-noche-800"],
    ["vencido", "Vencido", r.vencido, facturas(r.vencido.cuentas.length), r.vencido.monto ? "text-rojo-600" : "text-noche-800"],
    ["sin_fecha", "Sin fecha límite", r.sinFecha, facturas(r.sinFecha.cuentas.length), "text-noche-800"],
  ];
  const foco = "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-petroleo-300";

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map(([tipo, texto, g, nota, color]) => (
          <button key={tipo} type="button" aria-pressed={sel.tipo === tipo} onClick={() => elegir({ tipo })}
            className={clsx("flex flex-col items-start rounded-2xl border bg-panel p-4 text-left transition hover:border-petroleo-300", foco, sel.tipo === tipo ? "border-petroleo-400" : "border-linea")}>
            <p className="text-xs font-medium text-suave">{texto}</p>
            <p className={clsx("num mt-1 text-lg font-semibold sm:text-xl", color)}>{fmtRD2(g.monto)}</p>
            <p className="text-xs text-suave">{nota}</p>
          </button>
        ))}
      </div>

      <div className="grid items-start gap-6 2xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className="overflow-hidden rounded-2xl bg-panel" aria-label={`Calendario de ${tituloMes}`}>
          <header className="flex flex-wrap items-center gap-2 p-3 sm:p-5">
            <Boton variante="secundario" className="size-11 px-0" aria-label="Mes anterior" onClick={() => irA(moverMes(mes, -1))}><ChevronLeft className="size-5 shrink-0" /></Boton>
            <h2 aria-live="polite" className="min-w-[9.5rem] flex-1 text-center font-display text-lg font-semibold text-noche-800 sm:flex-none">{mayuscula(tituloMes)}</h2>
            <Boton variante="secundario" className="size-11 px-0" aria-label="Mes siguiente" onClick={() => irA(moverMes(mes, 1))}><ChevronRight className="size-5 shrink-0" /></Boton>
            <div className="flex w-full gap-2 sm:ml-auto sm:w-auto">
              <Boton variante="secundario" className="h-11" onClick={() => { setMes(hoy.slice(0, 7)); setSel({ tipo: "dia", fecha: hoy }); }}>Hoy</Boton>
              <select aria-label="Cocina" value={cocina} onChange={(e) => setCocina(e.target.value)} className="h-11 min-w-0 flex-1 rounded-xl border border-linea bg-panel px-3 text-sm outline-none focus:border-petroleo-400">
                <option value="">Todas las cocinas</option>
                {cocinas.map((c) => <option key={c.id} value={c.id}>{c.nombreCorto}</option>)}
              </select>
            </div>
          </header>

          <div className="grid grid-cols-7 border-y border-linea text-center text-xs text-suave lg:grid-cols-[repeat(7,minmax(0,1fr))_9.5rem]" aria-hidden>
            {DIAS.map((d) => <span key={d} className="py-2"><span className="sm:hidden">{d.slice(0, 2)}</span><span className="hidden sm:inline">{mayuscula(d.slice(0, 3))}</span></span>)}
            <span className="hidden py-2 lg:block">Total semana</span>
          </div>

          {semanas.map((s) => (
            <div key={s.desde} className="grid grid-cols-7 border-b border-linea last:border-0 lg:grid-cols-[repeat(7,minmax(0,1fr))_9.5rem]">
              {s.dias.map((d) => {
                const n = d.cuentas.length;
                const vencido = n > 0 && d.fecha < hoy;
                const nombres = [...new Set(d.cuentas.map((c) => c.proveedor))];
                return (
                  <button key={d.fecha} type="button" onClick={() => elegir({ tipo: "dia", fecha: d.fecha })}
                    aria-pressed={sel.tipo === "dia" && sel.fecha === d.fecha} aria-current={d.fecha === hoy ? "date" : undefined}
                    aria-label={`${mayuscula(conSemana(d.fecha))}: ${n ? `${fmtRD2(d.monto)} en ${facturas(n)}${vencido ? ", vencido" : ""}` : "no vence nada"}`}
                    className={clsx("flex min-h-[64px] min-w-0 flex-col items-start gap-1 border-r border-linea/70 p-1 text-left transition hover:bg-petroleo-50 sm:min-h-[104px] sm:p-2", foco,
                      vencido ? "bg-rojo-50" : n > 0 && "bg-petroleo-50",
                      sel.tipo === "dia" && sel.fecha === d.fecha && "shadow-[inset_0_0_0_2px_var(--color-petroleo-300)]")}>
                    <span className={clsx("num grid h-6 min-w-6 place-items-center rounded-full px-1 text-xs", d.fecha === hoy ? "bg-dorado-400 font-bold text-[#0c1a2e]" : d.delMes ? "text-noche-700" : "text-suave/70")}>{Number(d.fecha.slice(8))}</span>
                    {n > 0 && <>
                      <span className={clsx("num w-full truncate text-[11px] font-semibold sm:hidden", vencido ? "text-rojo-600" : "text-noche-800")}>{fmtRDc(d.monto).slice(3)}</span>
                      <span className={clsx("num hidden w-full truncate text-sm font-semibold sm:block", vencido ? "text-rojo-600" : "text-noche-800")}>{fmtRD(d.monto)}</span>
                      <span className="hidden w-full truncate text-xs text-suave sm:block">{nombres[0]}</span>
                      {nombres.length > 1 && <span className="hidden w-full truncate text-xs text-suave sm:block">y {nombres.length - 1} más</span>}
                    </>}
                  </button>
                );
              })}
              <button type="button" onClick={() => elegir({ tipo: "semana", desde: s.desde, hasta: s.hasta })} aria-pressed={sel.tipo === "semana" && sel.desde === s.desde}
                className={clsx("col-span-7 flex min-h-11 items-center justify-between gap-2 border-t border-linea/70 bg-fondo/50 px-3 py-2 text-left transition hover:bg-petroleo-50 lg:col-span-1 lg:flex-col lg:items-start lg:justify-center lg:border-t-0", foco,
                  sel.tipo === "semana" && sel.desde === s.desde && "shadow-[inset_0_0_0_2px_var(--color-petroleo-300)]")}>
                <span className="text-xs text-suave">{s.actual ? "Esta semana" : `${corta(s.desde)} al ${corta(s.hasta)}`}</span>
                <span className="text-right lg:text-left">
                  <span className={clsx("num block text-sm font-semibold", s.monto ? "text-noche-800" : "text-suave")}>{s.monto ? fmtRD(s.monto) : "Nada"}</span>
                  {s.actual && r.atrasado.monto > 0 && <span className="num block text-xs text-rojo-600">+ {fmtRD(r.atrasado.monto)} atrasado</span>}
                </span>
              </button>
            </div>
          ))}
        </section>

        <div ref={detalle} className="min-w-0 scroll-mb-24 scroll-mt-24 lg:scroll-mb-6">
        <Tarjeta titulo={titulo} subtitulo={grupo.cuentas.length ? `${fmtRD2(grupo.monto)} en ${facturas(grupo.cuentas.length)}` : undefined} cuerpoClassName="pt-3">
          {grupo.cuentas.length === 0 ? (
            <p className="flex flex-col items-center gap-2 px-5 pb-10 pt-6 text-center text-sm text-suave"><CalendarCheck className="size-6 text-verde-600" />
              {cuentas.length === 0 ? "Todavía no hay facturas aprobadas. Cuando apruebe una, aparecerá aquí." : "No hay nada por pagar en estas fechas."}</p>
          ) : (
            <div className="scroll-fino max-h-[640px] overflow-y-auto">
              {fechas.map((f) => (
                <div key={f ?? "sin"}>
                  {f && sel.tipo !== "dia" && <h3 className={clsx("bg-fondo/50 px-5 py-2 text-xs font-medium", f < hoy ? "text-rojo-600" : "text-noche-600")}>{f === hoy ? "Hoy, " : ""}{conSemana(f)}{f.slice(0, 4) !== hoy.slice(0, 4) && ` de ${f.slice(0, 4)}`}{f < hoy && " (vencido)"}</h3>}
                  <ul>
                    {grupo.cuentas.filter((c) => c.vence === f).map((c) => (
                      <li key={c.id}>
                        <Link href={`/facturas/${c.id}`} className={clsx("flex min-h-11 items-start justify-between gap-3 px-5 py-3 text-sm transition hover:bg-petroleo-50", foco)}>
                          <span className="min-w-0"><span className="block truncate font-medium text-noche-800">{c.proveedor}</span>
                            <span className="block text-xs text-suave">{nombreCocina(c.cocinaId)} · {c.codigo}</span></span>
                          <span className="num whitespace-nowrap text-right font-semibold text-noche-800">{fmtRD2(c.saldo)}
                            {c.saldo !== c.total && <span className="block text-xs font-normal text-suave">de {fmtRD2(c.total)}</span>}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
          <p className="border-t border-linea px-5 py-4 text-sm text-suave">
            {sel.tipo === "sin_fecha" && grupo.cuentas.length > 0 ? "Póngale plazo al suplidor o fecha a la factura para verlas en el calendario. " : "Para anotar un pago o cambiar una fecha: "}
            <Link href="/cuentas-por-pagar" className="font-medium text-petroleo-700 hover:underline">Ir a Cuentas por pagar</Link>
          </p>
        </Tarjeta>
        </div>
      </div>
    </div>
  );
}
