"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import clsx from "clsx";
import { Loader2, Pencil, Plus, TrendingDown, TrendingUp, X } from "lucide-react";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import { GraficoPrecioCocinas } from "@/components/dashboard/Graficos";
import { colorCocina, type Cocina } from "@/lib/cocinas";
import { guardarProducto } from "@/lib/acciones/suplidores";
import type { Precio, Producto } from "@/lib/datos-suplidores";
import type { Compra } from "@/lib/precios-comparacion";
import { ComparadorCocinas } from "./ComparadorCocinas";

const UNIDADES = ["lb", "kg", "galón", "litro", "unidad", "caja", "paquete", "saco", "docena", "fardo", "botella", "lata"];
const rd = (n: number) => `RD$${n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
const corta = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

type Edicion = { id: string | null; nombre: string; unidad: string; alias: string; activo: boolean };

type Props = { productos: Producto[]; precios: Precio[]; cocinas: Cocina[]; compras: Compra[]; hoy: string; umbral: number; puedeGestionar: boolean };

export function PanelPrecios({ productos, precios, cocinas, compras, hoy, umbral, puedeGestionar }: Props) {
  const [vista, setVista] = useState<"comparar" | "evolucion">("comparar");
  const [sel, setSel] = useState<string | null>(productos.find((p) => precios.some((x) => x.producto === p.nombre))?.nombre ?? productos[0]?.nombre ?? null);
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const cocina = (id: string) => cocinas.find((c) => c.id === id);

  const resumen = useMemo(() => productos.map((p) => {
    const ps = precios.filter((x) => x.producto === p.nombre);
    const ultimo = ps.at(-1) ?? null;
    const anteriores = ps.slice(0, -1);
    const prom = anteriores.length ? anteriores.reduce((a, x) => a + x.precio, 0) / anteriores.length : null;
    const min = ps.length ? ps.reduce((a, x) => (x.precio < a.precio ? x : a)) : null;
    const max = ps.length ? ps.reduce((a, x) => (x.precio > a.precio ? x : a)) : null;
    return { p, n: ps.length, ultimo, variacion: ultimo && prom ? (ultimo.precio / prom - 1) * 100 : null, min, max };
  }), [productos, precios]);

  const actual = productos.find((p) => p.nombre === sel) ?? null;
  const serie = useMemo(() => {
    if (!actual) return { datos: [], series: [] };
    const ps = precios.filter((x) => x.producto === actual.nombre);
    const ids = [...new Set(ps.map((x) => x.cocinaId))];
    const fechas = [...new Set(ps.map((x) => x.fecha))].sort();
    const datos = fechas.map((f) => {
      const fila: Record<string, number | string | null> = { fecha: corta(f) };
      for (const id of ids) {
        const del = ps.filter((x) => x.fecha === f && x.cocinaId === id);
        fila[id] = del.length ? del.reduce((a, x) => a + x.precio, 0) / del.length : null;
      }
      return fila;
    });
    // Color fijo por cocina (no por orden), para que no cambie al filtrar
    return { datos, series: ids.map((id) => ({ id, nombre: cocina(id)?.nombreCorto ?? "", color: colorCocina(cocina(id)?.codigo ?? "") })) };
  }, [actual, precios, cocinas]); // eslint-disable-line react-hooks/exhaustive-deps

  const guardar = () => edicion && iniciar(async () => {
    const r = await guardarProducto(edicion);
    if (!r.ok) { setError(r.error); return; }
    setEdicion(null);
  });

  return (
    <div className="space-y-5">
      <div className="flex w-fit gap-1 rounded-xl border border-linea bg-white p-1" role="group" aria-label="Vista de precios">
        {([["comparar", "Comparar cocinas"], ["evolucion", "Evolución por producto"]] as const).map(([v, t]) => (
          <button key={v} onClick={() => setVista(v)} aria-pressed={vista === v}
            className={clsx("rounded-lg px-3.5 py-1.5 text-sm font-medium", vista === v ? "bg-petroleo-600 text-white" : "text-noche-600 hover:bg-fondo")}>{t}</button>
        ))}
      </div>

      {edicion && (
        <Tarjeta titulo={edicion.id ? "Editar producto" : "Nuevo producto de referencia"}
          subtitulo="Une los renglones de facturas aprobadas que contengan el nombre o una de las otras formas y vengan en la misma unidad."
          accion={<button onClick={() => setEdicion(null)} className="rounded-lg p-1.5 text-suave hover:bg-fondo" aria-label="Cerrar"><X className="size-4" /></button>}>
          <div className="grid gap-3 sm:grid-cols-[1fr_160px]">
            <label className="block text-xs font-medium text-noche-600">Nombre
              <input value={edicion.nombre} onChange={(e) => setEdicion({ ...edicion, nombre: e.target.value })} placeholder="Arroz" className="mt-1 w-full rounded-xl border border-linea px-3 py-2 text-sm" />
            </label>
            <label className="block text-xs font-medium text-noche-600">Unidad
              <select value={edicion.unidad} onChange={(e) => setEdicion({ ...edicion, unidad: e.target.value })} className="mt-1 w-full rounded-xl border border-linea bg-white px-3 py-2 text-sm">
                {UNIDADES.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </label>
            <label className="block text-xs font-medium text-noche-600 sm:col-span-2">Otras formas en que aparece en las facturas (separadas por coma)
              <input value={edicion.alias} onChange={(e) => setEdicion({ ...edicion, alias: e.target.value })} placeholder="arroz selecto, arroz premium" className="mt-1 w-full rounded-xl border border-linea px-3 py-2 text-sm" />
            </label>
          </div>
          {error && <p className="mt-3 text-sm text-rojo-600">{error}</p>}
          <div className="mt-4 flex gap-2">
            <Boton onClick={guardar} disabled={ocupado || !edicion.nombre.trim()}>{ocupado && <Loader2 className="size-4 animate-spin" />} Guardar</Boton>
            <Boton variante="fantasma" onClick={() => setEdicion(null)}>Cancelar</Boton>
          </div>
        </Tarjeta>
      )}

      {vista === "comparar" && (
        <ComparadorCocinas compras={compras} productos={productos} cocinas={cocinas} hoy={hoy} umbral={umbral}
          onAgrupar={puedeGestionar ? (nombre, unidad) => { setError(null); setEdicion({ id: null, nombre, unidad, alias: "", activo: true }); window.scrollTo({ top: 0, behavior: "smooth" }); } : undefined} />
      )}

      {vista === "evolucion" && <div className="grid gap-5 xl:grid-cols-5">
        <Tarjeta className="xl:col-span-2" cuerpoClassName="p-0" titulo="Productos de referencia" subtitulo="Último precio aprobado y variación frente al promedio anterior."
          accion={puedeGestionar ? <Boton className="px-3 py-1.5 text-xs" onClick={() => { setError(null); setEdicion({ id: null, nombre: "", unidad: "lb", alias: "", activo: true }); }}><Plus className="size-3.5" /> Producto</Boton> : undefined}>
          {productos.length === 0 ? <p className="px-5 pb-6 pt-2 text-sm text-suave">Todavía no hay productos. Agregue los que quiere vigilar (arroz, aceite, pollo…).</p> : (
            <ul className="divide-y divide-linea border-t border-linea">
              {resumen.map(({ p, n, ultimo, variacion }) => (
                <li key={p.id}>
                  <div role="button" tabIndex={0} onClick={() => setSel(p.nombre)} onKeyDown={(e) => e.key === "Enter" && setSel(p.nombre)}
                    className={clsx("flex cursor-pointer items-center gap-3 px-4 py-3 text-sm", sel === p.nombre ? "bg-petroleo-50" : "hover:bg-fondo")}>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-noche-800">{p.nombre} <span className="text-xs font-normal text-suave">/ {p.unidad}</span></p>
                      <p className="truncate text-xs text-suave">{n ? `${n} precio(s) registrados` : "Sin precios aprobados todavía"}</p>
                    </div>
                    {ultimo && <span className="tabular-nums font-medium text-noche-800">{rd(ultimo.precio)}</span>}
                    {variacion !== null && (
                      <span className={clsx("inline-flex items-center gap-0.5 text-xs tabular-nums", variacion > 0 ? "text-coral-600" : "text-verde-600")}>
                        {variacion > 0 ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />}{variacion > 0 ? "+" : ""}{variacion.toFixed(1)} %
                      </span>
                    )}
                    {puedeGestionar && <button onClick={(e) => { e.stopPropagation(); setError(null); setEdicion({ id: p.id, nombre: p.nombre, unidad: p.unidad, alias: p.alias.join(", "), activo: p.activo }); }} className="rounded-lg p-1 text-suave hover:bg-white" aria-label={`Editar ${p.nombre}`}><Pencil className="size-3.5" /></button>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>

        <Tarjeta className="xl:col-span-3" titulo={actual ? `${actual.nombre} · precio por ${actual.unidad}` : "Evolución de precios"} subtitulo="Cada punto es una compra aprobada; un color por cocina.">
          {!actual || serie.datos.length === 0 ? <p className="py-12 text-center text-sm text-suave">Sin precios aprobados para mostrar.</p> : (
            <>
              <GraficoPrecioCocinas datos={serie.datos} series={serie.series} unidad={actual.unidad} />
              {(() => {
                const r = resumen.find((x) => x.p.id === actual.id);
                return r?.min && r.max ? (
                  <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                    <div className="rounded-xl bg-verde-50 p-3"><p className="text-xs text-verde-600">Más bajo</p><p className="font-medium text-noche-800">{rd(r.min.precio)} · {cocina(r.min.cocinaId)?.nombreCorto}</p><p className="text-xs text-suave">{r.min.proveedor ?? "Suplidor sin registrar"} · {corta(r.min.fecha)}</p></div>
                    <div className="rounded-xl bg-coral-50 p-3"><p className="text-xs text-coral-600">Más alto</p><p className="font-medium text-noche-800">{rd(r.max.precio)} · {cocina(r.max.cocinaId)?.nombreCorto}</p><p className="text-xs text-suave">{r.max.proveedor ?? "Suplidor sin registrar"} · {corta(r.max.fecha)}</p></div>
                  </div>
                ) : null;
              })()}
              <details className="mt-4 text-sm">
                <summary className="cursor-pointer text-petroleo-700">Ver tabla de precios</summary>
                <table className="mt-2 w-full text-sm">
                  <thead className="text-left text-[11px] uppercase tracking-wider text-suave"><tr><th className="py-1.5">Fecha</th><th>Cocina</th><th>Suplidor</th><th className="text-right">Precio</th></tr></thead>
                  <tbody className="divide-y divide-linea">
                    {precios.filter((x) => x.producto === actual.nombre).slice().reverse().map((x, i) => (
                      <tr key={i}><td className="py-1.5 tabular-nums">{corta(x.fecha)}</td><td>{cocina(x.cocinaId)?.nombreCorto}</td><td>{x.proveedor ?? "—"}</td><td className="text-right tabular-nums"><Link className="hover:underline" href={`/facturas/${x.facturaId}`}>{rd(x.precio)}</Link></td></tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </>
          )}
        </Tarjeta>
      </div>}
    </div>
  );
}
