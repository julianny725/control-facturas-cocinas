"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import clsx from "clsx";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, FileStack, Loader2, Lock, Printer, XCircle } from "lucide-react";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import { DialogoConfirmacion } from "@/components/ui/DialogoConfirmacion";
import { cerrarSemana, generarExpediente, type ResultadoArchivo } from "@/lib/acciones/expedientes";
import { ESTADO_DESDE_BD } from "@/lib/cocinas";
import { fmtFecha, fmtHora, fmtN, fmtRD2 } from "@/lib/formato";
import type { DatosCortes, ExpedienteFila, SemanaCorte } from "@/lib/datos-cortes";

export const TIPO_EXP: Record<string, string> = { completo: "Expediente completo", aprobadas: "PDF de aprobadas", observadas: "PDF de observadas", resumen: "Resumen ejecutivo", excel: "Excel de gastos" };
export const tamano = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const anio = (iso: string) => new Date(new Date(iso).getTime() - 4 * 3600000).getUTCFullYear();
export const etiquetaSemana = (s: { apertura: string; cierre: string }) => {
  const a = fmtFecha(s.apertura), c = fmtFecha(s.cierre);
  return a.slice(3) === c.slice(3) ? `${a.slice(0, 2)}–${c} ${anio(s.cierre)}` : `${a} – ${c} ${anio(s.cierre)}`;
};

export function estadoSemana(s: SemanaCorte, ahora: string) {
  if (s.estado === "cerrado") return { texto: s.conPendientes ? "Cerrada con pendientes" : "Cerrada", clase: s.conPendientes ? "bg-dorado-100 text-dorado-700" : "bg-verde-50 text-verde-600" };
  if (s.cierre <= ahora) return { texto: "Por cerrar", clase: "bg-coral-50 text-coral-600" };
  return { texto: "En curso", clase: "bg-petroleo-50 text-petroleo-700" };
}

