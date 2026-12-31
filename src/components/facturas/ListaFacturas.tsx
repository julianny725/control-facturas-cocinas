"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import clsx from "clsx";
import { AlertTriangle, FileWarning, Loader2, RefreshCw, ScanText, Search } from "lucide-react";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import { InsigniaEstado } from "@/components/ui/Insignias";
import { ESTADO_DESDE_BD, type Cocina } from "@/lib/cocinas";
import { fmtFecha, fmtHora, fmtN, fmtRD2 } from "@/lib/formato";
import { leerPendientes, releerDocumento } from "@/lib/acciones/facturas";
import type { DocumentoSinFactura, FilaFactura } from "@/lib/tipos-facturas";

const GRUPOS = [
  { id: "revisar", etiqueta: "Por revisar", estados: ["pendiente_revision", "datos_incompletos", "documento_ilegible", "posible_duplicado", "rnc_no_coincide", "fuera_del_corte"] },
  { id: "incompletas", etiqueta: "Ilegibles o incompletas", estados: ["datos_incompletos", "documento_ilegible"] },
  { id: "aprobadas", etiqueta: "Aprobadas", estados: ["aprobada"] },
  { id: "rechazadas", etiqueta: "Rechazadas", estados: ["rechazada"] },
  { id: "todas", etiqueta: "Todas", estados: null },
] as const;

const fmtFechaCorta = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");

function Confianza({ valor }: { valor: number | null }) {
  if (valor === null) return <span className="text-suave">—</span>;
  const c = valor >= 85 ? "text-verde-600" : valor >= 60 ? "text-ambar-600" : "text-rojo-600";
  return <span className={clsx("tabular-nums font-medium", c)}>{Math.round(valor)} %</span>;
}

const ESTADO_LECTURA: Record<string, string> = { procesando: "Leyendo…", con_errores: "Error", omitido: "Omitido", ilegible: "Ilegible", procesado: "Leído" };

