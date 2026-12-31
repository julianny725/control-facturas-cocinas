"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import clsx from "clsx";
import { ChevronRight, Download, Eye, FileText, Folder, FolderOpen, Image as ImageIcon, Printer, Search, X } from "lucide-react";
import type { Cocina } from "@/lib/cocinas";
import { fmtFecha, fmtHora, fmtRD } from "@/lib/formato";
import { fmtTamano } from "@/lib/archivos";
import { inicioSemana } from "@/lib/periodos";
import { enlaceDocumento, enlacesDocumentos } from "@/lib/acciones/recepcion";
import { imprimirImagenes } from "@/lib/impresion";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";

export type FilaArchivo = {
  id: string; nombre: string; tipo: string; tamano: number; cocinaId: string; recibido: string; fueraDePlazo: boolean; encargado: string; esCorreccion: boolean;
  factura: { codigo: string; estado: string; ncf: string | null; rnc: string | null; suplidor: string | null; total: number | null; emision: string | null; categoria: string | null } | null;
};

/** Notas de crédito e informes: tienen su propia pantalla o archivo. Sin cocina, es de las seis. */
export type ExtraArchivo = { id: string; carpeta: "notas" | "informes"; cocinaId: string | null; fecha: string; titulo: string; detalle: string; href: string; archivo: boolean };

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const CARPETAS = [
  { id: "aprobadas", t: "Facturas aprobadas", c: "text-verde-600" },
  { id: "observadas", t: "Facturas observadas", c: "text-coral-600" },
  { id: "pendientes", t: "Facturas pendientes", c: "text-ambar-600" },
  { id: "rechazadas", t: "Facturas rechazadas", c: "text-rojo-600" },
  { id: "originales", t: "Documentos originales", c: "text-petroleo-600" },
  { id: "notas", t: "Notas de crédito", c: "text-suave" },
  { id: "informes", t: "Informes", c: "text-suave" },
] as const;
type IdCarpeta = (typeof CARPETAS)[number]["id"];

const OBSERVADAS = ["rnc_no_coincide", "fuera_del_corte", "posible_duplicado"];
function carpetaDe(f: FilaArchivo): IdCarpeta {
  const e = f.factura?.estado;
  if (!e) return "pendientes";
  if (e === "aprobada") return "aprobadas";
  if (e === "rechazada") return "rechazadas";
  if (OBSERVADAS.includes(e)) return "observadas";
  return "pendientes";
}
const local = (iso: string) => new Date(new Date(iso).getTime() - 4 * 3600000);

type Ruta = { anio?: number; cocina?: string; mes?: number; semana?: number; carpeta?: IdCarpeta };

