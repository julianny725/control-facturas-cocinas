"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { ALERTAS } from "@/lib/demo-data";
import { alertasNuevas, type AvisoCampana } from "@/lib/acciones/buscar";
import { fmtFecha } from "@/lib/formato";
import { PuntoPrioridad } from "@/components/ui/Insignias";

const VISTAS = "campana-vistas-hasta";

export function PanelNotificaciones({ demo }: { demo: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const [datos, setDatos] = useState<{ total: number; lista: AvisoCampana[] } | null>(null);
  const [fallo, setFallo] = useState(false);
  const [vistasHasta, setVistasHasta] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  const cargar = useCallback(async () => {
    if (demo) {
      const lista = ALERTAS.filter((a) => a.estado === "Nueva").map((a) => ({ id: a.id, tipo: a.tipo, motivo: a.motivo, prioridad: a.prioridad, fecha: a.fecha, facturaId: null }));
      setDatos({ total: lista.length, lista });
      return;
    }
    const r = await alertasNuevas().catch(() => null);
    setFallo(!r);
    if (r) setDatos(r);
  }, [demo]);

  useEffect(() => {
    const primera = setTimeout(() => {
      try { setVistasHasta(localStorage.getItem(VISTAS) ?? ""); } catch { /* navegador sin almacenamiento */ }
      void cargar();
    }, 0);
    const id = setInterval(() => { if (!document.hidden) void cargar(); }, 120000);
    return () => { clearTimeout(primera); clearInterval(id); };
  }, [cargar]);

  const nuevas = datos?.lista ?? [];
  const vista = (a: AvisoCampana) => a.fecha <= vistasHasta;
  const sinVer = nuevas.filter((a) => !vista(a)).length;
  // Si hay más alertas que las que caben en la lista y ninguna de ellas se ha visto, se muestra el total real.
  const sinLeer = sinVer === nuevas.length ? datos?.total ?? 0 : sinVer;
  const marcarVistas = () => {
    const hasta = nuevas[0]?.fecha ?? "";
    setVistasHasta(hasta);
    try { localStorage.setItem(VISTAS, hasta); } catch { /* solo afecta al contador */ }
  };

  useEffect(() => {
    const fuera = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAbierto(false); };
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, []);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => { if (!abierto) void cargar(); setAbierto(!abierto); }}
        className="relative grid size-10 place-items-center rounded-xl border border-linea bg-panel text-noche-700 hover:border-petroleo-200"
        aria-label={`Alertas nuevas (${sinLeer} sin ver)`}
      >
        <Bell className="size-[18px]" />
        {sinLeer > 0 && (
          <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-coral-500 px-1 text-[10.5px] font-semibold text-white ring-2 ring-panel">{sinLeer > 99 ? "99+" : sinLeer}</span>
        )}
      </button>
      {abierto && (
        <div className="ventana absolute right-0 z-50 mt-2 w-[min(92vw,380px)] overflow-hidden rounded-2xl bg-panel shadow-2xl ring-1 ring-white/10">
          <div className="flex items-center justify-between border-b border-linea px-4 py-3">
            <p className="font-display text-base font-semibold">Alertas nuevas</p>
            <button onClick={marcarVistas} className="flex items-center gap-1 text-xs font-medium text-petroleo-600 hover:underline">
              <CheckCheck className="size-3.5" /> Marcar como vistas
            </button>
          </div>
          <ul className="scroll-fino max-h-96 divide-y divide-linea overflow-y-auto">
            {nuevas.length === 0 && <li className="px-4 py-8 text-center text-xs text-suave">{fallo ? "No se pudieron cargar las alertas. Revise su conexión." : datos ? "No hay alertas nuevas." : "Cargando…"}</li>}
            {nuevas.map((a) => (
              <li key={a.id}>
                <Link href={a.facturaId ? `/facturas/${a.facturaId}` : "/alertas"} onClick={() => setAbierto(false)} className={`flex gap-3 px-4 py-3 hover:bg-petroleo-50 ${vista(a) ? "opacity-60" : ""}`}>
                  <PuntoPrioridad prioridad={a.prioridad} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium text-tinta">{a.tipo}</span>
                    <span className="line-clamp-2 text-xs text-suave">{a.motivo}</span>
                  </span>
                  <span className="whitespace-nowrap text-[11px] text-suave">{fmtFecha(a.fecha)}</span>
                </Link>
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
