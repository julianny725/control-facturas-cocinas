"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import clsx from "clsx";
import { Bot, Loader2, RotateCcw, SendHorizonal, ShieldCheck } from "lucide-react";
import { Boton } from "@/components/ui/Tarjeta";
import { preguntarAsistente } from "@/lib/acciones/asistente";
import type { Cita, Turno } from "@/lib/asistente/asistente";
import { TextoRespuesta } from "./TextoRespuesta";

type Mensaje = Turno & { citas?: Cita[]; consultas?: number; error?: boolean };

const SUGERENCIAS = [
  "¿Cuánto gastó cada cocina esta semana?",
  "¿Cuánto se ha gastado durante este mes?",
  "¿Qué encargados no han enviado facturas?",
  "¿Cuáles facturas tienen problemas con el RNC?",
  "¿Qué facturas están fuera del corte?",
  "¿Qué suplidor ha aumentado sus precios?",
  "¿Cuáles facturas están duplicadas?",
  "¿Qué cocina tiene más gastos?",
  "¿Cuánto gastamos en productos de limpieza?",
  "Muéstrame las facturas pendientes.",
  "Prepara el informe semanal.",
  "Compara los gastos de las seis cocinas.",
];

export function ChatAsistente({ nombre }: { nombre: string }) {
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [texto, setTexto] = useState("");
  const [ocupado, iniciar] = useTransition();
  const fin = useRef<HTMLDivElement>(null);

  useEffect(() => { fin.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [mensajes, ocupado]);

  const enviar = (pregunta: string) => {
    const q = pregunta.trim();
    if (!q || ocupado) return;
    const historial: Mensaje[] = [...mensajes.filter((m) => !m.error), { rol: "usuario", texto: q }];
    setMensajes([...mensajes, { rol: "usuario", texto: q }]);
    setTexto("");
    iniciar(async () => {
      const r = await preguntarAsistente(historial.map(({ rol, texto }) => ({ rol, texto })));
      setMensajes((m) => [...m, r.ok ? { rol: "asistente", texto: r.datos.texto, citas: r.datos.citas, consultas: r.datos.consultas } : { rol: "asistente", texto: r.error, error: true }]);
    });
  };

  return (
    <div className="flex min-h-[calc(100dvh-260px)] flex-col rounded-2xl border border-linea bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-linea px-5 py-3">
        <p className="flex items-center gap-2 text-xs text-suave"><ShieldCheck className="size-4 text-verde-500" />Solo consulta datos reales que usted puede ver. No aprueba ni modifica nada.</p>
        {mensajes.length > 0 && <Boton variante="fantasma" type="button" className="px-2 py-1 text-xs" onClick={() => setMensajes([])} disabled={ocupado}><RotateCcw className="size-3.5" />Nueva conversación</Boton>}
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
        {!mensajes.length && (
          <div className="mx-auto max-w-2xl py-6 text-center">
            <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-petroleo-800 text-dorado-400"><Bot className="size-6" /></div>
            <p className="mt-3 font-display text-xl font-semibold text-noche-800">Hola, {nombre}. ¿Qué desea consultar?</p>
            <p className="mt-1 text-sm text-suave">Cada respuesta indica el período, separa lo aprobado de lo pendiente y enlaza las facturas que la respaldan.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {SUGERENCIAS.map((s) => (
                <button key={s} type="button" onClick={() => enviar(s)} className="rounded-full border border-linea px-3 py-1.5 text-xs text-noche-700 transition hover:border-petroleo-300 hover:bg-petroleo-50">{s}</button>
              ))}
            </div>
          </div>
        )}
        {mensajes.map((m, i) => (
          <div key={i} className={clsx("flex", m.rol === "usuario" ? "justify-end" : "justify-start")}>
            {m.rol === "usuario" ? (
              <p className="max-w-[80%] rounded-2xl rounded-br-md bg-petroleo-600 px-4 py-2.5 text-sm text-white">{m.texto}</p>
            ) : (
              <div className={clsx("max-w-[92%] rounded-2xl rounded-bl-md border px-4 py-3", m.error ? "border-rojo-500/30 bg-rojo-50 text-sm text-rojo-600" : "border-linea bg-white")}>
                {m.error ? m.texto : <TextoRespuesta texto={m.texto} citas={m.citas ?? []} />}
                {!m.error && (m.citas?.length || m.consultas) ? (
                  <p className="mt-2 border-t border-linea pt-2 text-[11px] text-suave">
                    {m.consultas} consulta{m.consultas === 1 ? "" : "s"} a la base de datos{m.citas?.length ? ` · ${m.citas.length} factura${m.citas.length === 1 ? "" : "s"} citada${m.citas.length === 1 ? "" : "s"}` : ""}
                  </p>
                ) : null}
              </div>
            )}
          </div>
        ))}
        {ocupado && <p className="flex items-center gap-2 text-sm text-suave"><Loader2 className="size-4 animate-spin text-petroleo-600" />Consultando los datos…</p>}
        <div ref={fin} />
      </div>

      <form className="flex items-end gap-2 border-t border-linea p-3" onSubmit={(e) => { e.preventDefault(); enviar(texto); }}>
        <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={1} maxLength={2000}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviar(texto); } }}
          placeholder="Escriba su pregunta… (Enter para enviar)" aria-label="Pregunta para el asistente"
          className="max-h-40 min-h-[44px] flex-1 resize-y rounded-xl border border-linea px-3 py-2.5 text-sm outline-none focus:border-petroleo-400" />
        <Boton type="submit" disabled={ocupado || !texto.trim()} aria-label="Enviar"><SendHorizonal className="size-4" /></Boton>
      </form>
    </div>
  );
}
