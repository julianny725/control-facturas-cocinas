"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AlertTriangle, ChevronRight, Upload } from "lucide-react";
import { InsigniaEstado } from "@/components/ui/Insignias";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { ESTADO_DESDE_BD } from "@/lib/cocinas";
import type { DatosBetaagro } from "@/lib/datos-betaagro";
import { fmtFecha, fmtN, fmtRD2 } from "@/lib/formato";
import { construirMovimientos, sumar, type Movimiento } from "@/lib/gastos-calculo";
import { ParaCocina } from "./ParaCocina";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const nombreMes = (m: string) => `${MESES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
const cuantas = (n: number) => `${fmtN(n)} ${n === 1 ? "factura" : "facturas"}`;
const dia = (f: string) => fmtFecha(`${f}T12:00:00-04:00`);

/** Total de un grupo: lo aprobado menos créditos, más lo que falta por aprobar. */
function porGrupo(movs: Movimiento[], clave: (m: Movimiento) => string) {
  const g = new Map<string, number>();
  for (const m of movs) g.set(clave(m), (g.get(clave(m)) ?? 0) + m.monto);
  return [...g].sort((a, b) => b[1] - a[1]);
}

function Barras({ filas, total }: { filas: { clave: string; nombre: string; color?: string; monto: number }[]; total: number }) {
  return (
    <ul className="space-y-3">
      {filas.map((f) => (
        <li key={f.clave}>
          <div className="flex items-baseline justify-between gap-3 text-sm"><span className="font-medium text-noche-800">{f.nombre}</span><span className="num font-semibold text-noche-800">{fmtRD2(f.monto)}</span></div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-fondo"><div className="h-full rounded-full bg-petroleo-500" style={{ width: `${total > 0 ? Math.max(0, Math.min(100, (f.monto / total) * 100)) : 0}%`, background: f.color }} /></div>
        </li>
      ))}
    </ul>
  );
}

export function PanelBetaagro({ cocinas, compras, creditos, ajenas, hoy, puedeAnotar }: DatosBetaagro) {
  const [mes, setMes] = useState(hoy.slice(0, 7));
  const [cocina, setCocina] = useState("");
  const meses = useMemo(() => [...new Set([hoy.slice(0, 7), ...compras.map((c) => c.fecha.slice(0, 7)), ...ajenas.map((c) => c.fecha.slice(0, 7))])].sort().reverse(), [compras, ajenas, hoy]);
  const d = useMemo(() => {
    const { movs } = construirMovimientos(compras, creditos);
    const delMes = movs.filter((m) => m.fecha.startsWith(mes));
    const s = sumar(delMes);
    const para = new Map(compras.map((c) => [c.id, c.paraCocina ?? ""]));
    const nombre = new Map(cocinas.map((c) => [c.id, c]));
    return {
      total: s.neto + s.pendiente + s.observado, aprobado: s.neto, porAprobar: s.pendiente + s.observado, facturas: s.facturas,
      cocinas: porGrupo(delMes, (m) => para.get(m.facturaId) ?? "").map(([k, monto]) => ({ clave: k || "sin", nombre: nombre.get(k)?.nombreCorto ?? "Sin cocina anotada", color: nombre.get(k)?.color ?? "#5b6b7c", monto })),
      categorias: porGrupo(delMes, (m) => m.categoria).map(([k, monto]) => ({ clave: k, nombre: k, monto })),
      ajenas: ajenas.filter((c) => c.fecha.startsWith(mes)),
    };
  }, [compras, creditos, ajenas, cocinas, mes]);
  const lista = compras.filter((c) => c.fecha.startsWith(mes) && (!cocina || (cocina === "sin" ? !c.paraCocina : c.paraCocina === cocina)));
  const sinAnotar = compras.filter((c) => c.fecha.startsWith(mes) && !c.paraCocina && c.estado !== "rechazada").length;
  const selector = "min-h-11 rounded-xl border border-linea bg-panel px-3 text-sm text-noche-800 outline-none focus:border-petroleo-400";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <select aria-label="Mes" value={mes} onChange={(e) => setMes(e.target.value)} className={selector}>{meses.map((m) => <option key={m} value={m}>{nombreMes(m)}</option>)}</select>
        <Link href="/subir-facturas" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-petroleo-600 px-4 text-sm font-medium text-white hover:bg-petroleo-700"><Upload className="size-4" /> Subir facturas</Link>
      </div>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-linea lg:grid-cols-4">
        {[["Total del mes", fmtRD2(d.total)], ["Aprobado", fmtRD2(d.aprobado)], ["Por aprobar", fmtRD2(d.porAprobar)], ["Facturas", fmtN(d.facturas)]].map(([t, v]) => (
          <div key={t} className="bg-panel p-4"><dt className="text-xs text-suave">{t}</dt><dd className="num mt-1 text-lg font-semibold text-noche-800">{v}</dd></div>
        ))}
      </dl>

      {d.ajenas.length > 0 && (
        <Tarjeta titulo={<span className="inline-flex items-center gap-2"><AlertTriangle className="size-5 text-coral-500" /> A nombre de otra empresa</span>} subtitulo="Carnes, pescados, vegetales, frutas o víveres que no se facturaron a Betaagro. No están sumadas aquí." cuerpoClassName="p-0! pt-3!">
          <ul>{d.ajenas.map((c) => (
            <li key={c.id}><Link href={`/facturas/${c.id}`} className="flex min-h-14 items-center gap-3 border-t border-linea/70 px-5 py-2.5 hover:bg-petroleo-50">
              <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-noche-800">{c.proveedor}</span><span className="block text-xs text-suave">{c.categoria} · a nombre de {c.comprador} · {dia(c.fecha)}</span></span>
              <span className="num shrink-0 text-sm font-semibold text-noche-800">{c.total === null ? "Sin total" : fmtRD2(c.total)}</span><ChevronRight className="size-4 shrink-0 text-suave" />
            </Link></li>
          ))}</ul>
        </Tarjeta>
      )}

      {d.facturas > 0 && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Tarjeta titulo="Para qué cocina" subtitulo={sinAnotar ? `Falta anotar la cocina en ${cuantas(sinAnotar)}.` : undefined}><Barras filas={d.cocinas} total={d.total} /></Tarjeta>
          <Tarjeta titulo="Qué se compró"><Barras filas={d.categorias} total={d.total} /></Tarjeta>
        </div>
      )}

      <Tarjeta titulo="Facturas de Betaagro" subtitulo="Las rechazadas y los posibles duplicados no se suman." cuerpoClassName="p-0! pt-3!"
        accion={<select aria-label="Cocina" value={cocina} onChange={(e) => setCocina(e.target.value)} className={selector}><option value="">Todas</option><option value="sin">Sin cocina anotada</option>{cocinas.map((c) => <option key={c.id} value={c.id}>Para {c.nombreCorto}</option>)}</select>}>
        {lista.length === 0 && <p className="px-6 py-10 text-center text-sm text-suave">{cocina ? "No hay facturas con esa cocina en este mes." : `No hay facturas de Betaagro en ${nombreMes(mes)}.`}</p>}
        <ul>{lista.map((c) => (
          <li key={c.id} className="border-t border-linea/70 py-2 sm:flex sm:items-center">
            <Link href={`/facturas/${c.id}`} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-5 py-1.5 hover:bg-petroleo-50">
              <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-noche-800">{c.proveedor}</span><span className="block text-xs text-suave">{c.categoria ?? "Sin categoría"} · {dia(c.fecha)} · {c.codigo}</span></span>
              <span className="flex shrink-0 flex-col items-end gap-1"><span className="num text-sm font-semibold text-noche-800">{c.totalAprobado ?? c.totalOcr ? fmtRD2((c.totalAprobado ?? c.totalOcr)!) : "Sin total"}</span><InsigniaEstado estado={ESTADO_DESDE_BD[c.estado] ?? "Pendiente de revisión"} /></span>
              <ChevronRight className="size-4 shrink-0 text-suave" />
            </Link>
            <div className="px-5 pb-2 sm:w-64 sm:shrink-0 sm:pb-0 sm:pl-0">
              {c.propia ? <ParaCocina documentoId={c.documentoId} valor={c.paraCocina} cocinas={cocinas} puede={puedeAnotar} />
                : <p className="text-xs text-suave">Para {cocinas.find((k) => k.id === c.paraCocina)?.nombreCorto}{c.cajaChica && ", por su caja chica"}</p>}
            </div>
          </li>
        ))}</ul>
      </Tarjeta>
    </div>
  );
}
