"use client";

import { useState, useTransition } from "react";
import clsx from "clsx";
import { AlertTriangle, CheckCircle2, CircleAlert, CircleDashed } from "lucide-react";
import { DialogoConfirmacion } from "@/components/ui/DialogoConfirmacion";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import { guardarPresupuesto } from "@/lib/acciones/presupuesto";
import type { PantallaPresupuesto } from "@/lib/datos-presupuesto";
import { fmtFecha, fmtRD, fmtRD2, leerMonto } from "@/lib/formato";
import { MONTO_MAXIMO, nivelDe, type Nivel } from "@/lib/presupuesto-calculo";

const NIVEL: Record<Nivel, { texto: string; clase: string; barra: string; icono: React.ElementType }> = {
  sin_limite: { texto: "Sin límite", clase: "bg-fondo text-suave", barra: "bg-linea", icono: CircleDashed },
  bien: { texto: "Dentro del límite", clase: "bg-verde-50 text-verde-600", barra: "bg-verde-500", icono: CheckCircle2 },
  cerca: { texto: "Cerca del límite", clase: "bg-ambar-50 text-ambar-600", barra: "bg-ambar-500", icono: CircleAlert },
  superado: { texto: "Se pasó", clase: "bg-rojo-50 text-rojo-600", barra: "bg-rojo-500", icono: AlertTriangle },
};
const dia = (f: string) => fmtFecha(`${f}T12:00:00Z`);
const aTexto = (n: number | null) => (n === null ? "" : fmtRD2(n).replace("RD$", "").replace(/\.00$/, ""));

