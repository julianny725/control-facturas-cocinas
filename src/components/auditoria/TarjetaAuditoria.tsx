"use client";

import { useState, useTransition } from "react";
import clsx from "clsx";
import { CircleCheck, CircleAlert, Info, Loader2, OctagonAlert, RefreshCw, ShieldCheck } from "lucide-react";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import { ESTADO_DESDE_BD } from "@/lib/cocinas";
import { fmtFecha, fmtHora } from "@/lib/formato";
import { reauditar } from "@/lib/acciones/facturas";
import { GRUPO_HALLAZGO, type Auditoria, type Hallazgo } from "@/lib/tipos-facturas";

export const COLOR_SEMAFORO = { verde: "bg-verde-500", amarillo: "bg-ambar-500", rojo: "bg-rojo-500" } as const;
const ORDEN: Record<Hallazgo["gravedad"], number> = { alta: 0, media: 1, baja: 2, ok: 3 };

export function IconoGravedad({ g }: { g: Hallazgo["gravedad"] }) {
  if (g === "alta") return <OctagonAlert className="mt-0.5 size-4 shrink-0 text-rojo-600" aria-label="Grave" />;
  if (g === "media") return <CircleAlert className="mt-0.5 size-4 shrink-0 text-ambar-600" aria-label="A revisar" />;
  if (g === "baja") return <Info className="mt-0.5 size-4 shrink-0 text-petroleo-500" aria-label="Información" />;
  return <CircleCheck className="mt-0.5 size-4 shrink-0 text-verde-600" aria-label="Correcto" />;
}

export function TarjetaAuditoria({ facturaId, auditoria, puedeAuditar, decidida }: { facturaId: string; auditoria: Auditoria | null; puedeAuditar: boolean; decidida: boolean }) {
  const [ocupado, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const volver = () => iniciar(async () => {
    setError(null);
    const r = await reauditar(facturaId);
    if (!r.ok) setError(r.error);
  });
  const accion = puedeAuditar && !decidida ? (
    <Boton variante="secundario" className="px-3 py-1.5 text-xs" onClick={volver} disabled={ocupado}>
      {ocupado ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />} Volver a auditar
    </Boton>
  ) : undefined;

  if (!auditoria) {
    return <Tarjeta titulo="Auditoría" subtitulo="Esta factura todavía no se ha auditado." accion={accion}>{error && <p className="text-sm text-rojo-600">{error}</p>}</Tarjeta>;
  }
  const hallazgos = [...auditoria.hallazgos].sort((a, b) => ORDEN[a.gravedad] - ORDEN[b.gravedad]);
  return (
    <Tarjeta titulo="Auditoría" subtitulo={`Reglas de RNC, fechas, NCF y duplicados · ${fmtFecha(auditoria.fecha)} ${fmtHora(auditoria.fecha)}`} accion={accion}>
      <div className={clsx("flex items-start gap-3 rounded-xl p-3", auditoria.semaforo === "verde" ? "bg-verde-50" : auditoria.semaforo === "rojo" ? "bg-rojo-50" : "bg-ambar-50")}>
        <ShieldCheck className={clsx("mt-0.5 size-5 shrink-0", auditoria.semaforo === "verde" ? "text-verde-600" : auditoria.semaforo === "rojo" ? "text-rojo-600" : "text-ambar-600")} />
        <div className="text-sm">
          <p className="font-medium text-noche-800">Recomendación: {ESTADO_DESDE_BD[auditoria.sugerido] ?? auditoria.sugerido}</p>
          {auditoria.explicacion && <p className="text-noche-700">{auditoria.explicacion}</p>}
        </div>
      </div>
      <ul className="mt-3 space-y-2 text-sm">
        {hallazgos.map((h, i) => (
          <li key={i} className="flex gap-2.5">
            <IconoGravedad g={h.gravedad} />
            <span><span className="mr-1.5 rounded bg-fondo px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-suave">{GRUPO_HALLAZGO[h.grupo]}</span><span className="text-noche-800">{h.mensaje}</span></span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11.5px] text-suave">La validación de RNC y NCF revisa el formato y los registros internos; no es una consulta a la DGII.</p>
      {error && <p className="mt-2 text-sm text-rojo-600">{error}</p>}
    </Tarjeta>
  );
}
