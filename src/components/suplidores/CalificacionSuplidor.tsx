import Link from "next/link";
import clsx from "clsx";
import { ChevronDown } from "lucide-react";
import { MINIMO_REVISADAS, nivelDe, PESOS, type Calificacion, type Nivel } from "@/lib/calificacion-suplidores";
import { fmtN, fmtRD2 } from "@/lib/formato";

const NIVEL: Record<Nivel, { texto: string; estilo: string; barra: string }> = {
  excelente: { texto: "Excelente", estilo: "bg-verde-50 text-verde-600 ring-verde-500/25", barra: "bg-verde-500" },
  buena: { texto: "Buena", estilo: "bg-petroleo-50 text-petroleo-700 ring-petroleo-300/40", barra: "bg-petroleo-400" },
  regular: { texto: "Regular", estilo: "bg-ambar-50 text-ambar-600 ring-ambar-500/30", barra: "bg-ambar-500" },
  baja: { texto: "Baja", estilo: "bg-rojo-50 text-rojo-600 ring-rojo-500/25", barra: "bg-rojo-500" },
};
const plural = (n: number, uno: string, varios: string) => `${fmtN(n)} ${n === 1 ? uno : varios}`;

/** Botón con la nota; al tocarlo se abre el porqué. */
export function NotaSuplidor({ c, nombre, abierta, alternar, idDetalle }: { c: Calificacion | null; nombre: string; abierta: boolean; alternar: () => void; idDetalle: string }) {
  if (!c) return <span className="text-xs text-suave">Sin revisadas</span>;
  const n = c.nota === null ? null : NIVEL[nivelDe(c.nota)];
  return (
    <button onClick={alternar} aria-expanded={abierta} aria-controls={abierta ? idDetalle : undefined}
      aria-label={c.nota === null ? `${nombre}: todavía sin nota. Ver detalle` : `Nota de ${nombre}: ${c.nota} de 100, ${n!.texto}. Ver por qué`}
      className={clsx("inline-flex min-h-9 items-center gap-2 whitespace-nowrap rounded-xl px-2.5 py-1 text-xs font-medium ring-1 transition active:scale-[0.98]", n?.estilo ?? "text-suave ring-linea hover:bg-fondo")}>
      {n ? <><span className="text-base font-bold tabular-nums">{c.nota}</span> {n.texto}</> : `${c.revisadas} de ${MINIMO_REVISADAS} facturas`}
      <ChevronDown className={clsx("size-3.5 transition-transform", abierta && "rotate-180")} />
    </button>
  );
}

function Parte({ titulo, peso, puntos, resumen, children }: { titulo: string; peso: number; puntos: number | null; resumen: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-linea bg-panel p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-noche-800">{titulo} <span className="text-xs font-normal text-suave">· vale {peso} %</span></h3>
        <span className="text-sm font-semibold tabular-nums text-noche-800">{puntos ?? "—"}</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-fondo">{puntos !== null && <div className={clsx("h-full rounded-full", NIVEL[nivelDe(puntos)].barra)} style={{ width: `${puntos}%` }} />}</div>
      <p className="mt-2.5 text-xs text-noche-600">{resumen}</p>
      {children}
    </div>
  );
}

const TOPE = 6;
function Facturas({ lista }: { lista: { id: string; codigo: string }[] }) {
  return <>{lista.slice(0, TOPE).map((f, i) => <span key={f.id}>{i > 0 && ", "}<Link href={`/facturas/${f.id}`} className="whitespace-nowrap text-petroleo-700 underline-offset-2 hover:underline">{f.codigo}</Link></span>)}{lista.length > TOPE && ` y ${lista.length - TOPE} más`}</>;
}

export function DetalleCalificacion({ c }: { c: Calificacion }) {
  const { precios: p, errores: e, duplicados: d } = c;
  // Sin precios que comparar, su peso se reparte entre las otras dos partes.
  const total = PESOS.errores + PESOS.duplicados + (p ? PESOS.precios : 0);
  const peso = (n: number) => Math.round((n / total) * 100);
  return (
    <div className="space-y-3">
      {c.nota === null && <p className="text-xs text-suave">La nota aparece al tener {MINIMO_REVISADAS} facturas revisadas en los últimos 6 meses. Esto es lo que hay hasta ahora.</p>}
      <div className="grid gap-3 md:grid-cols-3">
        <Parte titulo="Precios" peso={p ? peso(PESOS.precios) : 0} puntos={p?.puntos ?? null}
          resumen={!p ? "No cuenta todavía: ningún otro suplidor le ha vendido los mismos productos."
            : p.diferencia < 1 ? `Tiene el mejor precio, o casi, en ${plural(p.productos, "producto comparado", "productos comparados")}.`
            : `En promedio cobra ${p.diferencia.toFixed(1)} % más que el suplidor más barato (${plural(p.productos, "producto comparado", "productos comparados")}).`}>
          {p && p.caros.length > 0 && (
            <ul className="mt-2 space-y-1.5 text-xs text-noche-700">
              {p.caros.slice(0, 4).map((x) => (
                <li key={`${x.producto}|${x.unidad}`}><span className="font-medium text-noche-800">{x.producto}</span>: {fmtRD2(x.precio)}{x.unidad && `/${x.unidad}`}, y {x.mejorSuplidor} a {fmtRD2(x.mejor)}</li>
              ))}
            </ul>
          )}
        </Parte>
        <Parte titulo="Errores en facturas" peso={peso(PESOS.errores)} puntos={e.puntos}
          resumen={e.facturas === 0 ? `Ninguna de sus ${fmtN(c.revisadas)} facturas revisadas tiene errores del suplidor.` : `${fmtN(e.facturas)} de ${plural(c.revisadas, "factura revisada", "facturas revisadas")} con errores del suplidor.`}>
          {e.motivos.length > 0 && <ul className="mt-2 space-y-1.5 text-xs text-noche-700">{e.motivos.map((m) => <li key={m.texto}><span className="font-medium text-noche-800">{m.texto}</span>: <Facturas lista={m.facturas} /></li>)}</ul>}
        </Parte>
        <Parte titulo="Duplicados" peso={peso(PESOS.duplicados)} puntos={d.puntos}
          resumen={d.facturas.length === 0 ? "No hay facturas suyas repetidas." : `${fmtN(d.facturas.length)} de ${plural(c.revisadas, "factura revisada", "facturas revisadas")} ya se había registrado antes.`}>
          {d.facturas.length > 0 && <p className="mt-2 text-xs text-noche-700"><Facturas lista={d.facturas} /></p>}
        </Parte>
      </div>
    </div>
  );
}
