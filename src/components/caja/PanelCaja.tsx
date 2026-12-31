"use client";

import { useMemo, useState, useTransition } from "react";
import clsx from "clsx";
import { ImageIcon } from "lucide-react";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import { DialogoConfirmacion } from "@/components/ui/DialogoConfirmacion";
import type { Cocina } from "@/lib/cocinas";
import { fmtN, fmtRD2, leerMonto } from "@/lib/formato";
import { anularMovimientoCaja, enlaceRecibo, fijarFondo, moverCaja } from "@/lib/acciones/caja";
import { fechaCorta, quedaPoco, TIPO_CAJA, type MovimientoCaja, type SaldoCaja } from "@/lib/tipos-caja";
import { VisorRecibo } from "./VisorRecibo";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const nombreMes = (m: string) => `${MESES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
const gastos = (l: MovimientoCaja[]) => l.filter((m) => m.tipo === "gasto" && !m.motivoAnulacion);
const suma = (l: MovimientoCaja[]) => l.reduce((s, m) => s + m.monto, 0);

type Ventana =
  | { tipo: "entrega" | "retiro"; cocinaId: string; monto: string; fecha: string; detalle: string }
  | { tipo: "fondo"; cocinaId: string; monto: string }
  | { tipo: "anular"; mov: MovimientoCaja; motivo: string };

export function PanelCaja({ cocinas, cajas, movimientos, hoy, puedeGestionar }: {
  cocinas: Cocina[]; cajas: SaldoCaja[]; movimientos: MovimientoCaja[]; hoy: string; puedeGestionar: boolean;
}) {
  const mesActual = hoy.slice(0, 7);
  const [cocina, setCocina] = useState("");
  const [mes, setMes] = useState(mesActual);
  const [ventana, setVentana] = useState<Ventana | null>(null);
  const [foto, setFoto] = useState<{ url: string; titulo: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; mal?: boolean } | null>(null);
  const [ocupado, iniciar] = useTransition();

  const caja = useMemo(() => new Map(cajas.map((c) => [c.cocinaId, c])), [cajas]);
  const meses = useMemo(() => [...new Set([mesActual, ...movimientos.map((m) => m.fecha.slice(0, 7))])].sort().reverse(), [movimientos, mesActual]);
  const visibles = movimientos.filter((m) => (!cocina || m.cocinaId === cocina) && (!mes || m.fecha.startsWith(mes)));
  const corto = (id: string) => cocinas.find((c) => c.id === id)?.nombreCorto ?? "";

  const abrir = (v: Ventana) => { setError(null); setAviso(null); setVentana(v); };
  const entregar = (id: string) => {
    const c = caja.get(id);
    const falta = c ? Math.round((c.fondo - c.saldo) * 100) / 100 : 0;
    abrir({ tipo: "entrega", cocinaId: id, monto: falta > 0 ? falta.toFixed(2) : "", fecha: hoy, detalle: "" });
  };
  const verFoto = (m: MovimientoCaja) => iniciar(async () => {
    const r = await enlaceRecibo(m.id);
    if (r.ok) setFoto({ url: r.url, titulo: `${m.detalle} · ${fmtRD2(m.monto)}` }); else setAviso({ texto: r.error, mal: true });
  });
  const confirmar = () => {
    if (!ventana || ocupado) return;
    const v = ventana;
    iniciar(async () => {
      const r = v.tipo === "anular" ? await anularMovimientoCaja(v.mov.id, v.motivo)
        : v.tipo === "fondo" ? await fijarFondo(v.cocinaId, leerMonto(v.monto))
        : await moverCaja({ cocinaId: v.cocinaId, tipo: v.tipo, monto: leerMonto(v.monto), fecha: v.fecha, detalle: v.detalle });
      if (!r.ok) { setError(r.error); return; }
      setAviso({ texto: v.tipo === "anular" ? "Movimiento anulado. El saldo ya se corrigió." : v.tipo === "fondo" ? "Fondo guardado." : v.tipo === "entrega" ? "Dinero entregado registrado." : "Retiro registrado." });
      setVentana(null);
    });
  };

  const campo = "mt-1 w-full rounded-xl border border-linea bg-panel px-3 py-2.5 text-sm text-noche-800 outline-none focus:border-petroleo-400";
  const etiqueta = "block text-xs font-medium text-noche-600";
  const nueva = ventana && ventana.tipo === "entrega" && !caja.has(ventana.cocinaId);
  const filtro = "min-h-11 rounded-xl border border-linea bg-panel px-3 text-sm outline-none focus:border-petroleo-400";

  return (
    <div className="space-y-6">
      {aviso && <p role={aviso.mal ? "alert" : "status"} className={clsx("rounded-xl px-4 py-2 text-sm", aviso.mal ? "bg-rojo-50 text-rojo-600" : "bg-verde-50 text-verde-600")}>{aviso.texto}</p>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {cocinas.map((k) => {
          const c = caja.get(k.id);
          const delMes = gastos(movimientos.filter((m) => m.cocinaId === k.id && m.fecha.startsWith(mesActual)));
          return (
            <Tarjeta key={k.id} titulo={<span className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: k.color }} />{k.nombreCorto}</span>}
              accion={c && quedaPoco(c) ? <span className="rounded-full bg-ambar-50 px-2.5 py-1 text-xs font-medium text-ambar-600">{c.saldo <= 0 ? "Sin dinero" : "Queda poco"}</span> : undefined}>
              {c ? (
                <>
                  <p className="text-xs text-suave">Le queda</p>
                  <p className={clsx("num font-display text-3xl font-semibold", quedaPoco(c) ? "text-ambar-600" : "text-noche-800")}>{fmtRD2(c.saldo)}</p>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-fondo" aria-hidden><div className={clsx("h-full rounded-full", quedaPoco(c) ? "bg-ambar-500" : "bg-verde-500")} style={{ width: `${Math.min(100, Math.max(0, (c.saldo / c.fondo) * 100))}%` }} /></div>
                  <p className="mt-2 text-xs text-suave">de un fondo de <span className="num">{fmtRD2(c.fondo)}</span>{puedeGestionar && <button type="button" onClick={() => abrir({ tipo: "fondo", cocinaId: k.id, monto: c.fondo.toFixed(2) })} className="-my-2 ml-1 px-1.5 py-2 font-medium text-petroleo-700 hover:underline">Cambiar</button>}</p>
                  <p className="mt-1 text-xs text-suave">Gastado este mes: <span className="num text-noche-700">{fmtRD2(suma(delMes))}</span> en {fmtN(delMes.length)} {delMes.length === 1 ? "gasto" : "gastos"}</p>
                  {puedeGestionar && (
                    <div className="mt-4 flex gap-2">
                      <Boton type="button" className="min-h-11 flex-1" onClick={() => entregar(k.id)}>Entregar dinero</Boton>
                      {c.saldo > 0 && <Boton type="button" variante="secundario" className="min-h-11" onClick={() => abrir({ tipo: "retiro", cocinaId: k.id, monto: "", fecha: hoy, detalle: "" })}>Retirar</Boton>}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <p className="text-sm text-suave">Todavía no tiene caja chica.{puedeGestionar && " Al abrirla, el encargado la verá en su portal."}</p>
                  {puedeGestionar && <Boton type="button" variante="secundario" className="mt-4 min-h-11 w-full" onClick={() => entregar(k.id)}>Abrir caja</Boton>}
                </>
              )}
            </Tarjeta>
          );
        })}
      </div>

      {movimientos.length > 0 && (
        <Tarjeta titulo="Movimientos" subtitulo={`${fmtRD2(suma(gastos(visibles)))} gastados en esta lista`} cuerpoClassName="p-0! pt-3!"
          accion={<div className="flex flex-wrap gap-2">
            <select aria-label="Cocina" value={cocina} onChange={(e) => setCocina(e.target.value)} className={filtro}><option value="">Todas las cocinas</option>{cocinas.filter((c) => caja.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.nombreCorto}</option>)}</select>
            <select aria-label="Mes" value={mes} onChange={(e) => setMes(e.target.value)} className={filtro}><option value="">Todos los meses</option>{meses.map((m) => <option key={m} value={m}>{nombreMes(m)}</option>)}</select>
          </div>}>
          {visibles.length === 0 ? <p className="px-6 py-12 text-center text-sm text-suave">No hay movimientos con estos filtros.</p> : (
            <ul>
              {visibles.map((m) => {
                const anulado = !!m.motivoAnulacion;
                return (
                  <li key={m.id} className="flex items-center gap-3 border-t border-linea/70 px-5 py-3">
                    {m.tieneFoto
                      ? <button type="button" disabled={ocupado} onClick={() => verFoto(m)} aria-label={`Ver recibo de ${m.detalle}`} className="grid size-11 shrink-0 place-items-center rounded-xl bg-petroleo-50 text-petroleo-700 hover:bg-petroleo-100 disabled:opacity-50"><ImageIcon className="size-5" /></button>
                      : <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-fondo font-semibold text-suave" aria-hidden>{m.tipo === "entrega" ? "+" : "−"}</span>}
                    <div className="min-w-0 flex-1">
                      <p className={clsx("text-sm font-medium text-noche-800", anulado && "line-through opacity-60")}>{m.tipo === "gasto" ? m.detalle : TIPO_CAJA[m.tipo]}{m.tipo !== "gasto" && m.detalle && <span className="font-normal text-suave"> · {m.detalle}</span>}</p>
                      <p className="text-xs text-suave">{corto(m.cocinaId)} · {fechaCorta(m.fecha)}{m.persona && ` · ${m.persona}`}</p>
                      {anulado && <p className="text-xs text-rojo-600">Anulado: {m.motivoAnulacion}</p>}
                    </div>
                    <div className="shrink-0 text-right">
                      <p className={clsx("num text-sm font-semibold", anulado ? "text-suave line-through" : m.tipo === "entrega" ? "text-verde-600" : "text-noche-800")}>{m.tipo === "entrega" ? "+" : "−"}{fmtRD2(m.monto)}</p>
                      {puedeGestionar && !anulado && <button type="button" onClick={() => abrir({ tipo: "anular", mov: m, motivo: "" })} aria-label={`Anular ${m.detalle ?? TIPO_CAJA[m.tipo]}`} className="-mr-2 px-2 py-1.5 text-xs font-medium text-rojo-600 hover:underline">Anular</button>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Tarjeta>
      )}
      <p className="text-xs text-suave">Estos gastos se llevan aparte: no se suman en Gastos y estadísticas ni en el reporte 606.</p>

      <DialogoConfirmacion abierto={!!ventana} peligro={ventana?.tipo === "anular"} onCancelar={() => !ocupado && setVentana(null)} onConfirmar={confirmar}
        titulo={!ventana ? "" : ventana.tipo === "anular" ? "Anular movimiento" : `${ventana.tipo === "fondo" ? "Fondo de la caja" : ventana.tipo === "retiro" ? "Retirar dinero" : nueva ? "Abrir caja chica" : "Entregar dinero"} · ${corto(ventana.cocinaId)}`}
        textoConfirmar={ocupado ? "Guardando…" : ventana?.tipo === "anular" ? "Anular" : ventana?.tipo === "fondo" ? "Guardar" : "Registrar"}
        mensaje={!ventana ? "" : ventana.tipo === "anular" ? `${ventana.mov.detalle ?? TIPO_CAJA[ventana.mov.tipo]} por ${fmtRD2(ventana.mov.monto)}. Quedará tachado en la lista y el saldo se corregirá.${ventana.mov.tipo === "gasto" ? " El encargado verá el motivo." : ""}`
          : ventana.tipo === "fondo" ? "Es lo que debe tener la caja cuando está completa. Cambiarlo no mueve dinero."
          : ventana.tipo === "retiro" ? `Dinero que usted saca de la caja. Ahora le quedan ${fmtRD2(caja.get(ventana.cocinaId)?.saldo ?? 0)}.`
          : nueva ? "¿Cuánto efectivo le entrega al encargado para empezar? Ese monto queda como el fondo de la caja."
          : `Ahora le quedan ${fmtRD2(caja.get(ventana.cocinaId)?.saldo ?? 0)}. ${ventana.monto ? "El monto propuesto es lo que falta para completar el fondo. " : ""}Anótelo cuando ya haya entregado el efectivo.`}>
        {ventana && ventana.tipo !== "anular" && (
          <div className="grid grid-cols-2 gap-3">
            <label className={clsx(etiqueta, ventana.tipo === "fondo" && "col-span-2")}>Monto (RD$)<input className={clsx(campo, "num text-right")} inputMode="decimal" value={ventana.monto} onChange={(e) => setVentana({ ...ventana, monto: e.target.value })} /></label>
            {ventana.tipo !== "fondo" && <>
              <label className={etiqueta}>Fecha<input type="date" max={hoy} className={campo} value={ventana.fecha} onChange={(e) => setVentana({ ...ventana, fecha: e.target.value })} /></label>
              <label className={clsx(etiqueta, "col-span-2")}>Nota<input className={campo} maxLength={200} placeholder="Opcional" value={ventana.detalle} onChange={(e) => setVentana({ ...ventana, detalle: e.target.value })} /></label>
            </>}
          </div>
        )}
        {ventana?.tipo === "anular" && <label className={etiqueta}>Motivo<input className={campo} maxLength={300} placeholder="Ej.: el recibo no corresponde" value={ventana.motivo} onChange={(e) => setVentana({ ...ventana, motivo: e.target.value })} /></label>}
        {error && <p role="alert" className="mt-3 text-sm text-rojo-600">{error}</p>}
      </DialogoConfirmacion>

      {foto && <VisorRecibo {...foto} onCerrar={() => setFoto(null)} />}
    </div>
  );
}