export function ArchivoDigital({ filas, extras, cocinas, demo }: { filas: FilaArchivo[]; extras: ExtraArchivo[]; cocinas: Cocina[]; demo: boolean }) {
  const [ruta, setRuta] = useState<Ruta>({});
  const [q, setQ] = useState("");
  const [visor, setVisor] = useState<{ url: string; tipo: string; nombre: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const cocina = (id: string) => cocinas.find((c) => c.id === id);

  const enriquecidas = useMemo(() => filas.map((f) => {
    const d = local(f.recibido);
    return { ...f, anio: d.getUTCFullYear(), mes: d.getUTCMonth(), semana: inicioSemana(new Date(f.recibido).getTime()), carpeta: carpetaDe(f) };
  }), [filas]);

  const otros = useMemo(() => extras.map((x) => {
    const d = local(x.fecha);
    return { ...x, anio: d.getUTCFullYear(), mes: d.getUTCMonth(), semana: inicioSemana(new Date(x.fecha).getTime()) };
  }), [extras]);
  const anios = [...new Set([...enriquecidas, ...otros].map((f) => f.anio))].sort((a, b) => b - a);

  const busqueda = q.trim().toLowerCase();
  const filtradas = enriquecidas.filter((f) => {
    if (busqueda) {
      const texto = [f.nombre, f.encargado, cocina(f.cocinaId)?.nombre, f.factura?.codigo, f.factura?.ncf, f.factura?.rnc, f.factura?.suplidor, f.factura?.categoria, f.factura?.total?.toFixed(2), f.factura?.emision].join(" ").toLowerCase();
      if (!texto.includes(busqueda)) return false;
    }
    if (ruta.anio !== undefined && f.anio !== ruta.anio) return false;
    if (ruta.cocina && f.cocinaId !== ruta.cocina) return false;
    if (ruta.mes !== undefined && f.mes !== ruta.mes) return false;
    if (ruta.semana !== undefined && f.semana !== ruta.semana) return false;
    if (ruta.carpeta && ruta.carpeta !== "originales" && f.carpeta !== ruta.carpeta) return false;
    return true;
  });

  const nivel = ruta.anio === undefined ? "anio" : !ruta.cocina ? "cocina" : ruta.mes === undefined ? "mes" : ruta.semana === undefined ? "semana" : !ruta.carpeta ? "carpeta" : "docs";
  const base = enriquecidas.filter((f) =>
    (ruta.anio === undefined || f.anio === ruta.anio) && (!ruta.cocina || f.cocinaId === ruta.cocina) &&
    (ruta.mes === undefined || f.mes === ruta.mes) && (ruta.semana === undefined || f.semana === ruta.semana));

  const baseOtros = otros.filter((x) =>
    (ruta.anio === undefined || x.anio === ruta.anio) && (!ruta.cocina || !x.cocinaId || x.cocinaId === ruta.cocina) &&
    (ruta.mes === undefined || x.mes === ruta.mes) && (ruta.semana === undefined || x.semana === ruta.semana));
  const todo = [...base, ...baseOtros];
  const enCarpeta = baseOtros.filter((x) => x.carpeta === ruta.carpeta);

  const etiquetaSemana = (s: number) => `Semana del ${fmtFecha(new Date(s).toISOString())}`;
  const migas = [
    { t: "Archivo general", r: {} as Ruta },
    ...(ruta.anio !== undefined ? [{ t: String(ruta.anio), r: { anio: ruta.anio } }] : []),
    ...(ruta.cocina ? [{ t: cocina(ruta.cocina)?.nombreCorto ?? "", r: { anio: ruta.anio, cocina: ruta.cocina } }] : []),
    ...(ruta.mes !== undefined ? [{ t: MESES[ruta.mes], r: { anio: ruta.anio, cocina: ruta.cocina, mes: ruta.mes } }] : []),
    ...(ruta.semana !== undefined ? [{ t: etiquetaSemana(ruta.semana), r: { ...ruta, carpeta: undefined } }] : []),
    ...(ruta.carpeta ? [{ t: CARPETAS.find((c) => c.id === ruta.carpeta)!.t, r: ruta }] : []),
  ];

  const ver = (id: string, descargar = false) => iniciar(async () => {
    if (demo) { setError("Modo demostración: no hay archivos reales que mostrar."); return; }
    const r = await enlaceDocumento(id, descargar);
    if (!r.ok) { setError(r.error); return; }
    if (descargar) window.location.href = r.datos.url; else setVisor(r.datos);
  });

  const imprimir = (lista: typeof filtradas, titulo: string) => iniciar(async () => {
    if (demo) { setError("Modo demostración: no hay archivos reales que imprimir."); return; }
    const r = await enlacesDocumentos(lista.map((f) => f.id));
    if (!r.ok) { setError(r.error); return; }
    const detalle = new Map(lista.map((f) => [f.id, f]));
    const ok = imprimirImagenes({
      titulo,
      subtitulo: migas.slice(1).map((m) => m.t).join(" · ") || "Archivo general",
      documentos: r.datos.map((d) => {
        const f = detalle.get(d.id)!;
        return { ...d, detalle: [cocina(f.cocinaId)?.nombreCorto, f.factura?.ncf, f.factura?.total != null ? fmtRD(f.factura.total) : null, `Recibido ${fmtFecha(f.recibido)}`].filter(Boolean).join(" · ") };
      }),
    });
    if (!ok) setError("El navegador bloqueó la ventana de impresión. Permita ventanas emergentes para este sitio.");
  });

  const Carpeta = ({ t, n, onClick, color }: { t: string; n: number; onClick: () => void; color?: string }) => (
    <button onClick={onClick} className="group flex items-center gap-3 rounded-2xl border border-linea bg-panel p-4 text-left transition hover:border-petroleo-200 hover:shadow-sm">
      <Folder className={clsx("size-8 shrink-0 group-hover:hidden", color ?? "text-dorado-500")} />
      <FolderOpen className={clsx("hidden size-8 shrink-0 group-hover:block", color ?? "text-dorado-500")} />
      <span className="min-w-0"><span className="block truncate text-sm font-semibold text-noche-800">{t}</span><span className="text-xs text-suave">{n} {n === 1 ? "elemento" : "elementos"}</span></span>
    </button>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-linea bg-panel p-4">
        <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border border-linea bg-fondo px-3">
          <Search className="size-4 text-suave" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por RNC, NCF, suplidor, importe, fecha, encargado, número de factura o categoría" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
        </label>
        {q && <Boton variante="fantasma" onClick={() => setQ("")}><X className="size-4" /> Limpiar</Boton>}
      </div>

      {error && <p role="alert" className="flex justify-between rounded-xl bg-rojo-50 px-4 py-2.5 text-sm text-rojo-600">{error}<button onClick={() => setError(null)}><X className="size-4" /></button></p>}

      {!busqueda && (
        <nav className="flex flex-wrap items-center gap-1 text-sm" aria-label="Ruta del archivo">
          {migas.map((m, i) => (
            <span key={i} className="flex items-center gap-1">
              {i > 0 && <ChevronRight className="size-3.5 text-suave" />}
              <button onClick={() => setRuta(m.r)} className={clsx("rounded-lg px-2 py-1", i === migas.length - 1 ? "font-semibold text-noche-800" : "text-petroleo-700 hover:bg-petroleo-50")}>{m.t}</button>
            </span>
          ))}
        </nav>
      )}

      {!busqueda && nivel !== "docs" && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {nivel === "anio" && (anios.length ? anios.map((a) => <Carpeta key={a} t={String(a)} n={todo.filter((f) => f.anio === a).length} onClick={() => setRuta({ anio: a })} />)
            : <p className="col-span-full rounded-2xl bg-panel p-10 text-center text-sm text-suave">El archivo está vacío. Los documentos aparecerán aquí automáticamente cuando los encargados los envíen.</p>)}
          {nivel === "cocina" && cocinas.map((c) => <Carpeta key={c.id} t={c.nombre} n={todo.filter((f) => !f.cocinaId || f.cocinaId === c.id).length} onClick={() => setRuta({ ...ruta, cocina: c.id })} />)}
          {nivel === "mes" && [...new Set(todo.map((f) => f.mes))].sort((a, b) => b - a).map((m) => <Carpeta key={m} t={MESES[m]} n={todo.filter((f) => f.mes === m).length} onClick={() => setRuta({ ...ruta, mes: m })} />)}
          {nivel === "semana" && [...new Set(todo.map((f) => f.semana))].sort((a, b) => b - a).map((s) => <Carpeta key={s} t={etiquetaSemana(s)} n={todo.filter((f) => f.semana === s).length} onClick={() => setRuta({ ...ruta, semana: s })} />)}
          {nivel === "carpeta" && CARPETAS.map((c) => (
            <Carpeta key={c.id} t={c.t} color={c.c} onClick={() => setRuta({ ...ruta, carpeta: c.id })}
              n={c.id === "originales" ? base.length : c.id === "notas" || c.id === "informes" ? baseOtros.filter((x) => x.carpeta === c.id).length : base.filter((f) => f.carpeta === c.id).length} />
          ))}
        </div>
      )}

      {!busqueda && (ruta.carpeta === "notas" || ruta.carpeta === "informes") && (
        <Tarjeta titulo={CARPETAS.find((c) => c.id === ruta.carpeta)!.t} subtitulo={ruta.carpeta === "notas" ? "Notas registradas en esta semana." : "Informes de esta semana. Se crean al cerrar la semana o desde Expedientes semanales."}>
          {enCarpeta.length === 0 ? <p className="py-8 text-center text-sm text-suave">No hay nada en esta carpeta.</p> : (
            <ul className="divide-y divide-linea">
              {enCarpeta.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <span><span className="block font-medium text-noche-800">{x.titulo}</span><span className="text-xs text-suave">{x.detalle}</span></span>
                  {x.archivo
                    ? <a href={x.href} className="inline-flex items-center gap-1.5 text-sm font-semibold text-petroleo-700 hover:underline"><Download className="size-4" /> Descargar</a>
                    : <Link href={x.href} className="inline-flex items-center gap-1.5 text-sm font-semibold text-petroleo-700 hover:underline"><Eye className="size-4" /> Abrir</Link>}
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>
      )}

      {(busqueda || (nivel === "docs" && ruta.carpeta !== "notas" && ruta.carpeta !== "informes")) && (
        <Tarjeta
          titulo={busqueda ? `Resultados de “${q}”` : CARPETAS.find((c) => c.id === ruta.carpeta)?.t}
          subtitulo={`${filtradas.length} ${filtradas.length === 1 ? "documento" : "documentos"}`}
          accion={filtradas.length > 0 && <Boton variante="secundario" disabled={pendiente} onClick={() => imprimir(filtradas, busqueda ? "Resultados de búsqueda" : CARPETAS.find((c) => c.id === ruta.carpeta)!.t)}><Printer className="size-4" /> Imprimir todo</Boton>}
          cuerpoClassName="p-0 pt-3"
        >
          <div className="scroll-fino fichas overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-fondo text-[11px] uppercase tracking-[0.12em] text-suave">
                <tr>{["Documento", "Cocina / encargado", "Recibido", "Factura", "Suplidor / NCF", "Total", ""].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-linea">
                {filtradas.slice(0, 300).map((f) => (
                  <tr key={f.id} className="hover:bg-petroleo-50/40">
                    <td data-f="titulo" className="px-4 py-3">
                      <span className="flex items-center gap-2">
                        {f.tipo === "application/pdf" ? <FileText className="size-4 text-petroleo-600" /> : <ImageIcon className="size-4 text-petroleo-600" />}
                        <span className="max-w-56 truncate font-medium">{f.nombre}</span>
                      </span>
                      <span className="text-xs text-suave">{fmtTamano(f.tamano)}{f.esCorreccion && " · corrección"}{f.fueraDePlazo && <span className="text-coral-600"> · fuera de plazo</span>}</span>
                    </td>
                    <td data-l="Cocina / encargado" className="px-4 py-3"><p>{cocina(f.cocinaId)?.nombreCorto}</p><p className="text-xs text-suave">{f.encargado}</p></td>
                    <td data-l="Recibido" className="num px-4 py-3 text-xs text-suave">{fmtFecha(f.recibido)} · {fmtHora(f.recibido)}</td>
                    <td data-l="Factura" className="px-4 py-3 font-mono text-xs">{f.factura?.codigo ?? <span className="font-sans text-suave">Sin procesar</span>}</td>
                    <td data-l="Suplidor / NCF" className="px-4 py-3 text-xs"><p>{f.factura?.suplidor ?? "—"}</p><p className="text-suave">{f.factura?.ncf ?? ""}</p></td>
                    <td data-l="Total" className="num px-4 py-3">{f.factura?.total != null ? fmtRD(f.factura.total) : "—"}</td>
                    <td data-f="acciones" className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <button title="Ver" aria-label={`Ver ${f.nombre}`} onClick={() => ver(f.id)} className="inline-flex items-center justify-center gap-2 rounded-xl px-2.5 text-[13px] font-medium text-noche-700 transition hover:bg-petroleo-50 hover:text-petroleo-700 active:scale-[0.97] disabled:opacity-40"><Eye className="size-[18px] text-petroleo-600" /><span className="solo-ficha">Ver</span></button>
                        <button title="Descargar" aria-label={`Descargar ${f.nombre}`} onClick={() => ver(f.id, true)} className="inline-flex items-center justify-center gap-2 rounded-xl px-2.5 text-[13px] font-medium text-noche-700 transition hover:bg-petroleo-50 hover:text-petroleo-700 active:scale-[0.97] disabled:opacity-40"><Download className="size-[18px] text-petroleo-600" /><span className="solo-ficha">Descargar</span></button>
                        <button title="Imprimir" aria-label={`Imprimir ${f.nombre}`} onClick={() => imprimir([f], f.factura?.codigo ?? f.nombre)} className="inline-flex items-center justify-center gap-2 rounded-xl px-2.5 text-[13px] font-medium text-noche-700 transition hover:bg-petroleo-50 hover:text-petroleo-700 active:scale-[0.97] disabled:opacity-40"><Printer className="size-[18px] text-petroleo-600" /><span className="solo-ficha">Imprimir</span></button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filtradas.length === 0 && <tr><td colSpan={7} className="px-4 py-12 text-center text-suave">No hay documentos.</td></tr>}
              </tbody>
            </table>
          </div>
          {filtradas.length > 300 && <p className="border-t border-linea px-4 py-2.5 text-xs text-suave">Se muestran 300 de {filtradas.length}. Afine la búsqueda para ver el resto.</p>}
        </Tarjeta>
      )}

      {visor && (
        <div className="fixed inset-0 z-50 flex flex-col bg-noche-900/95" role="dialog" aria-label={visor.nombre}>
          <div className="flex items-center justify-between gap-3 p-3 text-white">
            <p className="truncate text-sm">{visor.nombre}</p>
            <button onClick={() => setVisor(null)} className="grid size-10 place-items-center rounded-xl bg-white/10" aria-label="Cerrar"><X className="size-5" /></button>
          </div>
          {visor.tipo === "application/pdf"
            ? <iframe src={visor.url} className="flex-1 bg-panel" title={visor.nombre} />
            // eslint-disable-next-line @next/next/no-img-element
            : <img src={visor.url} alt={visor.nombre} className="min-h-0 flex-1 object-contain p-4" />}
        </div>
      )}
    </div>
  );
}