export function ListaFacturas({ filas, pendientes, cocinas, demo, iaLista, puedeProcesar }: {
  filas: FilaFactura[]; pendientes: DocumentoSinFactura[]; cocinas: Cocina[]; demo: boolean; iaLista: boolean; puedeProcesar: boolean;
}) {
  const [grupo, setGrupo] = useState<(typeof GRUPOS)[number]["id"]>("revisar");
  const [cocina, setCocina] = useState("");
  const router = useRouter();
  const [q, setQ] = useState("");
  const [mensaje, setMensaje] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [ocupado, iniciar] = useTransition();
  const [releyendo, setReleyendo] = useState<string | null>(null);
  const nombreCocina = (id: string) => cocinas.find((c) => c.id === id)?.nombreCorto ?? "";

  const conteo = useMemo(() => Object.fromEntries(GRUPOS.map((g) => [g.id, filas.filter((f) => !g.estados || (g.estados as readonly string[]).includes(f.estado)).length])), [filas]);

  const visibles = useMemo(() => {
    const g = GRUPOS.find((x) => x.id === grupo)!;
    const t = q.trim().toLowerCase();
    return filas.filter((f) =>
      (!g.estados || (g.estados as readonly string[]).includes(f.estado)) && (!cocina || f.cocinaId === cocina) &&
      (!t || [f.codigo, f.ncf, f.rnc, f.proveedor, f.encargado].some((v) => v?.toLowerCase().includes(t))));
  }, [filas, grupo, cocina, q]);

  const leer = () => iniciar(async () => {
    setMensaje(null);
    const r = await leerPendientes();
    if (!r.ok) { setMensaje({ tipo: "error", texto: r.error }); return; }
    const { leidas, errores } = r.datos;
    setMensaje(errores.length
      ? { tipo: "error", texto: `Se leyeron ${leidas} documento(s). Errores: ${errores.join(" · ")}` }
      : { tipo: "ok", texto: leidas ? `Se leyeron ${leidas} documento(s) y quedaron para revisión.` : "No había documentos pendientes de lectura." });
  });

  const releer = (id: string) => iniciar(async () => {
    setReleyendo(id); setMensaje(null);
    const r = await releerDocumento(id);
    setReleyendo(null);
    setMensaje(r.ok ? { tipo: "ok", texto: "Documento leído; ya aparece en la lista para revisión." } : { tipo: "error", texto: r.error });
  });

  const sinLeer = pendientes.filter((p) => !p.lectura || p.lectura.estado !== "procesando").length;

  return (
    <div className="space-y-5">
      {(pendientes.length > 0 || puedeProcesar) && (
        <Tarjeta titulo="Documentos sin leer" subtitulo={demo ? "En demostración no hay documentos reales en cola." : pendientes.length === 1 ? "1 documento recibido todavía no se ha leído." : `${fmtN(pendientes.length)} documentos recibidos todavía no se han leído.`}
          accion={puedeProcesar && !demo ? (
            <Boton onClick={leer} disabled={ocupado || !iaLista || sinLeer === 0} title={!iaLista ? "Falta configurar la clave de IA" : undefined}>
              {ocupado && !releyendo ? <Loader2 className="size-4 animate-spin" /> : <ScanText className="size-4" />} Leer pendientes
            </Boton>) : undefined}>
          {mensaje && (
            <p role="status" className={clsx("mb-3 rounded-xl px-3 py-2 text-sm", mensaje.tipo === "ok" ? "bg-verde-50 text-verde-600" : "bg-rojo-50 text-rojo-600")}>{mensaje.texto}</p>
          )}
          {pendientes.length === 0 ? <p className="text-sm text-suave">Todos los documentos recibidos ya fueron leídos.</p> : (
            <ul className="divide-y divide-linea rounded-xl border border-linea">
              {pendientes.slice(0, 30).map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                  <FileWarning className="size-4 shrink-0 text-ambar-500" />
                  <span className="min-w-0 flex-1 truncate font-medium text-noche-800">{p.nombre}</span>
                  <span className="text-xs text-suave">{nombreCocina(p.cocinaId)} · {p.encargado} · {fmtFecha(p.recibido)} {fmtHora(p.recibido)}</span>
                  {p.lectura && (
                    <span className={clsx("rounded-full px-2 py-0.5 text-[11px] font-medium", p.lectura.estado === "con_errores" ? "bg-rojo-50 text-rojo-600" : "bg-fondo text-suave")}
                      title={p.lectura.error ?? undefined}>
                      {ESTADO_LECTURA[p.lectura.estado] ?? p.lectura.estado} · intento {p.lectura.intento}
                    </span>
                  )}
                  {puedeProcesar && iaLista && p.lectura?.estado !== "procesando" && (
                    <Boton variante="fantasma" className="px-2 py-1 text-xs" onClick={() => releer(p.id)} disabled={ocupado}>
                      {releyendo === p.id ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />} Leer
                    </Boton>
                  )}
                  {p.lectura?.error && <p className="w-full pl-7 text-xs text-rojo-600">{p.lectura.error}</p>}
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>
      )}

      <Tarjeta cuerpoClassName="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-linea px-4 py-3">
          {GRUPOS.map((g) => (
            <button key={g.id} onClick={() => setGrupo(g.id)}
              className={clsx("rounded-full px-3 py-1.5 text-sm font-medium transition", grupo === g.id ? "bg-petroleo-600 text-white" : "text-noche-600 hover:bg-petroleo-50")}>
              {g.etiqueta} <span className={clsx("ml-1 tabular-nums", grupo === g.id ? "text-white/85" : "text-suave")}>{fmtN(conteo[g.id])}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2 border-b border-linea px-4 py-3 sm:flex-row">
          <label className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-suave" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por código, NCF, RNC, suplidor o encargado"
              className="w-full rounded-xl border border-linea bg-panel py-2 pl-9 pr-3 text-sm outline-none focus:border-petroleo-400" />
          </label>
          <select value={cocina} onChange={(e) => setCocina(e.target.value)} className="rounded-xl border border-linea bg-panel px-3 py-2 text-sm sm:w-56" aria-label="Cocina">
            <option value="">Todas las cocinas</option>
            {cocinas.map((c) => <option key={c.id} value={c.id}>{c.nombreCorto}</option>)}
          </select>
        </div>

        {visibles.length === 0 ? (
          <div className="grid place-items-center px-6 py-16 text-center text-sm text-suave">
            <AlertTriangle className="mb-2 size-6 text-petroleo-300" />
            {filas.length === 0 ? "Todavía no hay facturas leídas." : "Ninguna factura coincide con los filtros."}
          </div>
        ) : (
          <div className="fichas overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-fondo text-left text-[11px] uppercase tracking-wider text-suave">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Código</th>
                  <th className="px-3 py-2.5 font-semibold">Cocina</th>
                  <th className="px-3 py-2.5 font-semibold">Suplidor</th>
                  <th className="px-3 py-2.5 font-semibold">NCF</th>
                  <th className="px-3 py-2.5 font-semibold">Emisión</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Total</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Confianza</th>
                  <th className="px-4 py-2.5 font-semibold">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-linea">
                {visibles.slice(0, 300).map((f) => (
                  <tr key={f.id} onClick={(e) => { if (!(e.target as HTMLElement).closest("a") && !window.getSelection()?.toString()) router.push(`/facturas/${f.id}`); }} className="cursor-pointer hover:bg-petroleo-50/50">
                    <td data-l="Código" className="whitespace-nowrap px-4 py-2.5"><Link href={`/facturas/${f.id}`} className="font-mono text-[13px] font-semibold text-petroleo-700 hover:underline">{f.codigo}</Link></td>
                    <td data-l="Cocina" className="px-3 py-2.5 text-noche-700">{nombreCocina(f.cocinaId)}</td>
                    <td data-l="Suplidor" data-f="titulo" className="max-w-[220px] px-3 py-2.5">
                      <p className="truncate text-noche-800">{f.proveedor ?? <span className="text-suave">Sin leer</span>}</p>
                      <p className="font-mono text-[11px] text-suave">{f.rnc ?? "RNC —"}</p>
                    </td>
                    <td data-l="NCF" className="px-3 py-2.5 font-mono text-[12.5px] text-noche-700">{f.ncf ?? "—"}</td>
                    <td data-l="Emisión" className="px-3 py-2.5 tabular-nums text-noche-700">{fmtFechaCorta(f.emision)}</td>
                    <td data-l="Total" className="px-3 py-2.5 text-right tabular-nums font-medium text-noche-800">{f.total === null ? "—" : fmtRD2(f.total)}</td>
                    <td data-l="Confianza" className="px-3 py-2.5 text-right"><Confianza valor={f.confianza} /></td>
                    <td data-l="Estado" className="px-4 py-2.5"><InsigniaEstado estado={ESTADO_DESDE_BD[f.estado] ?? "Pendiente de revisión"} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visibles.length > 300 && <p className="px-4 py-3 text-xs text-suave">Se muestran 300 de {fmtN(visibles.length)}. Use la búsqueda o los filtros para acotar.</p>}
          </div>
        )}
      </Tarjeta>
    </div>
  );
}
