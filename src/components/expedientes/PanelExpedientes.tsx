"use client";

import Link from "next/link";
import { useState } from "react";
import { Printer } from "lucide-react";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { FilaExpediente, etiquetaSemana } from "@/components/cortes/PanelCortes";
import type { Cocina } from "@/lib/cocinas";
import type { ExpedienteFila } from "@/lib/datos-cortes";

type Semana = { id: string; apertura: string; cierre: string; estado: string };
const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

const BOTONES: { tipo: string; texto: string; ayuda: string }[] = [
  { tipo: "completo", texto: "Expediente completo", ayuda: "Portada, índice, resúmenes y todos los originales" },
  { tipo: "aprobadas", texto: "Facturas aprobadas", ayuda: "Relación y originales de las aprobadas" },
  { tipo: "observadas", texto: "Facturas observadas", ayuda: "Relación y originales de las observadas" },
  { tipo: "resumen", texto: "Resumen ejecutivo", ayuda: "Sin fotos: cifras, suplidores, IA e incidencias" },
];

export function PanelExpedientes({ cocinas, expedientes, semanas, hoy }: { cocinas: Cocina[]; expedientes: ExpedienteFila[]; semanas: Semana[]; hoy: string }) {
  const [modo, setModo] = useState<"semana" | "mes">("semana");
  const [semana, setSemana] = useState(semanas[0]?.id ?? "");
  const [mes, setMes] = useState(hoy);
  const [cocina, setCocina] = useState("");
  const nombre = (id: string | null) => (id ? cocinas.find((c) => c.id === id)?.nombreCorto ?? "?" : "Consolidado");
  const url = (tipo: string) => `/api/imprimir?${modo === "semana" ? `semana=${semana}` : `mes=${mes}`}&tipo=${tipo}${cocina ? `&cocina=${cocina}` : ""}`;
  const meses = Array.from({ length: 12 }, (_, i) => { const [y, m] = hoy.split("-").map(Number); const d = new Date(Date.UTC(y, m - 1 - i, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; });
  const porSemana = semanas.map((s) => ({ s, lista: expedientes.filter((e) => e.periodoId === s.id) })).filter((g) => g.lista.length);

  return (
    <div className="space-y-6">
      <Tarjeta titulo="Centro de impresión" subtitulo="Se genera un PDF A4 al momento y se abre en otra pestaña para imprimir. Las fotos conservan su proporción; las horizontales van en página horizontal.">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex rounded-xl border border-linea bg-panel p-0.5 text-xs">
            {(["semana", "mes"] as const).map((m) => (
              <button key={m} type="button" onClick={() => setModo(m)} className={`rounded-lg px-3 py-1.5 ${modo === m ? "bg-petroleo-600 text-white" : "text-noche-700 hover:bg-petroleo-50"}`}>Por {m}</button>
            ))}
          </div>
          {modo === "semana" ? (
            <label className="text-xs font-medium text-noche-600">Semana
              <select value={semana} onChange={(e) => setSemana(e.target.value)} className="mt-1 block rounded-xl border border-linea bg-panel px-3 py-2 text-sm">
                {semanas.map((s) => <option key={s.id} value={s.id}>{etiquetaSemana(s)}{s.estado === "cerrado" ? " · cerrada" : ""}</option>)}
              </select>
            </label>
          ) : (
            <label className="text-xs font-medium text-noche-600">Mes (fecha de recepción)
              <select value={mes} onChange={(e) => setMes(e.target.value)} className="mt-1 block rounded-xl border border-linea bg-panel px-3 py-2 text-sm">
                {meses.map((m) => <option key={m} value={m}>{MESES[Number(m.slice(5)) - 1]} {m.slice(0, 4)}</option>)}
              </select>
            </label>
          )}
          <label className="text-xs font-medium text-noche-600">Cocina
            <select value={cocina} onChange={(e) => setCocina(e.target.value)} className="mt-1 block rounded-xl border border-linea bg-panel px-3 py-2 text-sm">
              <option value="">{cocinas.some((c) => c.esEmpresa) ? "Las seis cocinas y Betaagro" : "Las seis cocinas"}</option>
              {cocinas.map((c) => <option key={c.id} value={c.id}>{c.nombreCorto}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {BOTONES.filter((b) => modo === "semana" || b.tipo !== "resumen").map((b) => (
            <a key={b.tipo} href={url(b.tipo)} target="_blank" rel="noreferrer" className="group rounded-2xl border border-linea bg-panel p-4 transition hover:border-petroleo-300 hover:bg-petroleo-50">
              <span className="flex items-center gap-2 text-sm font-semibold text-noche-800"><Printer className="size-4 text-petroleo-600" />{modo === "mes" && b.tipo === "completo" ? "Todas las facturas del mes" : b.texto}</span>
              <span className="mt-1 block text-xs text-suave">{b.ayuda}</span>
            </a>
          ))}
        </div>
        <p className="mt-3 text-xs text-suave">Para imprimir una sola factura use el botón de impresora en su ficha. Para guardar un expediente oficial de la semana use <Link href="/cortes" className="font-medium text-petroleo-700 underline">Cortes semanales</Link>.</p>
      </Tarjeta>

      <Tarjeta titulo="Expedientes guardados" subtitulo="Cada archivo queda registrado con quién lo generó y su huella digital. No se pueden borrar ni sustituir.">
        {porSemana.length ? porSemana.map(({ s, lista }) => (
          <div key={s.id} className="mb-4 last:mb-0">
            <Link href={`/cortes?semana=${s.id}`} className="text-sm font-semibold text-petroleo-700 hover:underline">Semana {etiquetaSemana(s)}</Link>
            <ul className="divide-y divide-linea/70">{lista.map((e) => <FilaExpediente key={e.id} e={e} cocina={nombre(e.cocinaId)} />)}</ul>
          </div>
        )) : <p className="text-sm text-suave">Todavía no hay expedientes guardados. Se crean al cerrar una semana en Cortes semanales o con «Generar y guardar».</p>}
      </Tarjeta>
    </div>
  );
}
