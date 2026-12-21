"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { ALERTAS } from "@/lib/demo-data";
import { cocinaPorId } from "@/lib/cocinas";
import { fmtHora, fmtFecha } from "@/lib/formato";
import { PuntoPrioridad } from "@/components/ui/Insignias";

export function PanelNotificaciones({ demo }: { demo: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const [leidas, setLeidas] = useState<Set<string>>(new Set());
  const ref = useRef<HTMLDivElement>(null);
  const nuevas = demo ? ALERTAS.filter((a) => a.estado === "Nueva") : [];
  const sinLeer = nuevas.filter((a) => !leidas.has(a.id)).length;

  useEffect(() => {
    const fuera = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAbierto(false); };
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, []);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setAbierto((v) => !v)}
        className="relative grid size-10 place-items-center rounded-xl border border-linea bg-white text-noche-700 hover:border-petroleo-200"
        aria-label={`Notificaciones (${sinLeer} sin leer)`}
      >
        <Bell className="size-[18px]" />
        {sinLeer > 0 && (
          <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-coral-500 px-1 text-[10.5px] font-semibold text-white ring-2 ring-white">{sinLeer}</span>
        )}
      </button>
      {abierto && (
        <div className="absolute right-0 z-50 mt-2 w-[min(92vw,380px)] overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-black/5">
          <div className="flex items-center justify-between border-b border-linea px-4 py-3">
            <p className="font-display text-base font-semibold">Notificaciones</p>
            <button onClick={() => setLeidas(new Set(nuevas.map((a) => a.id)))} className="flex items-center gap-1 text-xs font-medium text-petroleo-600 hover:underline">
              <CheckCheck className="size-3.5" /> Marcar como leídas
            </button>
          </div>
          <ul className="scroll-fino max-h-96 divide-y divide-linea overflow-y-auto">
            {nuevas.length === 0 && <li className="px-4 py-8 text-center text-xs text-suave">No hay notificaciones nuevas. Las alertas en tiempo real se activan en la Fase 10.</li>}
            {nuevas.map((a) => (
              <li key={a.id} className={`flex gap-3 px-4 py-3 ${leidas.has(a.id) ? "opacity-60" : ""}`}>
                <PuntoPrioridad prioridad={a.prioridad} />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium text-tinta">{a.tipo}</p>
                  <p className="truncate text-xs text-suave">{cocinaPorId(a.cocinaId)?.nombreCorto} · {a.documento}</p>
                </div>
                <span className="whitespace-nowrap text-[11px] text-suave">{fmtFecha(a.fecha)} {fmtHora(a.fecha)}</span>
              </li>
            ))}
          </ul>
          <Link href="/alertas" onClick={() => setAbierto(false)} className="block border-t border-linea bg-fondo px-4 py-2.5 text-center text-xs font-semibold text-petroleo-700 hover:bg-petroleo-50">
            Abrir centro de alertas
          </Link>
        </div>
      )}
    </div>
  );
}
