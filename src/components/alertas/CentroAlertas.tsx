"use client";

import Link from "next/link";
import { useCallback, useMemo, useState, useTransition } from "react";
import { Search, CheckCircle2, MessageSquareText, ArrowRight, ArrowUpCircle, Eye } from "lucide-react";
import type { Cocina } from "@/lib/cocinas";
import type { Alerta, Encargado } from "@/lib/demo-data";
import { gestionarAlerta } from "@/lib/acciones/alertas";
import { fmtFecha, fmtHora } from "@/lib/formato";
import { EncabezadoPagina, Tarjeta } from "@/components/ui/Tarjeta";
import { InsigniaPrioridad } from "@/components/ui/Insignias";
import { DialogoConfirmacion } from "@/components/ui/DialogoConfirmacion";

type Accion = { tipo: "Revisada" | "Justificada" | "Resuelta" | "Escalada"; alerta: Alerta };

const ACCIONES: { tipo: Accion["tipo"]; etiqueta: string; corta: string; icono: React.ElementType; requiereMotivo: boolean }[] = [
  { tipo: "Revisada", etiqueta: "Marcar revisada", corta: "Revisada", icono: Eye, requiereMotivo: false },
  { tipo: "Justificada", etiqueta: "Justificar", corta: "Justificar", icono: MessageSquareText, requiereMotivo: true },
  { tipo: "Resuelta", etiqueta: "Resolver", corta: "Resolver", icono: CheckCircle2, requiereMotivo: true },
  { tipo: "Escalada", etiqueta: "Escalar", corta: "Escalar", icono: ArrowUpCircle, requiereMotivo: true },
];

const ESTILO_ESTADO: Record<Alerta["estado"], string> = {
  Nueva: "bg-coral-50 text-coral-600",
  Revisada: "bg-petroleo-50 text-petroleo-700",
  Justificada: "bg-dorado-100 text-dorado-600",
  Resuelta: "bg-verde-50 text-verde-600",
  Escalada: "bg-rojo-50 text-rojo-600",
};

