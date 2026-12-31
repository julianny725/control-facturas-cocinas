"use client";

import Link from "next/link";
import { useState } from "react";
import clsx from "clsx";
import { Printer } from "lucide-react";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import type { Cocina } from "@/lib/cocinas";
import { fmtFecha, fmtHora } from "@/lib/formato";
import type { Celda, EstadoSemana, FilaEncargado, Semana } from "@/lib/datos-cumplimiento";

type PorCocina = { cocinaId: string; celdas: Record<string, Celda>; evaluadas: number; aTiempo: number; tarde: number; noEnvio: number; porcentaje: number | null; solicitudesCorreccion: number };

const ESTADO: Record<EstadoSemana, { corto: string; largo: string; clase: string }> = {
  a_tiempo: { corto: "A tiempo", largo: "Envió a tiempo", clase: "bg-verde-50 text-verde-600 border-verde-500/30" },
  tarde: { corto: "Tarde", largo: "Envió después del cierre", clase: "bg-coral-50 text-coral-600 border-coral-500/30" },
  no_envio: { corto: "No envió", largo: "No envió en la semana", clase: "bg-rojo-50 text-rojo-600 border-rojo-500/30" },
  en_curso: { corto: "En curso", largo: "Semana abierta, aún sin envío", clase: "bg-fondo text-suave border-linea" },
  sin_encargado: { corto: "—", largo: "Sin encargado registrado", clase: "bg-panel text-suave border-dashed border-linea" },
};

function CeldaSemana({ c }: { c: Celda }) {
  const e = ESTADO[c.estado];
  return (
    <div className={clsx("rounded-lg border px-2 py-1.5 text-center", e.clase)} title={`${e.largo}${c.primerEnvio ? ` · primer envío ${fmtFecha(c.primerEnvio)} ${fmtHora(c.primerEnvio)}` : ""}`}>
      <p className="text-[11px] font-semibold">{e.corto}</p>
      {c.envios > 0 && <p className="text-[10px] opacity-80">{c.facturas} fact. · {c.envios} env.</p>}
    </div>
  );
}

const semanaCorta = (s: Semana) => `${fmtFecha(s.apertura)}`;