export function PanelPresupuesto({ semana, fin, avisoPct, puedeEditar, filas }: PantallaPresupuesto) {
  const [textos, setTextos] = useState<Record<string, string>>({});
  const [pct, setPct] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [guardando, iniciar] = useTransition();

  const estado = filas.map((f) => {
    const texto = textos[f.cocina.id] ?? aTexto(f.limite);
    const nuevo = leerMonto(texto);
    return { ...f, texto, nuevo, malo: texto.trim() !== "" && (nuevo === null || nuevo <= 0 || nuevo > MONTO_MAXIMO), cambio: nuevo !== f.limite };
  });
  const pctTexto = pct ?? String(avisoPct);
  const pctNum = Number(pctTexto);
  const pctMalo = !/^\d+$/.test(pctTexto.trim()) || pctNum < 50 || pctNum > 99;
  const cambios = estado.filter((f) => f.cambio);
  const hayError = pctMalo || estado.some((f) => f.malo);
  const hayCambios = cambios.length > 0 || (!pctMalo && pctNum !== avisoPct);

  const guardar = () => iniciar(async () => {
    setConfirmar(false);
    const r = await guardarPresupuesto(Object.fromEntries(cambios.map((f) => [f.cocina.id, f.nuevo])), pctNum)
      .catch(() => ({ ok: false as const, error: "No hay conexión con el servidor. Intente de nuevo." }));
    if (!r.ok) return setMsg({ ok: false, t: r.error });
    setTextos({}); setPct(null);
    setMsg({ ok: true, t: `Presupuesto guardado.${r.alertas ? ` Se ${r.alertas === 1 ? "creó 1 alerta" : `crearon ${r.alertas} alertas`} en el Centro de alertas.` : ""}` });
  });

  return (
    <div className="space-y-4">
      {msg && (
        <div role="status" className={clsx("flex justify-between gap-3 rounded-xl px-4 py-2.5 text-sm", msg.ok ? "bg-verde-50 text-verde-600" : "bg-rojo-50 text-rojo-600")}>
          {msg.t}<button className="text-xs font-semibold underline" onClick={() => setMsg(null)}>Cerrar</button>
        </div>
      )}

      <Tarjeta titulo={`Semana del ${dia(semana)} al ${dia(fin)}`} subtitulo="De lunes a domingo, según la fecha de cada factura. Montos con ITBIS." cuerpoClassName="p-0 pt-4">
        <ul className="divide-y divide-linea border-t border-linea">
          {estado.map((f) => {
            const g = f.gasto;
            const nivel = nivelDe(g.total, f.limite ?? undefined, avisoPct);
            const n = NIVEL[nivel];
            const uso = f.limite ? (g.total / f.limite) * 100 : 0;
            return (
              <li key={f.cocina.id} className="grid gap-4 px-5 py-4 md:grid-cols-[1fr_220px] md:items-start">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <h3 className="font-semibold text-noche-800">{f.cocina.nombreCorto}</h3>
                    <span className={clsx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-medium", n.clase)}><n.icono className="size-3" />{n.texto}</span>
                  </div>
                  <p className="num mt-1 text-sm text-tinta">
                    Lleva <strong>{fmtRD2(g.total)}</strong>
                    {f.limite !== null && <> de {fmtRD2(f.limite)} ({Math.floor(uso)} %). {g.total > f.limite ? `Se pasó por ${fmtRD2(g.total - f.limite)}.` : `Le quedan ${fmtRD2(f.limite - g.total)}.`}</>}
                  </p>
                  {f.limite !== null && (
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-fondo" role="progressbar" aria-label={`Presupuesto usado de ${f.cocina.nombreCorto}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0, Math.min(100, Math.floor(uso)))}>
                      <div className={clsx("h-full rounded-full", n.barra)} style={{ width: `${Math.max(0, Math.min(100, uso))}%` }} />
                    </div>
                  )}
                  <p className="num mt-1.5 text-xs text-suave">
                    Aprobado {fmtRD2(g.aprobado)} · Por aprobar {fmtRD2(g.porAprobar)}{g.creditos > 0 && ` · Notas de crédito -${fmtRD2(g.creditos)}`}
                  </p>
                  {g.sinTotal > 0 && <p className="mt-1 text-xs text-ambar-600">{g.sinTotal === 1 ? "Hay 1 factura sin total leído que no está sumada." : `Hay ${g.sinTotal} facturas sin total leído que no están sumadas.`}</p>}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-noche-700">Límite por semana
                    <span className={clsx("mt-1 flex h-10 items-center rounded-xl border bg-white px-3 text-sm font-normal focus-within:border-petroleo-400", f.malo ? "border-rojo-500" : "border-linea", !puedeEditar && "bg-fondo")}>
                      <span className="text-suave">RD$</span>
                      <input inputMode="decimal" aria-label={`Límite semanal de ${f.cocina.nombreCorto}`} aria-invalid={f.malo} disabled={!puedeEditar || guardando} placeholder="Sin límite" value={f.texto}
                        onChange={(e) => { setMsg(null); setTextos({ ...textos, [f.cocina.id]: e.target.value }); }} className="num ml-1.5 min-w-0 flex-1 bg-transparent outline-none" />
                    </span>
                  </label>
                  <p className={clsx("mt-1 text-xs", f.malo ? "text-rojo-600" : "text-suave")}>
                    {f.malo ? "Escriba solo un monto mayor que cero." : f.promedio === null ? "Sin facturas en las 4 semanas anteriores." : `Promedio reciente: ${fmtRD(f.promedio)} (${f.semanasPromedio} ${f.semanasPromedio === 1 ? "semana" : "semanas"} con facturas)`}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap items-end justify-between gap-4 border-t border-linea px-5 py-4">
          <label className="text-xs font-semibold text-noche-700">Avisarme cuando una cocina llegue al
            <span className="mt-1 flex items-center gap-2 text-sm font-normal">
              <input inputMode="numeric" aria-label="Porcentaje de aviso" aria-invalid={pctMalo} disabled={!puedeEditar || guardando} value={pctTexto} onChange={(e) => { setMsg(null); setPct(e.target.value); }}
                className={clsx("num h-10 w-20 rounded-xl border px-3 outline-none focus:border-petroleo-400 disabled:bg-fondo", pctMalo ? "border-rojo-500" : "border-linea")} /> % de su límite
            </span>
            {pctMalo && <span className="mt-1 block font-normal text-rojo-600">Escriba un número entre 50 y 99.</span>}
          </label>
          {puedeEditar
            ? <Boton disabled={guardando || hayError || !hayCambios} onClick={() => setConfirmar(true)}>{guardando ? "Guardando…" : "Guardar presupuesto"}</Boton>
            : <p className="text-xs text-suave">Solo quien tiene el permiso de Configuración puede cambiar los límites.</p>}
        </div>
      </Tarjeta>

      <p className="text-xs text-suave">
        Se suma lo aprobado y lo que está por aprobar, para avisarle a tiempo. No se suman las facturas rechazadas ni los posibles duplicados.
        Las alertas no bloquean nada: la cocina puede seguir enviando facturas.
      </p>

      <DialogoConfirmacion abierto={confirmar} titulo="Guardar presupuesto" textoConfirmar="Guardar" onCancelar={() => setConfirmar(false)} onConfirmar={guardar}
        mensaje="Los límites nuevos valen desde esta semana, hasta que usted los cambie.">
        <ul className="space-y-1 text-sm">
          {cambios.map((f) => <li key={f.cocina.id}><strong>{f.cocina.nombreCorto}</strong>: {f.nuevo === null ? "sin límite" : `${fmtRD2(f.nuevo)} por semana`}</li>)}
          {pctNum !== avisoPct && <li>Aviso al llegar al <strong>{pctNum} %</strong> del límite</li>}
        </ul>
      </DialogoConfirmacion>
    </div>
  );
}
