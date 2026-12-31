"use client";

import { useState, useTransition } from "react";
import clsx from "clsx";
import { CloudUpload, Download, Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import { hacerCopiaAhora } from "@/lib/acciones/respaldo";
import { fmtFecha, fmtHora, fmtN } from "@/lib/formato";
import type { EstadoRespaldo } from "@/lib/datos-respaldo";

const PASOS = [
  <>Entre en <strong>vercel.com</strong> y abra el proyecto <strong>control-facturas-cocinas-byb1</strong>.</>,
  <>En el menú, toque <strong>Storage</strong> y después <strong>Create Storage</strong>.</>,
  <>Elija <strong>Blob</strong> y toque <strong>Continue</strong>.</>,
  <>Marque <strong>Private</strong>. Es importante: así nadie más puede ver las facturas.</>,
  <>En el nombre escriba <strong>copias-facturas</strong> y toque <strong>Create</strong>.</>,
  <>Vaya a <strong>Deployments</strong>, toque los tres puntos del primero y elija <strong>Redeploy</strong>.</>,
];

export function PanelRespaldo({ estado: e }: { estado: EstadoRespaldo }) {
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, iniciar] = useTransition();
  const ultima = e.copias[0];

  if (!e.conectado) return (
    <Tarjeta titulo="Falta conectar el lugar de las copias" subtitulo="Se hace una sola vez. Después la copia sale sola todas las semanas.">
      <ol className="space-y-3">
        {PASOS.map((p, i) => (
          <li key={i} className="flex items-start gap-3 text-sm text-noche-700">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-petroleo-600 text-xs font-semibold text-white">{i + 1}</span>
            <span className="pt-1">{p}</span>
          </li>
        ))}
      </ol>
    </Tarjeta>
  );

  return (
    <div className="space-y-4">
      <Tarjeta>
        <div className="flex flex-wrap items-center gap-4">
          <div className={clsx("grid size-12 shrink-0 place-items-center rounded-xl", e.alDia ? "bg-verde-50 text-verde-600" : "bg-ambar-50 text-ambar-600")}>
            {e.alDia ? <ShieldCheck className="size-6" /> : <ShieldAlert className="size-6" />}
          </div>
          <div className="min-w-0 flex-1 basis-56">
            <h2 className="font-display text-lg font-semibold text-noche-800">{e.alDia ? "Sus facturas están respaldadas" : "Falta la copia de esta semana"}</h2>
            <p className="mt-0.5 text-sm text-suave">
              {ultima ? `Última copia: ${fmtFecha(ultima.terminado)}, ${fmtHora(ultima.terminado)}` : "Todavía no hay ninguna copia."}
              {!e.alDia && (ultima ? " Se intenta sola cada hora." : " Sale sola en la próxima hora.")}
            </p>
          </div>
          <Boton disabled={ocupado} onClick={() => iniciar(async () => { setMsg(null); setMsg(await hacerCopiaAhora().catch(() => ({ ok: false, texto: "Se cortó la conexión. Recargue la página para ver si la copia terminó." }))); })}>
            {ocupado ? <Loader2 className="size-4 animate-spin" /> : <CloudUpload className="size-4" />} {ocupado ? "Copiando…" : "Hacer una copia ahora"}
          </Boton>
        </div>
        {msg && <p role="status" className={clsx("mt-4 rounded-xl px-4 py-2.5 text-sm", msg.ok ? "bg-verde-50 text-verde-600" : "bg-rojo-50 text-rojo-600")}>{msg.texto}</p>}
        {!!ultima?.conProblema.length && (
          <p className="mt-4 rounded-xl bg-ambar-50 px-4 py-2.5 text-sm text-ambar-600">
            {ultima.conProblema.length === 1 ? "Un archivo no estaba en Supabase o llegó distinto" : `${ultima.conProblema.length} archivos no estaban en Supabase o llegaron distintos`} al original. Lo demás sí quedó copiado.
          </p>
        )}
      </Tarjeta>

      {e.copias.length > 0 && (
        <Tarjeta titulo="Copias guardadas" subtitulo="Cada descarga trae todos los datos y las fotos nuevas desde la copia anterior. Guárdela en su computadora: es información privada."
          cuerpoClassName="px-5 pb-5">
          <ul className="divide-y divide-linea">
            {e.copias.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="text-sm font-semibold text-noche-800">{fmtFecha(c.terminado)} {c.id.slice(0, 4)}, {fmtHora(c.terminado)}</p>
                  <p className="text-xs text-suave">{fmtN(c.filas.facturas ?? 0)} facturas · {fmtN(c.archivos)} fotos y documentos</p>
                </div>
                <a href={`/api/copias/${c.id}`} download className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-linea bg-panel px-4 text-sm font-medium text-noche-700 hover:border-petroleo-200 hover:bg-petroleo-50">
                  <Download className="size-4" /> Descargar
                </a>
              </li>
            ))}
          </ul>
          {e.total > e.copias.length && <p className="mt-3 text-xs text-suave">Hay {fmtN(e.total)} copias guardadas; aquí se ven las {e.copias.length} más recientes.</p>}
        </Tarjeta>
      )}
    </div>
  );
}