export function PanelCumplimiento({ cocinas, semanas, porCocina, porEncargado, numSemanas }: {
  cocinas: Cocina[]; semanas: Semana[]; porCocina: PorCocina[]; porEncargado: FilaEncargado[]; numSemanas: number;
}) {
  const [encSel, setEncSel] = useState<string | null>(null);
  const cocina = (id: string) => cocinas.find((c) => c.id === id);
  const enc = porEncargado.find((e) => e.id === encSel) ?? null;
  const total = porCocina.reduce((a, c) => ({ ev: a.ev + c.evaluadas, at: a.at + c.aTiempo }), { ev: 0, at: 0 });

  return (
    <div className="space-y-6 print:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex rounded-xl border border-linea bg-panel p-0.5 text-xs">
          {[4, 8, 12, 26].map((n) => (
            <Link key={n} href={`/cumplimiento?semanas=${n}`} className={clsx("rounded-lg px-3 py-1.5", n === numSemanas ? "bg-petroleo-600 text-white" : "text-noche-700 hover:bg-petroleo-50")}>{n} semanas</Link>
          ))}
        </div>
        <Boton variante="secundario" type="button" onClick={() => window.print()}><Printer className="size-4" />Imprimir reporte</Boton>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-linea bg-panel p-4">
          <p className="text-[11px] uppercase tracking-wider text-suave">Cumplimiento general</p>
          <p className="font-display text-3xl font-semibold text-noche-800">{total.ev ? `${Math.round((total.at / total.ev) * 100)} %` : "—"}</p>
          <p className="text-xs text-suave">{total.at} de {total.ev} semanas cerradas enviadas a tiempo</p>
        </div>
        <div className="rounded-2xl border border-linea bg-panel p-4">
          <p className="text-[11px] uppercase tracking-wider text-suave">Semanas con envío tardío</p>
          <p className="font-display text-3xl font-semibold text-coral-600">{porCocina.reduce((s, c) => s + c.tarde, 0)}</p>
          <p className="text-xs text-suave">Contadas por cocina</p>
        </div>
        <div className="rounded-2xl border border-linea bg-panel p-4">
          <p className="text-[11px] uppercase tracking-wider text-suave">Semanas sin envío</p>
          <p className="font-display text-3xl font-semibold text-rojo-600">{porCocina.reduce((s, c) => s + c.noEnvio, 0)}</p>
          <p className="text-xs text-suave">Con encargado registrado y período cerrado</p>
        </div>
      </div>

      <Tarjeta titulo="Indicador semanal por cocina" subtitulo="Calculado con la fecha y hora real de apertura y cierre de cada semana" cuerpoClassName="p-0 pt-3">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-[11px] uppercase tracking-wider text-suave">
              <tr className="border-b border-linea">
                <th className="sticky left-0 bg-panel px-5 py-2 font-medium">Cocina</th>
                {semanas.map((s) => <th key={s.id} className="px-1.5 py-2 text-center font-medium">{semanaCorta(s)}{s.enCurso && <span className="block normal-case tracking-normal text-petroleo-600">vigente</span>}</th>)}
                <th className="px-3 py-2 text-right font-medium">Cumplimiento</th>
              </tr>
            </thead>
            <tbody>
              {porCocina.map((r) => {
                const c = cocina(r.cocinaId);
                return (
                  <tr key={r.cocinaId} className="border-b border-linea/70 last:border-0">
                    <td className="sticky left-0 bg-panel px-5 py-2"><span className="flex items-center gap-2 whitespace-nowrap font-medium text-noche-800"><span className="size-2.5 rounded-full" style={{ background: c?.color }} />{c?.nombreCorto}</span></td>
                    {semanas.map((s) => <td key={s.id} className="px-1.5 py-2"><CeldaSemana c={r.celdas[s.id]} /></td>)}
                    <td className="px-3 py-2 text-right">
                      <span className="font-display text-lg font-semibold text-noche-800">{r.porcentaje === null ? "—" : `${r.porcentaje} %`}</span>
                      <span className="block text-[11px] text-suave">{r.aTiempo}/{r.evaluadas} a tiempo</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Tarjeta>

      <Tarjeta titulo="Encargados" subtitulo="Toque un encargado para ver su historial semana por semana" cuerpoClassName="p-0 pt-3">
        <div className="fichas overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-wider text-suave">
              <tr className="border-b border-linea">
                <th className="px-5 py-2 font-medium">Encargado</th><th className="px-3 py-2 font-medium">Cocina</th>
                <th className="px-2 py-2 text-right font-medium">A tiempo</th><th className="px-2 py-2 text-right font-medium">Tarde</th><th className="px-2 py-2 text-right font-medium">No envió</th>
                <th className="px-2 py-2 text-right font-medium">Envíos</th><th className="px-2 py-2 text-right font-medium">Facturas</th><th className="px-2 py-2 text-right font-medium">Observados</th>
                <th className="px-2 py-2 text-right font-medium">Correcciones</th><th className="px-5 py-2 text-right font-medium">Cumplimiento</th>
              </tr>
            </thead>
            <tbody>
              {porEncargado.map((e) => {
                const cs = semanas.map((s) => e.semanas[s.id]);
                const ev = cs.filter((c) => !["sin_encargado", "en_curso"].includes(c.estado));
                const at = ev.filter((c) => c.estado === "a_tiempo").length;
                const suma = (k: "envios" | "facturas" | "observados" | "correcciones") => cs.reduce((s, c) => s + c[k], 0);
                const activo = encSel === e.id;
                return (
                  <tr key={e.id} onClick={() => setEncSel(activo ? null : e.id)} className={clsx("cursor-pointer border-b border-linea/70 last:border-0 hover:bg-fondo", activo && "bg-petroleo-50")}>
                    <td data-f="titulo" className="px-5 py-2.5 font-medium text-noche-800">{e.nombre}{e.estadoAcceso !== "activo" && <span className="ml-2 rounded bg-fondo px-1.5 text-[11px] font-normal text-suave">{e.estadoAcceso}</span>}</td>
                    <td data-l="Cocina" className="whitespace-nowrap px-3 py-2.5 text-xs">{cocina(e.cocinaId)?.nombreCorto}</td>
                    <td data-l="A tiempo" className="px-2 py-2.5 text-right tabular-nums text-verde-600">{at}</td>
                    <td data-l="Tarde" className="px-2 py-2.5 text-right tabular-nums text-coral-600">{ev.filter((c) => c.estado === "tarde").length}</td>
                    <td data-l="No envió" className="px-2 py-2.5 text-right tabular-nums text-rojo-600">{ev.filter((c) => c.estado === "no_envio").length}</td>
                    <td data-l="Envíos" className="px-2 py-2.5 text-right tabular-nums">{suma("envios")}</td>
                    <td data-l="Facturas" className="px-2 py-2.5 text-right tabular-nums">{suma("facturas")}</td>
                    <td data-l="Observados" className="px-2 py-2.5 text-right tabular-nums">{suma("observados")}</td>
                    <td data-l="Correcciones" className="px-2 py-2.5 text-right tabular-nums">{suma("correcciones")}</td>
                    <td data-l="Cumplimiento" className="px-5 py-2.5 text-right font-semibold text-noche-800">{ev.length ? `${Math.round((at / ev.length) * 100)} %` : "—"}</td>
                  </tr>
                );
              })}
              {!porEncargado.length && <tr><td colSpan={10} className="px-5 py-10 text-center text-suave">Todavía no hay encargados registrados.</td></tr>}
            </tbody>
          </table>
        </div>
        {enc && (
          <div className="border-t border-linea p-5">
            <p className="mb-3 text-sm font-semibold text-noche-800">Historial de {enc.nombre}</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {semanas.map((s) => (
                <div key={s.id}>
                  <p className="mb-1 text-[11px] text-suave">Semana del {semanaCorta(s)}</p>
                  <CeldaSemana c={enc.semanas[s.id]} />
                  {enc.semanas[s.id].primerEnvio && <p className="mt-1 text-[11px] text-suave">1.er envío {fmtFecha(enc.semanas[s.id].primerEnvio!)} {fmtHora(enc.semanas[s.id].primerEnvio!)}</p>}
                </div>
              ))}
            </div>
          </div>
        )}
      </Tarjeta>
      <p className="text-xs text-suave">Correcciones: envíos o documentos enviados para corregir uno anterior. Observados: facturas con RNC que no coincide, fuera del corte, posible duplicado, ilegibles o incompletas.</p>
    </div>
  );
}
