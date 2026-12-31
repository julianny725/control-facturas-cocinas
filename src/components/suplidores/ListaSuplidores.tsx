"use client";

import { Fragment, useMemo, useState, useTransition } from "react";
import clsx from "clsx";
import { CircleAlert, Loader2, Pencil, Plus, Search, X } from "lucide-react";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import type { Cocina } from "@/lib/cocinas";
import { fmtN, fmtRD } from "@/lib/formato";
import { guardarSuplidor } from "@/lib/acciones/suplidores";
import type { FilaSuplidor } from "@/lib/datos-suplidores";
import { DetalleCalificacion, NotaSuplidor } from "./CalificacionSuplidor";

/** Dígito verificador de la DGII: solo detecta errores de escritura, no confirma que el RNC exista. */
function digitoValido(rnc: string) {
  if (/^\d{9}$/.test(rnc)) {
    const p = [7, 9, 8, 6, 5, 4, 3, 2];
    const m = p.reduce((a, w, i) => a + w * Number(rnc[i]), 0) % 11;
    return (m === 0 ? 2 : m === 1 ? 1 : 11 - m) === Number(rnc[8]);
  }
  if (/^\d{11}$/.test(rnc)) {
    let s = 0;
    for (let i = 0; i < 10; i++) { const x = Number(rnc[i]) * (i % 2 === 0 ? 1 : 2); s += Math.floor(x / 10) + (x % 10); }
    return (10 - (s % 10)) % 10 === Number(rnc[10]);
  }
  return false;
}
const fmtFechaCorta = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");

type Edicion = { id: string | null; nombre_comercial: string; razon_social: string; rnc: string; telefono: string; contacto: string; notas: string };

