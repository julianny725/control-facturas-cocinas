"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import clsx from "clsx";
import { Loader2, RefreshCw, Search } from "lucide-react";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import { ESTADO_DESDE_BD, type Cocina } from "@/lib/cocinas";
import { fmtN, fmtRD2 } from "@/lib/formato";
import { reauditar } from "@/lib/acciones/facturas";
import { GRUPO_HALLAZGO, type Hallazgo } from "@/lib/tipos-facturas";
import type { FilaAuditoria } from "@/lib/datos-facturas";
import { COLOR_SEMAFORO, IconoGravedad } from "./TarjetaAuditoria";

const SEMAFOROS = [
  { id: "rojo", etiqueta: "Graves" },
  { id: "amarillo", etiqueta: "A revisar" },
  { id: "verde", etiqueta: "Sin hallazgos" },
] as const;

export function PanelAuditoria({ filas, cocinas, puedeAuditar }: { filas: FilaAuditoria[]; cocinas: Cocina[]; puedeAuditar: boolean }) {
  const [semaforo, setSemaforo] = useState<"" | FilaAuditoria["semaforo"]>("");
  const [grupo, setGrupo] = useState<"" | Hallazgo["grupo"]>("");
  const [cocina, setCocina] = useState("");
  const [q, setQ] = useState("");
  const [ocupado, iniciar] = useTransition();
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
  const nombreCocina = (id: string) => cocinas.find((c) => c.id === id)?.nombreCorto ?? "";
  const conProblema = (f: FilaAuditoria, g: Hallazgo["grupo"]) => f.hallazgos.some((h) => h.grupo === g && (h.gravedad === "alta" || h.gravedad === "media"));

  const porSemaforo = useMemo(() => Object.fromEntries(SEMAFOROS.map((s) => [s.id, filas.filter((f) => f.semaforo === s.id).length])), [filas]);
  const porGrupo = useMemo(() => (Object.keys(GRUPO_HALLAZGO) as Hallazgo["grupo"][]).map((g) => ({ g, n: filas.filter((f) => conProblema(f, g)).length })), [filas]);

  const visibles = useMemo(() => {
    const t = q.trim().toLowerCase();
    return filas
      .filter((f) => (!semaforo || f.semaforo === semaforo) && (!grupo || conProblema(f, grupo)) && (!cocina || f.cocinaId === cocina)
        && (!t || [f.codigo, f.ncf, f.proveedor].some((v) => v?.toLowerCase().includes(t))))
      .sort((a, b) => ({ rojo: 0, amarillo: 1, verde: 2 })[a.semaforo] - ({ rojo: 0, amarillo: 1, verde: 2 })[b.semaforo]);
  }, [filas, semaforo, grupo, cocina, q]);

  const todo = () => iniciar(async () => {
    setMensaje(null);
    const r = await reauditar();
    setMensaje(r.ok ? { ok: true, texto: `Se volvieron a auditar ${fmtN(r.datos)} facturas.` } : { ok: false, texto: r.error });
  });

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        {SEMAFOROS.map((s) => (
          <button key={s.id} onClick={() => setSemaforo(semaforo === s.id ? "" : s.id)}
            className={clsx("flex items-center gap-3 rounded-2xl border bg-white p-4 text-left transition", semaforo === s.id ? "border-petroleo-500 ring-2 ring-petroleo-500/20" : "border-linea hover:border-petroleo-200")}>
            <span className={clsx("size-3 rounded-full", COLOR_SEMAFORO[s.id])} />
            <span className="flex-1 text-sm font-medium text-noche-700">{s.etiqueta}</span>
            <span className="font-display text-2xl font-semibold tabular-nums text-noche-800">{fmtN(porSemaforo[s.id])}</span>
          </button>
        ))}
      </div>

      <Tarjeta cuerpoClassName="p-0"
        titulo="Facturas sin decisión final" subtitulo="La auditoría recomienda; la aprobación la da administración en la ficha de cada factura."
        accion={puedeAuditar ? <Boton variante="secundario" onClick={todo} disabled={ocupado}>{ocupado ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Volver a auditar todo</Boton> : undefined}>
        {mensaje && <p role="status" className={clsx("mx-5 mb-3 rounded-xl px-3 py-2 text-sm", mensaje.ok ? "bg-verde-50 text-verde-600" : "bg-rojo-50 text-rojo-600")}>{mensaje.texto}</p>}
        <div className="flex flex-wrap gap-2 border-y border-linea px-4 py-3">
          <button onClick={() => setGrupo("")} className={clsx("rounded-full px-3 py-1.5 text-sm font-medium", !grupo ? "bg-petroleo-800 text-white" : "text-noche-600 hover:bg-petroleo-50")}>Todos</button>
          {porGrupo.map(({ g, n }) => (
            <button key={g} onClick={() => setGrupo(g)} className={clsx("rounded-full px-3 py-1.5 text-sm font-medium", grupo === g ? "bg-petroleo-800 text-white" : "text-noche-600 hover:bg-petroleo-50")}>
              {GRUPO_HALLAZGO[g]} <span className={clsx("ml-1 tabular-nums", grupo === g ? "text-dorado-300" : "text-suave")}>{fmtN(n)}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2 border-b border-linea px-4 py-3 sm:flex-row">
          <label className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-suave" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por código, NCF o suplidor" className="w-full rounded-xl border border-linea py-2 pl-9 pr-3 text-sm outline-none focus:border-petroleo-400" />
          </label>
          <select value={cocina} onChange={(e) => setCocina(e.target.value)} className="rounded-xl border border-linea bg-white px-3 py-2 text-sm sm:w-56" aria-label="Cocina">
            <option value="">Todas las cocinas</option>
            {cocinas.map((c) => <option key={c.id} value={c.id}>{c.nombreCorto}</option>)}
          </select>
        </div>
        {visibles.length === 0 ? (
          <p className="px-6 py-14 text-center text-sm text-suave">{filas.length === 0 ? "No hay facturas pendientes de decisión." : "Ninguna factura coincide con los filtros."}</p>
        ) : (
          <ul className="divide-y divide-linea">
            {visibles.slice(0, 200).map((f) => {
              const graves = f.hallazgos.filter((h) => h.gravedad === "alta" || h.gravedad === "media");
              return (
                <li key={f.facturaId} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start">
                  <div className="flex w-full items-center gap-2 sm:w-64 sm:shrink-0">
                    <span className={clsx("size-2.5 shrink-0 rounded-full", COLOR_SEMAFORO[f.semaforo])} />
                    <Link href={`/facturas/${f.facturaId}`} className="font-mono text-[13px] font-semibold text-petroleo-700 hover:underline">{f.codigo}</Link>
                    <span className="truncate text-xs text-suave">{nombreCocina(f.cocinaId)}</span>
                  </div>
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="truncate text-noche-800">{f.proveedor ?? "Suplidor sin leer"} <span className="font-mono text-xs text-suave">{f.ncf ?? ""}</span> <span className="tabular-nums text-noche-600">{f.total === null ? "" : fmtRD2(f.total)}</span></p>
                    {graves.length === 0
                      ? <p className="text-xs text-verde-600">Sin hallazgos. Recomendación: {ESTADO_DESDE_BD[f.sugerido]}</p>
                      : <ul className="mt-1 space-y-1">{graves.slice(0, 3).map((h, i) => <li key={i} className="flex gap-2 text-xs text-noche-700"><IconoGravedad g={h.gravedad} />{h.mensaje}</li>)}
                          {graves.length > 3 && <li className="pl-6 text-xs text-suave">y {graves.length - 3} más…</li>}</ul>}
                  </div>
                  <span className="shrink-0 text-xs font-medium text-noche-600">→ {ESTADO_DESDE_BD[f.sugerido]}</span>
                </li>
              );
            })}
          </ul>
        )}
      </Tarjeta>
    </div>
  );
}
