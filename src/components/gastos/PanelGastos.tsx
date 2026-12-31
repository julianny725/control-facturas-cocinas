"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import clsx from "clsx";
import { ArrowDown, ArrowUp, FileSpreadsheet, FileText, Loader2, Plus } from "lucide-react";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import { GraficoCategorias, GraficoCocinas, GraficoComposicion, GraficoEvolucion } from "@/components/dashboard/Graficos";
import type { Cocina } from "@/lib/cocinas";
import { fmtN, fmtRD } from "@/lib/formato";
import { agrupar, construirMovimientos, filtrar, productos, semanaDe, sumar, type FacturaGasto, type Filtros, type NotaGasto } from "@/lib/gastos-calculo";
import { crearCategoria, editarCategoria, moverCategoria } from "@/lib/acciones/gastos";

type Categoria = { id: string; nombre: string; orden: number; activa: boolean };
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const COLOR = { aprobado: "#2e9e6b", pendiente: "#e0a325", observado: "#ef7a5f" };

function sumarDias(f: string, d: number) { const x = new Date(`${f}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); }
function presets(hoy: string) {
  const [a, m] = hoy.split("-").map(Number);
  const lunes = semanaDe(hoy);
  const ini = (y: number, mm: number) => `${y}-${String(mm).padStart(2, "0")}-01`;
  const finMes = (y: number, mm: number) => sumarDias(mm === 12 ? ini(y + 1, 1) : ini(y, mm + 1), -1);
  const mAnt = m === 1 ? [a - 1, 12] : [a, m - 1];
  const q = Math.floor((m - 1) / 3) * 3 + 1;
  return [
    { clave: "semana", etiqueta: "Esta semana", desde: lunes, hasta: sumarDias(lunes, 6) },
    { clave: "mes", etiqueta: "Este mes", desde: ini(a, m), hasta: finMes(a, m) },
    { clave: "mes-anterior", etiqueta: "Mes anterior", desde: ini(mAnt[0], mAnt[1]), hasta: finMes(mAnt[0], mAnt[1]) },
    { clave: "trimestre", etiqueta: "Trimestre", desde: ini(a, q), hasta: finMes(a, q + 2) },
    { clave: "anio", etiqueta: "Este año", desde: `${a}-01-01`, hasta: `${a}-12-31` },
    { clave: "12m", etiqueta: "Últimos 12 meses", desde: sumarDias(hoy, -365), hasta: hoy },
  ];
}

export function PanelGastos({ cocinas, facturas, notas, categorias, puedeCategorias, hoy }: {
  cocinas: Cocina[]; facturas: FacturaGasto[]; notas: NotaGasto[]; categorias: Categoria[]; puedeCategorias: boolean; hoy: string;
}) {
  const ps = useMemo(() => presets(hoy), [hoy]);
  const [f, setF] = useState<Filtros>({ desde: ps[1].desde, hasta: ps[1].hasta, cocinas: [], categoria: "", proveedor: "" });
  const [escala, setEscala] = useState<"semana" | "mes">("semana");
  const base = useMemo(() => construirMovimientos(facturas, notas), [facturas, notas]);
  const movs = useMemo(() => filtrar(base.movs, f), [base, f]);
  const excl = useMemo(() => filtrar(base.excluidas, f), [base, f]);
  const total = useMemo(() => sumar(movs), [movs]);
  const cocina = (id: string) => cocinas.find((c) => c.id === id);

  const porCocina = useMemo(() => {
    const g = new Map(agrupar(movs, (m) => m.cocinaId).map((x) => [x.clave, x]));
    return cocinas.filter((c) => !f.cocinas.length || f.cocinas.includes(c.id)).map((c) => ({ id: c.id, cocina: c.nombreCorto, ...(g.get(c.id) ?? sumar([])) }));
  }, [movs, cocinas, f.cocinas]);
  const porCategoria = useMemo(() => agrupar(movs, (m) => m.categoria).sort((a, b) => b.neto + b.pendiente + b.observado - (a.neto + a.pendiente + a.observado)), [movs]);
  const porSuplidor = useMemo(() => agrupar(movs, (m) => m.proveedor).sort((a, b) => b.neto + b.pendiente + b.observado - (a.neto + a.pendiente + a.observado)), [movs]);
  const prods = useMemo(() => productos(facturas, f), [facturas, f]);
  const evolucion = useMemo(() => {
    const clave = (fecha: string) => (escala === "semana" ? semanaDe(fecha) : fecha.slice(0, 7));
    const etiqueta = (k: string) => (escala === "semana" ? `${k.slice(8, 10)} ${MESES[Number(k.slice(5, 7)) - 1]}` : `${MESES[Number(k.slice(5, 7)) - 1]} ${k.slice(2, 4)}`);
    const claves = [...new Set(movs.map((m) => clave(m.fecha)))].sort();
    return claves.map((k) => {
      const fila: Record<string, number | string> = { periodo: etiqueta(k) };
      for (const c of cocinas) fila[c.id] = sumar(movs.filter((m) => m.cocinaId === c.id && clave(m.fecha) === k && (m.estado === "aprobado" || m.estado === "credito"))).neto;
      return fila;
    });
  }, [movs, cocinas, escala]);
  const series = cocinas.filter((c) => !f.cocinas.length || f.cocinas.includes(c.id)).map((c) => ({ id: c.id, nombre: c.nombreCorto, color: c.color }));

  const preset = ps.find((p) => p.desde === f.desde && p.hasta === f.hasta)?.clave ?? "personalizado";
  const consulta = new URLSearchParams({ desde: f.desde, hasta: f.hasta, ...(f.cocinas.length ? { cocinas: f.cocinas.join(",") } : {}), ...(f.categoria ? { categoria: f.categoria } : {}), ...(f.proveedor ? { proveedor: f.proveedor } : {}) }).toString();
  const sel = "rounded-xl border border-linea bg-panel px-3 py-2 text-sm text-noche-800 outline-none focus:border-petroleo-400";
  const sinDatos = !movs.length;

  return (
    <div className="space-y-6">
      <div className="space-y-3 rounded-2xl border border-linea bg-panel p-4">
        <div className="flex flex-wrap items-center gap-2">
          {ps.map((p) => (
            <button key={p.clave} type="button" onClick={() => setF({ ...f, desde: p.desde, hasta: p.hasta })}
              className={clsx("rounded-full px-3 py-1.5 text-xs", preset === p.clave ? "bg-petroleo-600 text-white" : "border border-linea text-noche-700 hover:bg-petroleo-50")}>{p.etiqueta}</button>
          ))}
          <label className="flex items-center gap-1.5 text-xs text-suave">Desde<input type="date" className={sel} value={f.desde} onChange={(e) => e.target.value && setF({ ...f, desde: e.target.value })} /></label>
          <label className="flex items-center gap-1.5 text-xs text-suave">Hasta<input type="date" className={sel} value={f.hasta} onChange={(e) => e.target.value && setF({ ...f, hasta: e.target.value })} /></label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {cocinas.map((c) => {
            const activa = f.cocinas.includes(c.id);
            return (
              <button key={c.id} type="button" aria-pressed={activa} onClick={() => setF({ ...f, cocinas: activa ? f.cocinas.filter((x) => x !== c.id) : [...f.cocinas, c.id] })}
                className={clsx("flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs", activa ? "border-petroleo-500 bg-petroleo-50 text-petroleo-800" : "border-linea text-noche-700 hover:bg-fondo")}>
                <span className="size-2 rounded-full" style={{ background: c.color }} />{c.nombreCorto}
              </button>
            );
          })}
          <select aria-label="Categoría" className={sel} value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })}>
            <option value="">Todas las categorías</option>
            {categorias.map((c) => <option key={c.id} value={c.nombre}>{c.nombre}</option>)}
            <option value="Sin clasificar">Sin clasificar</option>
          </select>
          <input aria-label="Suplidor" placeholder="Suplidor…" className={clsx(sel, "w-44")} value={f.proveedor} onChange={(e) => setF({ ...f, proveedor: e.target.value })} />
          <div className="ml-auto flex gap-2">
            <a href={`/api/reportes/gastos?formato=xlsx&${consulta}`} className="inline-flex items-center gap-2 rounded-xl border border-linea bg-panel px-3 py-2 text-sm text-noche-700 hover:bg-petroleo-50"><FileSpreadsheet className="size-4 text-verde-600" />Excel</a>
            <a href={`/api/reportes/gastos?formato=pdf&${consulta}`} className="inline-flex items-center gap-2 rounded-xl border border-linea bg-panel px-3 py-2 text-sm text-noche-700 hover:bg-petroleo-50"><FileText className="size-4 text-rojo-600" />PDF</a>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[
          { t: "Gasto aprobado neto", v: fmtRD(total.neto), d: `${fmtRD(total.aprobado)} aprobado − ${fmtRD(total.creditos)} en créditos`, c: "text-verde-600" },
          { t: "Pendiente de revisión", v: fmtRD(total.pendiente), d: "Leído automáticamente · aún no es gasto aprobado", c: "text-ambar-600" },
          { t: "Observado", v: fmtRD(total.observado), d: "RNC, corte, ilegible o incompleto", c: "text-coral-600" },
          { t: "Facturas", v: fmtN(total.facturas), d: "Distintas, sin duplicados ni rechazadas", c: "text-noche-800" },
          { t: "No sumadas", v: fmtN(excl.length), d: `${excl.filter((x) => x.motivo === "posible_duplicado").length} posibles duplicados · ${excl.filter((x) => x.motivo === "rechazada").length} rechazadas`, c: "text-noche-800" },
        ].map((k) => (
          <div key={k.t} className="rounded-2xl border border-linea bg-panel p-4">
            <p className="text-[11px] uppercase tracking-wider text-suave">{k.t}</p>
            <p className={clsx("num mt-1 font-display text-2xl font-semibold", k.c)}>{k.v}</p>
            <p className="mt-0.5 text-xs text-suave">{k.d}</p>
          </div>
        ))}
      </div>

      {sinDatos ? (
        <div className="rounded-2xl border border-dashed border-linea bg-panel px-6 py-14 text-center text-sm text-suave">
          No hay facturas en este período con estos filtros. Las cifras aparecen en cuanto se reciban y lean facturas.
        </div>
      ) : (
        <>
          <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
            <Tarjeta titulo="Gastos por cocina" subtitulo="Aprobado neto, pendiente y observado">
              <GraficoCocinas datos={porCocina.map((c) => ({ cocina: c.cocina, Aprobado: c.neto, Pendiente: c.pendiente, Observado: c.observado }))} />
            </Tarjeta>
            <Tarjeta titulo="Composición del gasto" subtitulo="Qué parte ya está aprobada">
              <GraficoComposicion datos={[{ nombre: "Aprobado neto", valor: Math.max(0, total.neto), color: COLOR.aprobado }, { nombre: "Pendiente", valor: total.pendiente, color: COLOR.pendiente }, { nombre: "Observado", valor: total.observado, color: COLOR.observado }]} />
            </Tarjeta>
          </div>

          <Tarjeta titulo="Comparación de las cocinas en el tiempo" subtitulo="Gasto aprobado neto por cocina"
            accion={<div className="flex rounded-xl border border-linea p-0.5 text-xs">{(["semana", "mes"] as const).map((e) => <button key={e} type="button" onClick={() => setEscala(e)} className={clsx("rounded-lg px-3 py-1", escala === e ? "bg-petroleo-600 text-white" : "text-noche-700")}>{e === "semana" ? "Por semana" : "Por mes"}</button>)}</div>}>
            <GraficoEvolucion datos={evolucion} series={series} />
          </Tarjeta>

          <div className="grid gap-6 xl:grid-cols-2">
            <Tarjeta titulo="Gastos por categoría" subtitulo="Aprobado neto + pendiente + observado · repartido por líneas cuando están clasificadas">
              <GraficoCategorias datos={porCategoria.slice(0, 12).map((c) => ({ categoria: c.clave, total: c.neto + c.pendiente + c.observado }))} />
            </Tarjeta>
            <Tarjeta titulo="Principales suplidores" cuerpoClassName="p-0 pt-3">
              <TablaResumen filas={porSuplidor.slice(0, 15)} etiqueta="Suplidor" />
            </Tarjeta>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <Tarjeta titulo="Detalle por cocina" cuerpoClassName="p-0 pt-3">
              <TablaResumen filas={porCocina.map((c) => ({ ...c, clave: c.cocina }))} etiqueta="Cocina" total={total} />
            </Tarjeta>
            <Tarjeta titulo="Gastos por producto" subtitulo="Solo facturas aprobadas · importe de cada línea" cuerpoClassName="p-0 pt-3">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-[11px] uppercase tracking-wider text-suave"><tr className="border-b border-linea"><th className="px-5 py-2 font-medium">Producto</th><th className="px-2 py-2 text-right font-medium">Cantidad</th><th className="px-2 py-2 text-right font-medium">Facturas</th><th className="px-5 py-2 text-right font-medium">Importe</th></tr></thead>
                  <tbody>
                    {prods.slice(0, 15).map((p) => (
                      <tr key={`${p.producto}|${p.unidad}`} className="border-b border-linea/70 last:border-0">
                        <td className="px-5 py-2">{p.producto}</td><td className="num px-2 py-2 text-right">{fmtN(p.cantidad)} {p.unidad}</td><td className="num px-2 py-2 text-right">{p.facturas}</td><td className="num px-5 py-2 text-right">{fmtRD(p.monto)}</td>
                      </tr>
                    ))}
                    {!prods.length && <tr><td colSpan={4} className="px-5 py-8 text-center text-suave">Sin líneas de productos aprobadas en este período.</td></tr>}
                  </tbody>
                </table>
              </div>
            </Tarjeta>
          </div>
        </>
      )}

      <Categorias categorias={categorias} puede={puedeCategorias} />
      <p className="text-xs text-suave">Fechas según la emisión de la factura (si no se leyó, se usa la fecha de recepción). Las notas de crédito aprobadas se restan en su fecha. <Link className="text-petroleo-700 underline" href="/notas-credito">Notas de crédito</Link></p>
    </div>
  );
}

function TablaResumen({ filas, etiqueta, total }: { filas: { clave: string; neto: number; creditos: number; pendiente: number; observado: number; facturas: number }[]; etiqueta: string; total?: { neto: number; creditos: number; pendiente: number; observado: number; facturas: number } }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-[11px] uppercase tracking-wider text-suave">
          <tr className="border-b border-linea"><th className="px-5 py-2 font-medium">{etiqueta}</th><th className="px-2 py-2 text-right font-medium">Aprobado neto</th><th className="px-2 py-2 text-right font-medium">Créditos</th><th className="px-2 py-2 text-right font-medium">Pendiente</th><th className="px-2 py-2 text-right font-medium">Observado</th><th className="px-5 py-2 text-right font-medium">Facturas</th></tr>
        </thead>
        <tbody>
          {filas.map((r) => (
            <tr key={r.clave} className="border-b border-linea/70 last:border-0">
              <td className="max-w-[220px] truncate px-5 py-2 text-noche-800">{r.clave}</td>
              <td className="num px-2 py-2 text-right text-verde-600">{fmtRD(r.neto)}</td><td className="num px-2 py-2 text-right">{r.creditos ? fmtRD(r.creditos) : "—"}</td>
              <td className="num px-2 py-2 text-right text-ambar-600">{fmtRD(r.pendiente)}</td><td className="num px-2 py-2 text-right text-coral-600">{fmtRD(r.observado)}</td><td className="num px-5 py-2 text-right">{r.facturas}</td>
            </tr>
          ))}
          {total && (
            <tr className="border-t-2 border-linea font-semibold">
              <td className="px-5 py-2">Total</td><td className="num px-2 py-2 text-right">{fmtRD(total.neto)}</td><td className="num px-2 py-2 text-right">{total.creditos ? fmtRD(total.creditos) : "—"}</td>
              <td className="num px-2 py-2 text-right">{fmtRD(total.pendiente)}</td><td className="num px-2 py-2 text-right">{fmtRD(total.observado)}</td><td className="num px-5 py-2 text-right">{total.facturas}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function Categorias({ categorias, puede }: { categorias: Categoria[]; puede: boolean }) {
  const [nueva, setNueva] = useState("");
  const [editando, setEditando] = useState<{ id: string; nombre: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const correr = (fn: () => Promise<{ ok: boolean; error?: string }>) => iniciar(async () => { const r = await fn(); setError(r.ok ? null : r.error ?? "Error"); });
  return (
    <Tarjeta titulo="Categorías de gasto" subtitulo="La IA clasifica cada factura y cada línea con esta lista. Las categorías no se borran: se desactivan."
      accion={ocupado ? <Loader2 className="size-4 animate-spin text-petroleo-600" /> : undefined}>
      <ol className="grid gap-1.5 sm:grid-cols-2 xl:grid-cols-3">
        {categorias.map((c, i) => (
          <li key={c.id} className={clsx("flex items-center gap-2 rounded-xl border border-linea px-3 py-1.5 text-sm", !c.activa && "opacity-60")}>
            <span className="w-5 text-right text-xs text-suave">{i + 1}</span>
            {editando?.id === c.id ? (
              <form className="flex flex-1 gap-1" onSubmit={(e) => { e.preventDefault(); correr(async () => { const r = await editarCategoria(c.id, { nombre: editando.nombre }); if (r.ok) setEditando(null); return r; }); }}>
                <input autoFocus value={editando.nombre} onChange={(e) => setEditando({ ...editando, nombre: e.target.value })} className="min-w-0 flex-1 rounded-lg border border-linea px-2 py-0.5 text-sm" />
                <button className="text-xs text-petroleo-700">Guardar</button>
              </form>
            ) : (
              <span className="flex-1 truncate">{c.nombre}{!c.activa && <span className="ml-1 text-xs text-suave">(inactiva)</span>}</span>
            )}
            {puede && editando?.id !== c.id && (
              <span className="flex items-center gap-0.5">
                <button type="button" aria-label="Subir" disabled={i === 0} onClick={() => correr(() => moverCategoria(c.id, -1))} className="rounded p-1 text-suave hover:bg-fondo disabled:opacity-30"><ArrowUp className="size-3.5" /></button>
                <button type="button" aria-label="Bajar" disabled={i === categorias.length - 1} onClick={() => correr(() => moverCategoria(c.id, 1))} className="rounded p-1 text-suave hover:bg-fondo disabled:opacity-30"><ArrowDown className="size-3.5" /></button>
                <button type="button" onClick={() => setEditando({ id: c.id, nombre: c.nombre })} className="rounded px-1.5 py-0.5 text-xs text-petroleo-700 hover:bg-petroleo-50">Editar</button>
                <button type="button" onClick={() => correr(() => editarCategoria(c.id, { activa: !c.activa }))} className="rounded px-1.5 py-0.5 text-xs text-suave hover:bg-fondo">{c.activa ? "Desactivar" : "Activar"}</button>
              </span>
            )}
          </li>
        ))}
      </ol>
      {puede && (
        <form className="mt-3 flex max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); correr(async () => { const r = await crearCategoria(nueva); if (r.ok) setNueva(""); return r; }); }}>
          <input value={nueva} onChange={(e) => setNueva(e.target.value)} placeholder="Nueva categoría" className="min-w-0 flex-1 rounded-xl border border-linea px-3 py-2 text-sm" />
          <Boton type="submit" variante="secundario" disabled={!nueva.trim() || ocupado}><Plus className="size-4" />Agregar</Boton>
        </form>
      )}
      {error && <p className="mt-2 text-xs text-rojo-600">{error}</p>}
    </Tarjeta>
  );
}