export function ListaSuplidores({ inicial, filas, cocinas, puedeGestionar }: { inicial: string; filas: FilaSuplidor[]; cocinas: Cocina[]; puedeGestionar: boolean }) {
  const [q, setQ] = useState(inicial);
  const [soloSinRegistrar, setSoloSinRegistrar] = useState(false);
  const [orden, setOrden] = useState<"compras" | "mejor" | "peor">("compras");
  const [abierta, setAbierta] = useState<string | null>(null);
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const corto = (id: string) => cocinas.find((c) => c.id === id)?.nombreCorto ?? "";
  const sinRegistrar = filas.filter((f) => !f.proveedorId).length;

  const visibles = useMemo(() => {
    const t = q.trim().toLowerCase();
    const l = filas.filter((f) => (!soloSinRegistrar || !f.proveedorId) && (!t || [f.nombre, f.razonSocial, f.rnc].some((v) => v?.toLowerCase().includes(t))));
    if (orden === "compras") return l;
    const nota = (f: FilaSuplidor) => f.calificacion?.nota ?? null; // los que no tienen nota van al final
    return [...l].sort((a, b) => Number(nota(a) === null) - Number(nota(b) === null) || ((nota(a) ?? 0) - (nota(b) ?? 0)) * (orden === "mejor" ? -1 : 1));
  }, [filas, q, soloSinRegistrar, orden]);

  const abrir = (f?: FilaSuplidor) => {
    setError(null);
    setEdicion({ id: f?.proveedorId ?? null, nombre_comercial: f?.nombre ?? "", razon_social: f?.razonSocial ?? "", rnc: f?.rnc ?? "", telefono: f?.telefono ?? "", contacto: f?.contacto ?? "", notas: f?.notas ?? "" });
  };
  const guardar = () => edicion && iniciar(async () => {
    const r = await guardarSuplidor(edicion);
    if (!r.ok) { setError(r.error); return; }
    setEdicion(null);
  });
  const rncLimpio = edicion?.rnc.replace(/\D/g, "") ?? "";

  return (
    <div className="space-y-5">
      {edicion && (
        <Tarjeta titulo={edicion.id ? "Editar suplidor" : "Registrar suplidor"} subtitulo="Al registrarlo, sus facturas se enlazan por RNC."
          accion={<button onClick={() => setEdicion(null)} className="rounded-lg p-1.5 text-suave hover:bg-fondo" aria-label="Cerrar"><X className="size-4" /></button>}>
          <div className="grid gap-3 sm:grid-cols-2">
            {([["nombre_comercial", "Nombre comercial"], ["razon_social", "Razón social"], ["rnc", "RNC o cédula"], ["telefono", "Teléfono"], ["contacto", "Persona de contacto"], ["notas", "Notas"]] as const).map(([k, etiqueta]) => (
              <label key={k} className="block text-xs font-medium text-noche-600">{etiqueta}
                <input value={edicion[k]} onChange={(e) => setEdicion({ ...edicion, [k]: e.target.value })}
                  className={clsx("mt-1 w-full rounded-xl border border-linea px-3 py-2 text-sm text-noche-800 outline-none focus:border-petroleo-400", k === "rnc" && "font-mono")} />
              </label>
            ))}
          </div>
          {rncLimpio.length > 0 && !digitoValido(rncLimpio) && (
            <p className="mt-3 flex items-center gap-2 text-xs text-ambar-600"><CircleAlert className="size-4" /> Este RNC no cumple el dígito verificador de la DGII. Revise que esté bien escrito.</p>
          )}
          {error && <p className="mt-3 text-sm text-rojo-600">{error}</p>}
          <div className="mt-4 flex gap-2">
            <Boton onClick={guardar} disabled={ocupado || !edicion.nombre_comercial.trim()}>{ocupado && <Loader2 className="size-4 animate-spin" />} Guardar</Boton>
            <Boton variante="fantasma" onClick={() => setEdicion(null)}>Cancelar</Boton>
          </div>
        </Tarjeta>
      )}

      <Tarjeta cuerpoClassName="p-0" titulo="Suplidores" subtitulo={`${fmtN(filas.length)} suplidores con facturas o registrados · ${fmtN(sinRegistrar)} sin registrar`}
        accion={puedeGestionar ? <Boton onClick={() => abrir()}><Plus className="size-4" /> Nuevo suplidor</Boton> : undefined}>
        <div className="flex flex-col gap-2 border-y border-linea px-4 py-3 sm:flex-row sm:items-center">
          <label className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-suave" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, razón social o RNC" className="w-full rounded-xl border border-linea py-2 pl-9 pr-3 text-sm outline-none focus:border-petroleo-400" />
          </label>
          <select value={orden} onChange={(e) => setOrden(e.target.value as typeof orden)} aria-label="Ordenar suplidores" className="rounded-xl border border-linea bg-panel py-2 pl-3 text-sm text-noche-700">
            <option value="compras">Los de más compras primero</option>
            <option value="mejor">Mejor nota primero</option>
            <option value="peor">Peor nota primero</option>
          </select>
          <label className="flex items-center gap-2 text-sm text-noche-700"><input type="checkbox" checked={soloSinRegistrar} onChange={(e) => setSoloSinRegistrar(e.target.checked)} className="size-4 accent-petroleo-600" /> Solo sin registrar</label>
        </div>
        {visibles.length === 0 ? <p className="px-6 py-14 text-center text-sm text-suave">{filas.length === 0 ? "Todavía no hay suplidores: aparecerán al leer las primeras facturas." : "Ningún suplidor coincide con la búsqueda."}</p> : (
          <div className="fichas overflow-x-auto">
            <table className="w-full min-w-[980px] text-sm">
              <thead className="bg-fondo text-left text-[11px] uppercase tracking-wider text-suave">
                <tr><th className="px-4 py-2.5">Suplidor</th><th className="px-3 py-2.5">Nota</th><th className="px-3 py-2.5">RNC</th><th className="px-3 py-2.5 text-right">Facturas</th><th className="px-3 py-2.5 text-right">Aprobado</th><th className="px-3 py-2.5 text-right">En revisión</th><th className="px-3 py-2.5">Cocinas</th><th className="px-3 py-2.5">Última</th><th className="px-4 py-2.5" /></tr>
              </thead>
              <tbody className="divide-y divide-linea">
                {visibles.map((f) => (
                  <Fragment key={f.clave}>
                  <tr className="hover:bg-petroleo-50/50">
                    <td data-f="titulo" className="max-w-[220px] px-4 py-2.5">
                      <p className="truncate font-medium text-noche-800">{f.nombre}</p>
                      <p className="truncate text-xs text-suave">{f.proveedorId ? (f.razonSocial ?? "Registrado") : <span className="text-ambar-600">Sin registrar</span>}</p>
                    </td>
                    <td data-l="Nota" className="px-3 py-2.5"><NotaSuplidor c={f.calificacion} nombre={f.nombre} abierta={abierta === f.clave} alternar={() => setAbierta(abierta === f.clave ? null : f.clave)} idDetalle={`nota-${f.clave}`} /></td>
                    <td data-l="RNC" className="px-3 py-2.5 font-mono text-[12.5px] text-noche-700">{f.rnc ?? "—"}{f.rnc && !digitoValido(f.rnc) && <span className="ml-1 text-ambar-600" title="No cumple el dígito verificador">⚠</span>}</td>
                    <td data-l="Facturas" className="px-3 py-2.5 text-right tabular-nums">{fmtN(f.facturas)}{f.observadas > 0 && <span className="ml-1 text-xs text-rojo-600" title="Con hallazgos graves">({f.observadas})</span>}</td>
                    <td data-l="Aprobado" className="px-3 py-2.5 text-right tabular-nums font-medium text-noche-800">{fmtRD(f.aprobado)}</td>
                    <td data-l="En revisión" className="px-3 py-2.5 text-right tabular-nums text-noche-600">{fmtRD(f.enRevision)}</td>
                    <td data-l="Cocinas" className="px-3 py-2.5 text-xs text-noche-700">{f.cocinas.map(corto).join(", ") || "—"}</td>
                    <td data-l="Última" className="px-3 py-2.5 tabular-nums text-noche-700">{fmtFechaCorta(f.ultima)}</td>
                    <td data-f="acciones" className="px-4 py-2.5 text-right">{puedeGestionar && (
                      <Boton variante={f.proveedorId ? "fantasma" : "secundario"} className="px-2.5 py-1 text-xs" onClick={() => abrir(f)}>
                        {f.proveedorId ? <><Pencil className="size-3.5" /> Editar</> : <><Plus className="size-3.5" /> Registrar</>}
                      </Boton>)}</td>
                  </tr>
                  {abierta === f.clave && f.calificacion && (
                    <tr id={`nota-${f.clave}`}><td colSpan={9} className="bg-fondo/60 p-4"><DetalleCalificacion c={f.calificacion} /></td></tr>
                  )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="border-t border-linea px-5 py-3 text-xs text-suave">
          La nota va de 0 a 100 y usa las facturas revisadas de los últimos 6 meses. Toque una nota para ver por qué. No se le cuenta al suplidor el mismo archivo enviado dos veces ni las facturas que el encargado mandó tarde.
        </p>
      </Tarjeta>
    </div>
  );
}
