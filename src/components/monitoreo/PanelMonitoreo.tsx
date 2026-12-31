"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import clsx from "clsx";
import { AlertTriangle, Bot, CheckCircle2, FileInput, Inbox, MessageCircle, MessageSquareText, ScanText, ShieldAlert, Upload } from "lucide-react";
import { Tarjeta } from "@/components/ui/Tarjeta";
import type { Cocina } from "@/lib/cocinas";
import { fmtFecha, fmtHora } from "@/lib/formato";
import type { Evento, FilaEnvio, ResumenCocina, TipoEvento } from "@/lib/datos-monitoreo";

const ESTADO_PROC: Record<string, { texto: string; clase: string }> = {
  recibido: { texto: "Recibido", clase: "bg-fondo text-suave" },
  en_cola: { texto: "En cola", clase: "bg-petroleo-50 text-petroleo-700" },
  procesando: { texto: "Procesando", clase: "bg-petroleo-50 text-petroleo-700" },
  procesado: { texto: "Procesado", clase: "bg-verde-50 text-verde-600" },
  con_errores: { texto: "Con errores", clase: "bg-rojo-50 text-rojo-600" },
};
const ICONO: Record<TipoEvento, typeof Upload> = {
  envio: Upload, recepcion: Inbox, ocr: ScanText, ocr_error: FileInput, ia: Bot, alerta: ShieldAlert, decision: CheckCircle2, observacion: MessageSquareText,
};
const TONO = { verde: "bg-verde-50 text-verde-600", amarillo: "bg-ambar-50 text-ambar-600", rojo: "bg-rojo-50 text-rojo-600" } as const;

function falta(cierre: string, ahora: string) {
  const ms = new Date(cierre).getTime() - new Date(ahora).getTime();
  if (ms <= 0) return "cerrado";
  const h = Math.floor(ms / 3600000);
  return h >= 48 ? `cierra en ${Math.floor(h / 24)} días` : h >= 1 ? `cierra en ${h} h` : `cierra en ${Math.max(1, Math.floor(ms / 60000))} min`;
}