export function FilaExpediente({ e, cocina }: { e: ExpedienteFila; cocina: string }) {
  return (
    <li className="flex flex-wrap items-center gap-3 py-2.5">
      <div className={clsx("grid size-9 shrink-0 place-items-center rounded-lg", e.tipo === "excel" ? "bg-verde-50 text-verde-600" : "bg-petroleo-50 text-petroleo-700")}>
        {e.tipo === "excel" ? <FileSpreadsheet className="size-4" /> : <FileStack className="size-4" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-noche-800">{TIPO_EXP[e.tipo] ?? e.tipo} · {cocina}{e.alCierre && <span className="ml-2 rounded-full bg-dorado-100 px-2 py-0.5 text-[10px] font-semibold text-dorado-700">Del cierre</span>}</p>
        <p className="text-xs text-suave">{fmtFecha(e.generado)} {fmtHora(e.generado)} · {e.por} · {e.facturas} factura(s){e.paginas ? ` · ${e.paginas} pág.` : ""} · {tamano(e.tamano)}</p>
      </div>
      {e.tipo !== "excel" && <a href={`/api/expedientes/${e.id}?ver=1`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-linea px-2.5 py-1.5 text-xs font-medium text-noche-700 hover:bg-petroleo-50"><Printer className="size-3.5" />Ver e imprimir</a>}
      <a href={`/api/expedientes/${e.id}`} className="inline-flex items-center gap-1.5 rounded-lg border border-linea px-2.5 py-1.5 text-xs font-medium text-noche-700 hover:bg-petroleo-50"><Download className="size-3.5" />Descargar</a>
    </li>
  );
}

export function PanelCortes({ cocinas, semanas, sel, resumen, pendientes, sinEnvio, expedientes, ahora, permisos }: DatosCortes) {
  const [abierto, setAbierto] = useState(false);
  const [justificacion, setJustificacion] = useState("");
  const [ocupado, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{ pendientes: number; archivos: ResultadoArchivo[] } | null>(null);
  const [gen, setGen] = useState<{ cocina: string; tipo: string }>({ cocina: "", tipo: "completo" });
  const [genMsg, setGenMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const nombre = (id: string | null) => (id ? cocinas.find((c) => c.id === id)?.nombreCorto ?? "?" : "Consolidado");

  if (!sel) return <p className="text-sm text-suave">Todavía no hay semanas registradas.</p>;
  const t = resumen.reduce((a, r) => ({
    documentos: a.documentos + r.documentos, facturas: a.facturas + r.facturas, aprobadas: a.aprobadas + r.aprobadas, sinDecision: a.sinDecision + r.pendientes + r.observadas + r.sinLeer,
    fuera: a.fuera + r.fueraDePlazo, sinEnvio: a.sinEnvio + r.encargadosSinEnvio,
  }), { documentos: 0, facturas: 0, aprobadas: 0, sinDecision: 0, fuera: 0, sinEnvio: 0 });
  const est = estadoSemana(sel, ahora);
  const cerrada = sel.estado === "cerrado";
  const enCurso = !cerrada && sel.cierre > ahora;
  const necesitaJust = t.sinDecision > 0;

  const confirmar = () => iniciar(async () => {
    setError(null);
    const r = await cerrarSemana(sel.id, justificacion);
    if (!r.ok) { setError(r.error); return; }
    setAbierto(false); setJustificacion("");
    setResultado({ pendientes: r.pendientes, archivos: r.archivos });
  });
  const generar = () => iniciar(async () => {
    setGenMsg(null);
    const r = await generarExpediente(sel.id, gen.cocina || null, gen.tipo as "completo");
    setGenMsg(r.ok ? { ok: true, texto: `Expediente generado y guardado${r.paginas ? ` (${r.paginas} páginas, ${tamano(r.tamano)})` : ` (${tamano(r.tamano)})`}.` } : { ok: false, texto: r.error });
  });
  const urlImprimir = (tipo: string, cocina = gen.cocina) => `/api/imprimir?semana=${sel.id}&tipo=${tipo}${cocina ? `&cocina=${cocina}` : ""}`;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[230px_minmax(0,1fr)]">
      <Tarjeta titulo="Semanas" subtitulo="Calendario configurado en Configuración" cuerpoClassName="p-2">
        <ul className="max-h-[70vh] space-y-1 overflow-auto">
          {semanas.map((s) => {
            const e = estadoSemana(s, ahora);
            return (
              <li key={s.id}>
                <Link href={`/cortes?semana=${s.id}`} className={clsx("flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm", s.id === sel.id ? "bg-petroleo-600 text-white" : "hover:bg-petroleo-50 text-noche-700")}>
                  <span>{etiquetaSemana(s)}</span>
                  <span className={clsx("shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold", s.id === sel.id ? "bg-white/15 text-white" : e.clase)}>{e.texto}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </Tarjeta>

      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-display text-2xl font-semibold text-noche-800">Semana {etiquetaSemana(sel)}</h2>
          <span className={clsx("rounded-full px-2.5 py-1 text-xs font-semibold", est.clase)}>{est.texto}</span>
        </div>
        <p className="-mt-4 text-sm text-suave">Recepción del {fmtFecha(sel.apertura)} a las {fmtHora(sel.apertura)} al {fmtFecha(sel.cierre)} a las {fmtHora(sel.cierre)} (hora de República Dominicana).</p>

        {resultado && (
          <div className="rounded-2xl border border-verde-500/30 bg-verde-50/60 p-4 text-sm" role="status">
            <p className="font-semibold text-verde-600">Semana cerrada{resultado.pendientes ? ` con ${resultado.pendientes} pendiente(s) autorizados` : ""}.</p>
            <ul className="mt-2 space-y-1">
              {resultado.archivos.map((a) => (
                <li key={a.nombre} className="flex items-start gap-2">
                  {a.ok ? <CheckCircle2 className="mt-0.5 size-4 text-verde-600" /> : <XCircle className="mt-0.5 size-4 text-rojo-600" />}
                  <span>{a.nombre}: {a.ok ? `guardado${a.paginas ? ` (${a.paginas} páginas)` : ""}` : <span className="text-rojo-600">{a.error} Puede volver a generarlo abajo.</span>}</span>
                </li>
              ))}
              {!resultado.archivos.length && <li className="text-suave">Su usuario no tiene el permiso «Expedientes»: los archivos los puede generar otra persona con ese permiso.</li>}
            </ul>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {[
            ["Documentos", fmtN(t.documentos), ""], ["Facturas", fmtN(t.facturas), ""], ["Aprobadas", fmtN(t.aprobadas), "text-verde-600"],
            ["Sin decisión", fmtN(t.sinDecision), t.sinDecision ? "text-coral-600" : ""], ["Fuera de plazo", fmtN(t.fuera), t.fuera ? "text-coral-600" : ""], ["Encargados sin envío", fmtN(t.sinEnvio), t.sinEnvio ? "text-rojo-600" : ""],
          ].map(([a, b, c]) => (
            <div key={a} className="rounded-2xl border border-linea bg-panel p-4">
              <p className="text-[11px] uppercase tracking-wider text-suave">{a}</p>
              <p className={clsx("font-display text-2xl font-semibold text-noche-800", c)}>{b}</p>
            </div>
          ))}
        </div>

        <Tarjeta titulo="Por cocina" subtitulo="Sin decisión = pendientes de revisión, observadas y documentos que aún no se han leído" cuerpoClassName="overflow-x-auto p-0 pb-2">
          <table className="w-full min-w-[600px] text-sm">
            <thead className="text-left text-[11px] uppercase tracking-wider text-suave">
              <tr className="border-b border-linea">{["Cocina", "Docs.", "Fuera de plazo", "Facturas", "Aprobadas", "Pendientes", "Observadas", "Sin leer", "Enviaron"].map((h, i) => <th key={h} className={clsx("px-3 py-2.5 font-semibold", i && "text-right")}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {resumen.map((r) => (
                <tr key={r.cocinaId} className="border-b border-linea/70 last:border-0">
                  <td className="whitespace-nowrap px-3 py-2.5 font-medium text-noche-800">{nombre(r.cocinaId)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{r.documentos}</td>
                  <td className={clsx("px-3 py-2.5 text-right tabular-nums", r.fueraDePlazo && "text-coral-600")}>{r.fueraDePlazo}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{r.facturas}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-verde-600">{r.aprobadas}</td>
                  <td className={clsx("px-3 py-2.5 text-right tabular-nums", r.pendientes && "text-dorado-700")}>{r.pendientes}</td>
                  <td className={clsx("px-3 py-2.5 text-right tabular-nums", r.observadas && "text-coral-600")}>{r.observadas}</td>
                  <td className={clsx("px-3 py-2.5 text-right tabular-nums", r.sinLeer && "text-coral-600")}>{r.sinLeer}</td>
                  <td className={clsx("px-3 py-2.5 text-right tabular-nums", r.encargadosSinEnvio && "text-rojo-600")}>{r.encargadosActivos - r.encargadosSinEnvio} de {r.encargadosActivos}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Tarjeta>

        {(pendientes.length > 0 || sinEnvio.length > 0) && (
          <Tarjeta titulo="Advertencias antes del cierre" subtitulo="Revise estos puntos. Cerrar con pendientes exige una justificación que queda en el historial.">
            {sinEnvio.length > 0 && (
              <p className="mb-3 flex gap-2 text-sm text-noche-700"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-rojo-500" />
                <span><b>No enviaron:</b> {sinEnvio.map((e) => `${e.nombre} (${nombre(e.cocinaId)})`).join(" · ")}</span></p>
            )}
            {pendientes.length > 0 && (
              <ul className="divide-y divide-linea/70 text-sm">
                {pendientes.slice(0, 40).map((f) => (
                  <li key={f.id} className="flex flex-wrap items-center gap-3 py-2">
                    <Link href={`/facturas/${f.id}`} className="font-mono font-semibold text-petroleo-700 hover:underline">{f.codigo}</Link>
                    <span className="text-suave">{nombre(f.cocinaId)}</span>
                    <span className="min-w-0 flex-1 truncate">{f.proveedor ?? "Suplidor sin identificar"}</span>
                    <span className="rounded-full bg-coral-50 px-2 py-0.5 text-[11px] font-semibold text-coral-600">{ESTADO_DESDE_BD[f.estado] ?? f.estado}</span>
                    <span className="w-28 text-right tabular-nums text-suave">{f.total !== null ? fmtRD2(f.total) : "—"}</span>
                  </li>
                ))}
                {pendientes.length > 40 && <li className="py-2 text-xs text-suave">… y {pendientes.length - 40} más.</li>}
              </ul>
            )}
          </Tarjeta>
        )}

        <Tarjeta titulo="Cierre administrativo" subtitulo="Una semana cerrada no se reabre ni se modifica. Lo que llegue después cuenta para la semana siguiente y cualquier cambio posterior se registra como excepción autorizada.">
          {cerrada ? (
            <div className="flex gap-3 text-sm">
              <Lock className="mt-0.5 size-5 shrink-0 text-verde-600" />
              <div>
                <p className="font-medium text-noche-800">Cerrada el {fmtFecha(sel.cerradoEn ?? sel.cierre)} a las {fmtHora(sel.cerradoEn ?? sel.cierre)}{sel.cerradoPor ? ` por ${sel.cerradoPor}` : ""}.</p>
                {sel.conPendientes && <p className="mt-1 text-coral-600">Se cerró con pendientes. Justificación: {sel.justificacion}</p>}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-4">
              <Boton onClick={() => { setError(null); setAbierto(true); }} disabled={!permisos.cerrar || enCurso || ocupado} className="bg-petroleo-700 px-5 py-3 text-[13px] font-semibold uppercase tracking-wide hover:bg-petroleo-600">
                {ocupado ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />} Cerrar semana y generar expediente
              </Boton>
              <p className="max-w-md text-xs text-suave">
                {!permisos.cerrar ? "Su usuario no tiene el permiso «Cortes»." : enCurso ? `La recepción sigue abierta hasta el ${fmtFecha(sel.cierre)} a las ${fmtHora(sel.cierre)}.` : "Se cerrará la semana y se generarán el expediente completo de cada cocina, el resumen ejecutivo consolidado y el Excel de gastos. Puede tardar unos minutos si hay muchas fotos."}
              </p>
            </div>
          )}
        </Tarjeta>

        <Tarjeta titulo="Expedientes de esta semana" subtitulo="Archivos guardados: no se pueden borrar ni sustituir. Para una versión nueva, genere otra.">
          {expedientes.length ? (
            <ul className="divide-y divide-linea/70">{expedientes.map((e) => <FilaExpediente key={e.id} e={e} cocina={nombre(e.cocinaId)} />)}</ul>
          ) : <p className="text-sm text-suave">Aún no se ha generado ningún expediente de esta semana.</p>}

          <div className="mt-5 rounded-xl border border-linea bg-fondo p-4">
            <p className="mb-3 text-sm font-medium text-noche-800">Generar o imprimir</p>
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-xs font-medium text-noche-600">Cocina
                <select value={gen.cocina} onChange={(e) => setGen({ ...gen, cocina: e.target.value })} className="mt-1 block rounded-xl border border-linea bg-panel px-3 py-2 text-sm">
                  <option value="">Consolidado (todas)</option>
                  {cocinas.map((c) => <option key={c.id} value={c.id}>{c.nombreCorto}</option>)}
                </select>
              </label>
              <label className="text-xs font-medium text-noche-600">Tipo
                <select value={gen.tipo} onChange={(e) => setGen({ ...gen, tipo: e.target.value })} className="mt-1 block rounded-xl border border-linea bg-panel px-3 py-2 text-sm">
                  {Object.entries(TIPO_EXP).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </label>
              <Boton onClick={generar} disabled={!permisos.generar || ocupado}>{ocupado ? <Loader2 className="size-4 animate-spin" /> : <FileStack className="size-4" />} Generar y guardar</Boton>
              {gen.tipo !== "excel" && <a href={urlImprimir(gen.tipo)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-linea bg-panel px-4 py-2 text-sm font-medium text-noche-700 hover:bg-petroleo-50"><Printer className="size-4" />Imprimir sin guardar</a>}
            </div>
            {genMsg && <p role="status" className={clsx("mt-3 text-sm", genMsg.ok ? "text-verde-600" : "text-rojo-600")}>{genMsg.texto}</p>}
            {!permisos.generar && <p className="mt-2 text-xs text-suave">Para generar y guardar expedientes hace falta el permiso «Expedientes».</p>}
          </div>
        </Tarjeta>
      </div>

      <DialogoConfirmacion abierto={abierto} titulo="Cerrar la semana" textoConfirmar={ocupado ? "Cerrando…" : "Cerrar y generar"} peligro={necesitaJust}
        onCancelar={() => setAbierto(false)} onConfirmar={() => { if (!ocupado && (!necesitaJust || justificacion.trim().length >= 10)) confirmar(); }}
        mensaje={necesitaJust
          ? <>Hay <b>{t.sinDecision}</b> documento(s) sin decisión{t.sinEnvio ? <> y <b>{t.sinEnvio}</b> encargado(s) sin envío</> : null}. Solo puede cerrar con una autorización administrativa expresa.</>
          : <>Todos los documentos tienen decisión. Después del cierre, la semana no se puede reabrir.</>}>
        {necesitaJust && (
          <label className="block text-xs font-medium text-noche-600">Justificación (obligatoria, queda en el historial)
            <textarea value={justificacion} onChange={(e) => setJustificacion(e.target.value)} rows={3} className="mt-1 w-full rounded-xl border border-linea px-3 py-2 text-sm" placeholder="Ej.: Se cierra para pagar a suplidores; las 2 facturas observadas se resolverán como excepción." />
          </label>
        )}
        {error && <p className="mt-2 text-sm text-rojo-600">{error}</p>}
      </DialogoConfirmacion>
    </div>
  );
}