export function CentroAlertas({ alertas: ALERTAS, cocinas: COCINAS, encargados: ENCARGADOS, demo }: { alertas: Alerta[]; cocinas: Cocina[]; encargados: Encargado[]; demo: boolean }) {
  const cocinaPorId = useCallback((id: string) => COCINAS.find((c) => c.id === id), [COCINAS]);
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [cocina, setCocina] = useState("todas");
  const [prioridad, setPrioridad] = useState("todas");
  const [estado, setEstado] = useState("abiertas");
  const [accion, setAccion] = useState<Accion | null>(null);
  const [motivo, setMotivo] = useState("");

  const filas = useMemo(() => ALERTAS.filter((a) => {
    const t = q.toLowerCase();
    if (t && !(a.tipo + a.documento + a.motivo + (cocinaPorId(a.cocinaId)?.nombre ?? "")).toLowerCase().includes(t)) return false;
    if (cocina !== "todas" && a.cocinaId !== cocina) return false;
    if (prioridad !== "todas" && a.prioridad !== prioridad) return false;
    if (estado === "abiertas" && (a.estado === "Resuelta" || a.estado === "Justificada")) return false;
    if (estado !== "abiertas" && estado !== "todas" && a.estado !== estado) return false;
    return true;
  }), [q, cocina, prioridad, estado, ALERTAS, cocinaPorId]);

  const def = accion && ACCIONES.find((x) => x.tipo === accion.tipo)!;
  const sel = "h-10 rounded-xl border border-linea bg-panel px-3 text-sm outline-none focus:border-petroleo-400";

  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Auditoría" titulo="Centro de alertas" descripcion="Las alertas de la IA son señales para investigar, nunca acusaciones automáticas. Toda acción queda registrada con su motivo." />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(["Alta", "Media", "Baja"] as const).map((p) => (
          <div key={p} className="rounded-2xl border border-linea bg-panel p-4">
            <InsigniaPrioridad prioridad={p} />
            <p className="num mt-2 font-display text-2xl font-semibold text-noche-800">{ALERTAS.filter((a) => a.prioridad === p && a.estado === "Nueva").length}</p>
            <p className="text-xs text-suave">nuevas de prioridad {p.toLowerCase()}</p>
          </div>
        ))}
        <div className="rounded-2xl border border-petroleo-700 bg-petroleo-700 p-4 text-white">
          <p className="text-xs text-white/60">Total abiertas</p>
          <p className="num mt-2 font-display text-2xl font-semibold">{ALERTAS.filter((a) => !["Resuelta", "Justificada"].includes(a.estado)).length}</p>
          <p className="text-xs text-dorado-400">de {ALERTAS.length} registradas</p>
        </div>
      </div>

      <Tarjeta cuerpoClassName="p-0">
        <div className="flex flex-wrap gap-3 border-b border-linea p-4">
          <label className="flex h-10 min-w-0 flex-1 basis-full items-center sm:basis-0 gap-2 rounded-xl border border-linea bg-fondo px-3 sm:min-w-64">
            <Search className="size-4 text-suave" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por tipo, documento o cocina" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
          </label>
          <select className={sel} value={cocina} onChange={(e) => setCocina(e.target.value)} aria-label="Cocina">
            <option value="todas">Todas las cocinas</option>
            {COCINAS.map((c) => <option key={c.id} value={c.id}>{c.nombreCorto}</option>)}
          </select>
          <select className={sel} value={prioridad} onChange={(e) => setPrioridad(e.target.value)} aria-label="Prioridad">
            <option value="todas">Toda prioridad</option><option>Alta</option><option>Media</option><option>Baja</option>
          </select>
          <select className={sel} value={estado} onChange={(e) => setEstado(e.target.value)} aria-label="Estado">
            <option value="abiertas">Abiertas</option><option value="todas">Todas</option>
            {["Nueva", "Revisada", "Justificada", "Resuelta", "Escalada"].map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>

        <div className="scroll-fino fichas overflow-x-auto">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead className="bg-fondo text-[11px] uppercase tracking-[0.12em] text-suave">
              <tr>
                {["Prioridad", "Alerta", "Cocina / encargado", "Documento", "Fecha", "Estado", "Acciones"].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-linea">
              {filas.map((a) => (
                <tr key={a.id} className="align-top hover:bg-petroleo-50/40">
                  <td data-l="Prioridad" className="px-4 py-3.5"><InsigniaPrioridad prioridad={a.prioridad} /></td>
                  <td data-l="Alerta" data-f="titulo" className="max-w-sm px-4 py-3.5">
                    <p className="font-medium text-tinta">{a.tipo}</p>
                    <p className="mt-0.5 text-xs text-suave">{a.motivo}</p>
                    <p className="mt-1 text-xs text-petroleo-700"><span className="font-semibold">Acción recomendada:</span> {a.accion}</p>
                  </td>
                  <td data-l="Cocina / encargado" className="px-4 py-3.5">
                    <p className="font-medium">{cocinaPorId(a.cocinaId)?.nombreCorto}</p>
                    <p className="text-xs text-suave">{ENCARGADOS.find((e) => e.id === a.encargadoId)?.nombre}</p>
                  </td>
                  <td data-l="Documento" className="num px-4 py-3.5 font-mono text-xs">{a.facturaId ? <Link href={`/facturas/${a.facturaId}`} className="inline-flex items-center gap-1 rounded-lg border border-petroleo-200 px-2.5 py-1.5 font-semibold text-petroleo-700 hover:bg-petroleo-50">{a.documento} <ArrowRight className="size-3.5" /></Link> : a.tipo.startsWith("Presupuesto") ? <Link href="/presupuesto" className="inline-flex items-center gap-1 rounded-lg border border-petroleo-200 px-2.5 py-1.5 font-semibold text-petroleo-700 hover:bg-petroleo-50">Presupuesto <ArrowRight className="size-3.5" /></Link> : a.documento}</td>
                  <td data-l="Fecha" className="num whitespace-nowrap px-4 py-3.5 text-xs text-suave">{fmtFecha(a.fecha)} · {fmtHora(a.fecha)}</td>
                  <td data-l="Estado" className="px-4 py-3.5"><span className={`rounded-full px-2 py-0.5 text-[11.5px] font-medium ${ESTILO_ESTADO[a.estado]}`}>{a.estado}</span></td>
                  <td data-f="acciones" className="px-4 py-3.5">
                    <div className="grid grid-cols-2 gap-2">
                      {ACCIONES.map(({ tipo, etiqueta, corta, icono: I }) => (
                        <button key={tipo} title={etiqueta} aria-label={`${etiqueta} ${a.id}`} onClick={() => { setAccion({ tipo, alerta: a }); setMotivo(""); }}
                          className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-linea px-3 text-[13px] font-medium text-noche-700 transition hover:border-petroleo-200 hover:bg-petroleo-50 active:scale-[0.97]">
                          <I className="size-[18px] shrink-0 text-petroleo-600" /> {corta}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
              {filas.length === 0 && <tr><td colSpan={7} className="px-4 py-12 text-center text-suave">No hay alertas con estos filtros.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="border-t border-linea px-4 py-3 text-xs text-suave">{filas.length} de {ALERTAS.length} alertas</p>
      </Tarjeta>

      <DialogoConfirmacion
        abierto={!!accion}
        titulo={def ? def.etiqueta : ""}
        mensaje={accion ? <>La alerta <strong>{accion.alerta.tipo}</strong> de {cocinaPorId(accion.alerta.cocinaId)?.nombreCorto} pasará a estado <strong>{accion.tipo}</strong>. La acción quedará en el registro de actividad.</> : null}
        textoConfirmar={pendiente ? "Guardando…" : "Guardar acción"}
        onCancelar={() => { setAccion(null); setError(null); }}
        onConfirmar={() => {
          if (!accion) return;
          if (def?.requiereMotivo && !motivo.trim()) { setError("Escriba el motivo."); return; }
          if (demo) { setAccion(null); return; }
          iniciar(async () => {
            const r = await gestionarAlerta(accion.alerta.id, accion.tipo, motivo.trim());
            if (r.ok) { setAccion(null); setError(null); } else setError(r.error);
          });
        }}
      >
        {def?.requiereMotivo && (
          <label className="block text-sm">
            <span className="text-xs font-semibold text-noche-700">Motivo (obligatorio)</span>
            <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} className="mt-1 w-full rounded-xl border border-linea p-3 text-sm outline-none focus:border-petroleo-400" placeholder="Describe la justificación o la decisión tomada" />
          </label>
        )}
        {error && <p role="alert" className="mt-3 rounded-lg bg-rojo-50 px-3 py-2 text-xs text-rojo-600">{error}</p>}
        {demo && (
          <p className="mt-3 rounded-lg bg-dorado-100 px-3 py-2 text-xs text-dorado-600">
            Modo demostración: esta acción no se guarda. Al conectar Supabase queda en el historial permanente.
          </p>
        )}
      </DialogoConfirmacion>
    </div>
  );
}
