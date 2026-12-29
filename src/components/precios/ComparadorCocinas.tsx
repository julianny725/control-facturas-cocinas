"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import clsx from "clsx";
import { ChevronDown, Search } from "lucide-react";
import { Tarjeta } from "@/components/ui/Tarjeta";
import type { Cocina } from "@/lib/cocinas";
import type { Producto } from "@/lib/datos-suplidores";
import { fmtRD, fmtRD2 } from "@/lib/formato";
import { compararPrecios, normalizar, restarDias, type Comparacion, type Compra } from "@/lib/precios-comparacion";

const PERIODOS = [[30, "30 días"], [90, "3 meses"], [365, "1 año"]] as const;
const UNIDADES_CATALOGO = ["lb", "kg", "galón", "litro", "unidad", "caja", "paquete", "saco", "docena", "fardo", "botella", "lata"];
const TANDA = 40;
const corta = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}`;
const pct = (n: number) => `${n < 10 ? n.toFixed(1) : Math.round(n)} %`;

export function ComparadorCocinas({ compras, productos, cocinas, hoy, umbral, onAgrupar }: {
  compras: Compra[]; productos: Producto[]; cocinas: Cocina[]; hoy: string; umbral: number; onAgrupar?: (nombre: string, unidad: string) => void;
}) {
  const [dias, setDias] = useState<number>(90);
  const [texto, setTexto] = useState("");
  const [todos, setTodos] = useState(false);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [limite, setLimite] = useState(TANDA);
  const nombreCocina = (id: string) => cocinas.find((c) => c.id === id)?.nombreCorto ?? "Otra cocina";

  const filas = useMemo(() => compararPrecios(compras, productos, restarDias(hoy, dias)), [compras, productos, hoy, dias]);
  const comparables = filas.filter((f) => f.cocinas.length > 1 || f.suplidores.length > 1);
  const confiables = filas.filter((f) => f.diferencia !== null && !f.dudosa);
  const buscado = normalizar(texto);
  const visibles = (todos ? filas : comparables).filter((f) => !buscado || normalizar(f.producto).includes(buscado) || f.suplidores.some((s) => normalizar(s.nombre).includes(buscado)));

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <Dato titulo="Productos que compran varias cocinas" valor={String(filas.filter((f) => f.diferencia !== null).length)} />
        <Dato titulo={`Con más de ${umbral} % de diferencia`} valor={String(confiables.filter((f) => f.diferencia! > umbral).length)} />
        <Dato titulo="Pagado de más (estimado)" valor={fmtRD(confiables.reduce((s, f) => s + f.dePorMas, 0))} nota="Frente a la cocina que pagó menos por lo mismo" />
      </div>

      <Tarjeta cuerpoClassName="!p-0" titulo="Quién paga más por lo mismo" subtitulo="Precio promedio pagado por cada cocina. Toque un producto para ver los suplidores."
        accion={
          <div className="flex gap-1 rounded-xl bg-fondo p-1" role="group" aria-label="Período">
            {PERIODOS.map(([d, t]) => (
              <button key={d} onClick={() => setDias(d)} aria-pressed={dias === d} className={clsx("rounded-lg px-2.5 py-1 text-xs font-medium", dias === d ? "bg-white text-petroleo-700 shadow-sm" : "text-suave")}>{t}</button>
            ))}
          </div>
        }>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
          <label className="relative min-w-0 flex-1 basis-56">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-suave" />
            <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar producto o suplidor" aria-label="Buscar producto o suplidor" className="w-full rounded-xl border border-linea py-2 pl-9 pr-3 text-sm" />
          </label>
          <label className="flex items-center gap-2 text-xs text-noche-600">
            <input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)} /> Ver también los que no se pueden comparar
          </label>
        </div>

        {visibles.length === 0 ? (
          <p className="border-t border-linea px-5 py-10 text-center text-sm text-suave">
            {filas.length === 0 ? "No hay facturas aprobadas con productos en este período. La comparación aparece sola al aprobar facturas."
              : buscado ? "Ningún producto coincide con la búsqueda."
              : "Todavía no hay un mismo producto comprado por dos cocinas o a dos suplidores en este período."}
          </p>
        ) : (
          <ul className="divide-y divide-linea border-t border-linea">
            {visibles.slice(0, limite).map((f) => (
              <Producto key={f.clave} f={f} abierto={abierto === f.clave} alternar={() => setAbierto(abierto === f.clave ? null : f.clave)} umbral={umbral} nombreCocina={nombreCocina} onAgrupar={onAgrupar} />
            ))}
          </ul>
        )}
        {visibles.length > limite && (
          <button onClick={() => setLimite(limite + TANDA)} className="w-full border-t border-linea py-3 text-sm font-medium text-petroleo-700 hover:bg-fondo">Ver más ({visibles.length - limite})</button>
        )}
      </Tarjeta>
    </div>
  );
}

function Dato({ titulo, valor, nota }: { titulo: string; valor: string; nota?: string }) {
  return (
    <div className="rounded-2xl border border-linea bg-white p-4">
      <p className="text-xs text-suave">{titulo}</p>
      <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-noche-800">{valor}</p>
      {nota && <p className="mt-0.5 text-[11px] text-suave">{nota}</p>}
    </div>
  );
}

function Producto({ f, abierto, alternar, umbral, nombreCocina, onAgrupar }: {
  f: Comparacion; abierto: boolean; alternar: () => void; umbral: number; nombreCocina: (id: string) => string; onAgrupar?: (nombre: string, unidad: string) => void;
}) {
  const varias = f.cocinas.length > 1, igual = varias && f.diferencia! < 0.05;
  const menos = f.cocinas[0], mas = f.cocinas.at(-1)!;
  const mejor = f.suplidores[0];
  const hayMejor = f.suplidores.length > 1 && f.suplidores.at(-1)!.diferencia >= 0.05;
  const por = f.unidad ? ` por ${f.unidad}` : "";
  return (
    <li>
      <button onClick={alternar} aria-expanded={abierto} className="block w-full px-5 py-4 text-left hover:bg-fondo">
        <span className="flex items-start gap-3">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-noche-800">{f.producto} <span className="text-xs font-normal text-suave">/ {f.unidad ?? "unidad no indicada"}</span></span>
            <span className="mt-0.5 block text-xs text-suave">
              {!varias ? `Solo ${nombreCocina(menos.cocinaId)} lo ha comprado.`
                : igual ? "Todas pagan lo mismo."
                : `${nombreCocina(mas.cocinaId)} paga ${pct(f.diferencia!)} más que ${nombreCocina(menos.cocinaId)}.`}
              {hayMejor && ` Mejor precio: ${mejor.nombre}.`}
            </span>
          </span>
          {varias && !igual && (
            <span className={clsx("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums", f.dudosa ? "bg-ambar-50 text-ambar-600" : f.diferencia! > umbral ? "bg-coral-50 text-coral-600" : "bg-fondo text-noche-600")}>+{pct(f.diferencia!)}</span>
          )}
          <ChevronDown className={clsx("mt-0.5 size-4 shrink-0 text-suave transition", abierto && "rotate-180")} />
        </span>
        <span className="mt-3 flex flex-wrap gap-2">
          {f.cocinas.map((c, i) => (
            <span key={c.cocinaId} className={clsx("rounded-lg px-2.5 py-1.5 text-xs", varias && !igual && i === 0 ? "bg-verde-50 text-verde-600" : varias && !igual && i === f.cocinas.length - 1 ? "bg-coral-50 text-coral-600" : "bg-fondo text-noche-600")}>
              {nombreCocina(c.cocinaId)} <strong className="ml-1 font-semibold tabular-nums">{fmtRD2(c.precio)}</strong>
            </span>
          ))}
        </span>
      </button>

      {abierto && (
        <div className="space-y-4 bg-fondo/60 px-5 pb-5 pt-1">
          {f.dudosa && <p className="rounded-xl bg-ambar-50 p-3 text-xs text-ambar-600">Los precios son muy distintos entre sí. Abra las facturas y confirme que sea la misma presentación y que el precio esté bien leído. No se cuenta en lo pagado de más.</p>}
          {!f.unidad && <p className="text-xs text-suave">Estas facturas no indican la unidad: confirme que sea la misma presentación antes de decidir.</p>}
          {f.suplidores.length > 0 ? (
            <div className="overflow-x-auto rounded-xl border border-linea bg-white">
              <table className="w-full text-sm">
                <thead className="text-left text-[11px] uppercase tracking-wider text-suave"><tr><th className="px-2 sm:px-3 py-2">Suplidor</th><th className="px-2 sm:px-3 py-2 text-right">Promedio{por}</th><th className="px-2 sm:px-3 py-2 text-right">Último precio</th></tr></thead>
                <tbody className="divide-y divide-linea">
                  {f.suplidores.map((s, i) => (
                    <tr key={s.clave}>
                      <td className="px-2 sm:px-3 py-2 font-medium text-noche-800">{s.nombre}{hayMejor && i === 0 && <span className="ml-2 whitespace-nowrap rounded-full bg-verde-50 px-2 py-0.5 text-[11px] font-medium text-verde-600">Mejor precio</span>}<span className="mt-0.5 block text-xs font-normal text-suave">{s.cocinas.map(nombreCocina).join(", ")} · {s.compras} {s.compras === 1 ? "compra" : "compras"}</span></td>
                      <td className="px-2 sm:px-3 py-2 text-right align-top tabular-nums">{fmtRD2(s.precio)}{s.diferencia >= 0.05 && <span className="block text-xs text-coral-600">+{pct(s.diferencia)}</span>}</td>
                      <td className="px-2 sm:px-3 py-2 text-right align-top tabular-nums"><Link className="text-petroleo-700 hover:underline" href={`/facturas/${s.facturaId}`}>{fmtRD2(s.ultimo)}</Link><span className="block text-xs text-suave">{corta(s.fecha)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-xs text-suave">Las facturas no traen el nombre del suplidor.</p>}
          {f.dePorMas > 0 && !f.dudosa && <p className="text-xs text-noche-600">Si todas hubieran pagado lo que paga {nombreCocina(menos.cocinaId)}, se habrían ahorrado unos <strong>{fmtRD(f.dePorMas)}</strong>.</p>}
          {onAgrupar && !f.enCatalogo && f.unidad && UNIDADES_CATALOGO.includes(f.unidad) && (
            <p className="text-xs text-suave">¿Aparece con otro nombre en otras facturas? <button onClick={() => onAgrupar(f.producto, f.unidad!)} className="font-medium text-petroleo-700 hover:underline">Unir nombres</button></p>
          )}
        </div>
      )}
    </li>
  );
}
