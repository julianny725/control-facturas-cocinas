import clsx from "clsx";
import { Camera, ReceiptText } from "lucide-react";
import type { CajaPortal } from "@/lib/datos-caja";
import { fmtRD2 } from "@/lib/formato";
import { CierreEncargado } from "./CierreEncargado";
import { fechaCorta, noCuenta, quedaPoco, resta, TIPO_CAJA } from "@/lib/tipos-caja";

/** Caja chica en el portal: cada factura que envía el encargado aparece aquí sola. */
export function CajaEncargado({ caja, cierreHecho, demo, ocupado, onVer, onEnviar }: { caja: CajaPortal; cierreHecho: boolean; demo: boolean; ocupado: boolean; onVer: (documentoId: string) => void; onEnviar: () => void }) {
  const poco = quedaPoco(caja), pasado = caja.saldo < 0;
  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-linea bg-panel p-4">
        <p className="text-sm text-suave">{pasado ? "Gastó más de lo que tenía. Se pasó por" : "Le queda en la caja"}</p>
        <p className={clsx("num font-display text-4xl font-semibold", pasado ? "text-rojo-600" : poco ? "text-ambar-600" : "text-noche-800")}>{fmtRD2(Math.abs(caja.saldo))}</p>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-fondo" aria-hidden><div className={clsx("h-full rounded-full", poco ? "bg-ambar-500" : "bg-verde-500")} style={{ width: `${Math.min(100, Math.max(0, (caja.saldo / caja.fondo) * 100))}%` }} /></div>
        <p className="mt-2 text-xs text-suave">Fondo completo: <span className="num">{fmtRD2(caja.fondo)}</span></p>
      </div>
      <button onClick={onEnviar} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-petroleo-600 text-base font-semibold text-white"><Camera className="size-5" /> Enviar una factura</button>
      <p className="text-sm text-suave">Cada factura que envía se descuenta sola de esta caja cuando se termina de leer. No tiene que anotar nada más.</p>
      <CierreEncargado caja={caja} hecho={cierreHecho} demo={demo} />
      <div>
        <h3 className="mb-2 text-sm font-semibold text-noche-700">Últimos movimientos</h3>
        <ul className="space-y-2">
          {caja.movimientos.map((m) => {
            const fuera = noCuenta(m);
            return (
              <li key={m.id} className="flex items-center gap-3 rounded-xl border border-linea bg-panel p-3">
                {m.documentoId
                  ? <button type="button" disabled={ocupado} onClick={() => onVer(m.documentoId!)} aria-label={`Ver ${m.detalle}`} className="grid size-11 shrink-0 place-items-center rounded-xl bg-petroleo-50 text-petroleo-700 disabled:opacity-50"><ReceiptText className="size-5" /></button>
                  : <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-fondo font-semibold text-suave" aria-hidden>{resta(m) ? "−" : "+"}</span>}
                <div className="min-w-0 flex-1">
                  <p className={clsx("text-sm font-medium", fuera && "line-through opacity-60")}>{m.tipo === "factura" || m.tipo === "gasto" ? m.detalle : TIPO_CAJA[m.tipo]}</p>
                  <p className="text-xs text-suave">{fechaCorta(m.fecha)}{m.situacion && ` · ${m.situacion}`}</p>
                  {m.motivoAnulacion && <p className="text-xs text-rojo-600">Anulado: {m.motivoAnulacion}</p>}
                </div>
                {m.total !== null && <p className={clsx("num shrink-0 text-sm font-semibold", fuera ? "text-suave line-through" : !resta(m) && "text-verde-600")}>{resta(m) ? "−" : "+"}{fmtRD2(m.total)}</p>}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