export function PanelMonitoreo({ cocinas, periodo, envios, eventos, resumen, generado }: {
  cocinas: Cocina[]; periodo: { apertura: string; cierre: string; estado: string } | null; envios: FilaEnvio[]; eventos: Evento[]; resumen: ResumenCocina[]; generado: string;
}) {
  const [sel, setSel] = useState<string | null>(null);
  const cocina = (id: string | null) => cocinas.find((c) => c.id === id);
  const env = useMemo(() => envios.filter((e) => !sel || e.cocinaId === sel), [envios, sel]);
  const evs = useMemo(() => eventos.filter((e) => !sel || e.cocinaId === sel), [eventos, sel]);
  const cerrado = periodo ? new Date(periodo.cierre) < new Date(generado) : false;

  return (
    <div className="space-y-6">
      {periodo && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl bg-petroleo-700 px-5 py-3 text-sm text-white">
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-dorado-400">Semana vigente</span>
          <span>{fmtFecha(periodo.apertura)} {fmtHora(periodo.apertura)} — {fmtFecha(periodo.cierre)} {fmtHora(periodo.cierre)}</span>
          <span className={clsx("rounded-full px-2 py-0.5 text-xs", cerrado ? "bg-coral-500 text-white" : "bg-white/10 text-white")}>{falta(periodo.cierre, generado)}</span>
          <span className="ml-auto text-xs text-white/70">{resumen.filter((r) => r.envios > 0).length} de {resumen.length} cocinas han enviado</span>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {resumen.map((r) => {
          const c = cocina(r.cocinaId);
          if (!c) return null;
          const activo = sel === c.id;
          const estado = r.aTiempo ? { t: "Envió a tiempo", k: "bg-verde-50 text-verde-600" } : r.tarde ? { t: "Envió tarde", k: "bg-coral-50 text-coral-600" } : cerrado ? { t: "No envió", k: "bg-rojo-50 text-rojo-600" } : { t: "Sin envíos aún", k: "bg-fondo text-suave" };
          return (
            <button key={c.id} type="button" onClick={() => setSel(activo ? null : c.id)} aria-pressed={activo}
              className={clsx("rounded-2xl border bg-panel p-4 text-left transition hover:border-petroleo-300", activo ? "border-petroleo-500 ring-2 ring-petroleo-100" : "border-linea")}>
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2"><span className="size-2.5 shrink-0 rounded-full" style={{ background: c.color }} /><span className="truncate font-semibold text-noche-800">{c.nombreCorto}</span></span>
                <span className={clsx("whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium", estado.k)}>{estado.t}</span>
              </div>
              <dl className="mt-3 grid grid-cols-4 gap-2 text-center">
                {[["Envíos", r.envios], ["Archivos", r.archivos], ["Facturas", r.facturas], ["Observ.", r.observados]].map(([k, v]) => (
                  <div key={k as string}><dt className="text-[10px] uppercase tracking-wider text-suave">{k}</dt><dd className={clsx("font-display text-lg font-semibold", k === "Observ." && Number(v) > 0 ? "text-coral-600" : "text-noche-800")}>{v}</dd></div>
                ))}
              </dl>
              <p className="mt-2 text-xs text-suave">{r.pendientes > 0 ? `${r.pendientes} pendiente${r.pendientes === 1 ? "" : "s"} de análisis · ` : ""}{r.ultimo ? `Último movimiento ${fmtFecha(r.ultimo)} ${fmtHora(r.ultimo)}` : "Sin movimiento esta semana"}</p>
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Tarjeta titulo="Envíos de las últimas 48 horas" subtitulo={sel ? `Solo ${cocina(sel)?.nombreCorto} · toque la tarjeta otra vez para ver todas` : "Todas las cocinas"} cuerpoClassName="p-0 pt-3">
          <div className="fichas overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-[11px] uppercase tracking-wider text-suave">
                <tr className="border-b border-linea">
                  <th className="px-5 py-2 font-medium">Cocina y encargado</th><th className="px-2 py-2 text-right font-medium">Archivos</th><th className="px-3 py-2 font-medium">Recepción</th>
                  <th className="px-3 py-2 font-medium">Procesamiento</th><th className="px-2 py-2 text-right font-medium">Facturas</th><th className="px-2 py-2 text-right font-medium">Por analizar</th>
                  <th className="px-2 py-2 text-right font-medium">Observados</th><th className="px-5 py-2 font-medium">Último movimiento</th>
                </tr>
              </thead>
              <tbody>
                {env.map((e) => {
                  const c = cocina(e.cocinaId);
                  const ep = ESTADO_PROC[e.estado] ?? ESTADO_PROC.recibido;
                  return (
                    <tr key={e.id} className="border-b border-linea/70 last:border-0">
                      <td data-f="titulo" className="px-5 py-2.5">
                        <span className="flex items-center gap-2"><span className="size-2 shrink-0 rounded-full" style={{ background: c?.color }} /><span className="font-medium text-noche-800">{c?.nombreCorto}</span>
                          {e.canal === "whatsapp" && <MessageCircle className="size-3.5 text-petroleo-600" aria-label="Por WhatsApp" />}</span>
                        <span className="block pl-4 text-xs text-suave">{e.encargado}</span>
                      </td>
                      <td data-l="Archivos" className="px-2 py-2.5 text-right tabular-nums">{e.archivos}</td>
                      <td data-l="Recepción" className="whitespace-nowrap px-3 py-2.5 text-xs">{fmtFecha(e.recibidoEn)} {fmtHora(e.recibidoEn)}{e.fueraDePlazo && <span className="ml-1 rounded bg-coral-50 px-1 text-coral-600">tarde</span>}</td>
                      <td data-l="Procesamiento" className="px-3 py-2.5"><span className={clsx("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", ep.clase)}>{ep.texto}</span></td>
                      <td data-l="Facturas" className="px-2 py-2.5 text-right tabular-nums">{e.facturas}</td>
                      <td data-l="Por analizar" className={clsx("px-2 py-2.5 text-right tabular-nums", e.pendientes > 0 && "font-semibold text-ambar-600")}>{e.pendientes}</td>
                      <td data-l="Observados" className={clsx("px-2 py-2.5 text-right tabular-nums", e.observados > 0 && "font-semibold text-coral-600")}>{e.observados}</td>
                      <td data-l="Último movimiento" className="whitespace-nowrap px-5 py-2.5 text-xs text-suave">{fmtFecha(e.ultimoMovimiento)} {fmtHora(e.ultimoMovimiento)}</td>
                    </tr>
                  );
                })}
                {!env.length && <tr><td colSpan={8} className="px-5 py-12 text-center text-sm text-suave">No hay envíos en las últimas 48 horas. Aparecerán aquí en cuanto lleguen, sin recargar la página.</td></tr>}
              </tbody>
            </table>
          </div>
        </Tarjeta>

        <Tarjeta titulo="Línea de actividad" subtitulo="Se actualiza sola con cada movimiento">
          {evs.length ? (
            <ol className="relative space-y-4 border-l border-linea pl-5">
              {evs.map((e) => {
                const Icono = e.nivel === "rojo" && e.tipo !== "decision" ? AlertTriangle : ICONO[e.tipo];
                const contenido = (
                  <>
                    <p className="text-sm text-noche-800"><span className="mr-1.5 font-mono text-xs text-suave">{fmtHora(e.momento)}</span>{e.texto}</p>
                    {e.detalle && <p className="mt-0.5 line-clamp-2 text-xs text-suave">{e.detalle}</p>}
                  </>
                );
                return (
                  <li key={e.id} className="relative">
                    <span className={clsx("absolute -left-[31px] grid size-5 place-items-center rounded-full ring-4 ring-panel", e.nivel ? TONO[e.nivel] : "bg-petroleo-50 text-petroleo-700")}>
                      <Icono className="size-3" />
                    </span>
                    {e.enlace ? <Link href={e.enlace} className="block rounded-lg hover:bg-fondo">{contenido}</Link> : contenido}
                  </li>
                );
              })}
            </ol>
          ) : <p className="py-10 text-center text-sm text-suave">Sin actividad en las últimas 48 horas.</p>}
        </Tarjeta>
      </div>
    </div>
  );
}
