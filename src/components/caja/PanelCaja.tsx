"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import clsx from "clsx";
import { Banknote, ImageIcon, ReceiptText } from "lucide-react";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import { DialogoConfirmacion } from "@/components/ui/DialogoConfirmacion";
import type { Cocina } from "@/lib/cocinas";
import { VisorFoto } from "@/components/ui/VisorFoto";
import { fmtFecha, fmtHora, fmtN, fmtRD2, leerMonto } from "@/lib/formato";
import { anularMovimientoCaja, configurarCaja, enlaceFotoCierre, moverCaja, revisarCierre } from "@/lib/acciones/caja";
import { cuadra, diferencia, esGasto, fechaCorta, noCuenta, porReponer, quedaPoco, resta, TIPO_CAJA, type CierreCaja, type MovimientoCaja, type SaldoCaja } from "@/lib/tipos-caja";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const nombreMes = (m: string) => `${MESES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
const gastos = (l: MovimientoCaja[]) => l.filter((m) => esGasto(m) && !noCuenta(m));
const resultado = (c: CierreCaja) => cuadra(c) ? "Cuadra" : `${diferencia(c) < 0 ? "Faltan" : "Sobran"} ${fmtRD2(Math.abs(diferencia(c)))}`;
const suma2 = (l: number[]) => l.reduce((s, n) => s + n, 0);
const suma = (l: MovimientoCaja[]) => l.reduce((s, m) => s + m.monto, 0);

type Ventana =
  | { tipo: "entrega" | "retiro"; cocinaId: string; monto: string; fecha: string; detalle: string }
  | { tipo: "fondo"; cocinaId: string; monto: string; aviso: string }
  | { tipo: "cierre"; cierre: CierreCaja; ajustar: boolean; nota: string }
  | { tipo: "anular"; mov: MovimientoCaja; motivo: string };

export function PanelCaja({ cocinas, cajas, movimientos, cierres, inicioSemana, hoy, puedeGestionar }: {
  cocinas: Cocina[]; cajas: SaldoCaja[]; movimientos: MovimientoCaja[]; cierres: CierreCaja[]; inicioSemana: string | null; hoy: string; puedeGestionar: boolean;
}) {
  const mesActual = hoy.slice(0, 7);
  const [cocina, setCocina] = useState("");
  const [mes, setMes] = useState(mesActual);
  const [ventana, setVentana] = useState<Ventana | null>(null);
  const [errorFoto, setErrorFoto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [visor, setVisor] = useState<{ url: string; titulo: string } | null>(null);
  const [ocupado, iniciar] = useTransition();

  const caja = useMemo(() => new Map(cajas.map((c) => [c.cocinaId, c])), [cajas]);
  const meses = useMemo(() => [...new Set([mesActual, ...movimientos.map((m) => m.fecha.slice(0, 7))])].sort().reverse(), [movimientos, mesActual]);
  const visibles = movimientos.filter((m) => (!cocina || m.cocinaId === cocina) && (!mes || m.fecha.startsWith(mes)));
  // Del más nuevo al más viejo: el primero de cada cocina es el que vale.
  const ultimo = useMemo(() => { const m = new Map<string, CierreCaja>(); for (const c of cierres) if (!m.has(c.cocinaId)) m.set(c.cocinaId, c); return m; }, [cierres]);
  const reponer = cajas.filter(quedaPoco);
  const corto = (id: string) => cocinas.find((c) => c.id === id)?.nombreCorto ?? "";

  const abrir = (v: Ventana) => { setError(null); setAviso(null); setVentana(v); };
  const entregar = (id: string) => {
    const c = caja.get(id);
    const falta = c ? porReponer(c) : 0;
    abrir({ tipo: "entrega", cocinaId: id, monto: falta > 0 ? falta.toFixed(2) : "", fecha: hoy, detalle: "" });
  };
  const verFoto = (c: CierreCaja) => iniciar(async () => {
    const r = await enlaceFotoCierre(c.id);
    if (r.ok) { setErrorFoto(null); setVisor({ url: r.url, titulo: `${corto(c.cocinaId)} · contó ${fmtRD2(c.contado)}` }); } else setErrorFoto(r.error);
  });
  const confirmar = () => {
    if (!ventana || ocupado) return;
    const v = ventana;
    iniciar(async () => {
      const r = v.tipo === "anular" ? await anularMovimientoCaja(v.mov.id, v.motivo)
        : v.tipo === "fondo" ? await configurarCaja(v.cocinaId, leerMonto(v.monto), leerMonto(v.aviso))
        : v.tipo === "cierre" ? await revisarCierre(v.cierre.id, v.cierre.esperado, v.ajustar, v.nota)
        : await moverCaja({ cocinaId: v.cocinaId, tipo: v.tipo, monto: leerMonto(v.monto), fecha: v.fecha, detalle: v.detalle });
      if (!r.ok) { setError(r.error); return; }
      setAviso(v.tipo === "anular" ? "Movimiento anulado. El saldo ya se corrigió." : v.tipo === "fondo" ? "Caja guardada." : v.tipo === "cierre" ? (v.ajustar ? "Cierre revisado y caja ajustada a lo contado." : "Cierre revisado.") : v.tipo === "entrega" ? "Dinero entregado registrado." : "Retiro registrado.");
      setVentana(null);
    });
  };

  const campo = "mt-1 w-full rounded-xl border border-linea bg-panel px-3 py-2.5 text-sm text-noche-800 outline-none focus:border-petroleo-400";
  const etiqueta = "block text-xs font-medium text-noche-600";
  const nueva = ventana && ventana.tipo === "entrega" && !caja.has(ventana.cocinaId);
  const filtro = "min-h-11 rounded-xl border border-linea bg-panel px-3 text-sm outline-none focus:border-petroleo-400";

  return (
    <div className="space-y-6">
      {aviso && <p role="status" className="rounded-xl bg-verde-50 px-4 py-2 text-sm text-verde-600">{aviso}</p>}

      {errorFoto && <p role="alert" className="rounded-xl bg-rojo-50 px-4 py-2 text-sm text-rojo-600">{errorFoto}</p>}

      {reponer.length > 0 && (
        <div className="flex items-center gap-4 rounded-2xl border border-ambar-500/40 bg-ambar-50 p-4">
          <Banknote className="size-6 shrink-0 text-ambar-600" />
          <p className="text-sm text-tinta">
            {reponer.length === 1 ? "Hay 1 caja por reponer" : `Hay ${reponer.length} cajas por reponer`}: {reponer.map((c) => corto(c.cocinaId)).join(", ")}. {reponer.length === 1 ? "Necesita" : "En total necesita"} <strong className="num">{fmtRD2(suma2(reponer.map(porReponer)))}</strong> en efectivo para completar {reponer.length === 1 ? "el fondo" : "los fondos"}.
          </p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {cocinas.map((k) => {
          const c = caja.get(k.id), cierre = ultimo.get(k.id);
          const deEstaSemana = !!cierre && !!inicioSemana && Date.parse(cierre.creado) >= Date.parse(inicioSemana);
          const delMes = gastos(movimientos.filter((m) => m.cocinaId === k.id && m.fecha.startsWith(mesActual)));
          return (
            <Tarjeta key={k.id} titulo={<span className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: k.color }} />{k.nombreCorto}</span>}
              accion={c && quedaPoco(c) ? <span className="rounded-full bg-ambar-50 px-2.5 py-1 text-xs font-medium text-ambar-600">{c.saldo < 0 ? "Se pasó" : c.saldo === 0 ? "Sin dinero" : "Por reponer"}</span> : undefined}>
              {c ? (
                <>
                  <p className="text-xs text-suave">{c.saldo < 0 ? "Gastó de más" : "Le queda"}</p>
                  <p className={clsx("num font-display text-3xl font-semibold", c.saldo < 0 ? "text-rojo-600" : quedaPoco(c) ? "text-ambar-600" : "text-noche-800")}>{fmtRD2(Math.abs(c.saldo))}</p>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-fondo" aria-hidden><div className={clsx("h-full rounded-full", quedaPoco(c) ? "bg-ambar-500" : "bg-verde-500")} style={{ width: `${Math.min(100, Math.max(0, (c.saldo / c.fondo) * 100))}%` }} /></div>
                  <p className="mt-2 text-xs text-suave">de un fondo de <span className="num">{fmtRD2(c.fondo)}</span>{puedeGestionar && <button type="button" onClick={() => abrir({ tipo: "fondo", cocinaId: k.id, monto: c.fondo.toFixed(2), aviso: c.aviso.toFixed(2) })} className="-my-2 ml-1 px-1.5 py-2 font-medium text-petroleo-700 hover:underline">Cambiar</button>}</p>
                  <p className="text-xs text-suave">Avisa cuando queden <span className="num">{fmtRD2(c.aviso)}</span> o menos</p>
                  <p className="mt-1 text-xs text-suave">Gastado este mes: <span className="num text-noche-700">{fmtRD2(suma(delMes))}</span> en {fmtN(delMes.length)} {delMes.length === 1 ? "factura" : "facturas"}</p>
                  <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-fondo px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-xs text-suave">{cierre && (deEstaSemana || !cierre.revisado) ? `Contó ${fmtRD2(cierre.contado)} el ${fmtFecha(cierre.creado)}` : "Cierre de esta semana"}</p>
                      {cierre && (deEstaSemana || !cierre.revisado)
                        ? <p className={clsx("num text-sm font-semibold", cierre.pendientes > 0 ? "text-noche-700" : cuadra(cierre) ? "text-verde-600" : "text-rojo-600")}>{cierre.pendientes > 0 ? "Faltan facturas por leer" : resultado(cierre)}</p>
                        : <p className="text-sm font-medium text-noche-700">Pendiente</p>}
                    </div>
                    {cierre && !cierre.revisado && puedeGestionar && <button type="button" onClick={() => abrir({ tipo: "cierre", cierre, ajustar: false, nota: "" })} className="min-h-11 shrink-0 px-2 text-sm font-semibold text-petroleo-700 hover:underline">Revisar</button>}
                    {cierre?.revisado && deEstaSemana && <span className="shrink-0 text-xs text-suave">Revisado</span>}
                  </div>
                  {puedeGestionar && (
                    <div className="mt-4 flex gap-2">
                      <Boton type="button" className="min-h-11 flex-1" onClick={() => entregar(k.id)}>{quedaPoco(c) && porReponer(c) > 0 ? `Reponer ${fmtRD2(porReponer(c))}` : "Entregar dinero"}</Boton>
                      {c.saldo > 0 && <Boton type="button" variante="secundario" className="min-h-11" onClick={() => abrir({ tipo: "retiro", cocinaId: k.id, monto: "", fecha: hoy, detalle: "" })}>Retirar</Boton>}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <p className="text-sm text-suave">Todavía no tiene caja chica.{puedeGestionar && " Al abrirla, las facturas que envíe el encargado se descuentan solas de ella."}</p>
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
                const fuera = noCuenta(m), nombre = esGasto(m) ? m.detalle : TIPO_CAJA[m.tipo];
                return (
                  <li key={m.id} className="flex items-center gap-3 border-t border-linea/70 px-5 py-3">
                    {m.facturaId
                      ? <Link href={`/facturas/${m.facturaId}`} aria-label={`Abrir factura de ${m.detalle}`} className="grid size-11 shrink-0 place-items-center rounded-xl bg-petroleo-50 text-petroleo-700 hover:bg-petroleo-100"><ReceiptText className="size-5" /></Link>
                      : <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-fondo font-semibold text-suave" aria-hidden>{resta(m) ? "−" : "+"}</span>}
                    <div className="min-w-0 flex-1">
                      <p className={clsx("text-sm font-medium text-noche-800", fuera && "line-through opacity-60")}>{nombre}{!esGasto(m) && m.detalle && <span className="font-normal text-suave"> · {m.detalle}</span>}</p>
                      <p className="text-xs text-suave">{corto(m.cocinaId)} · {fechaCorta(m.fecha)}{m.situacion && ` · ${m.situacion}`}</p>
                      {m.motivoAnulacion && <p className="text-xs text-rojo-600">Anulado: {m.motivoAnulacion}</p>}
                    </div>
                    <div className="shrink-0 text-right">
                      {m.total !== null && <p className={clsx("num text-sm font-semibold", fuera ? "text-suave line-through" : resta(m) ? "text-noche-800" : "text-verde-600")}>{resta(m) ? "−" : "+"}{fmtRD2(m.total)}</p>}
                      {puedeGestionar && m.tipo !== "factura" && !fuera && <button type="button" onClick={() => abrir({ tipo: "anular", mov: m, motivo: "" })} aria-label={`Anular ${m.detalle ?? TIPO_CAJA[m.tipo]}`} className="-mr-2 px-2 py-1.5 text-xs font-medium text-rojo-600 hover:underline">Anular</button>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Tarjeta>
      )}
      {cierres.length > 0 && (
        <Tarjeta titulo="Cierres de caja" subtitulo="Lo que contó cada encargado contra lo que debía haber" cuerpoClassName="p-0! pt-3!">
          <ul>
            {cierres.filter((c) => !cocina || c.cocinaId === cocina).map((c) => (
              <li key={c.id} className="flex items-center gap-3 border-t border-linea/70 px-5 py-3">
                {c.tieneFoto
                  ? <button type="button" disabled={ocupado} onClick={() => verFoto(c)} aria-label={`Ver foto del efectivo de ${corto(c.cocinaId)}`} className="grid size-11 shrink-0 place-items-center rounded-xl bg-petroleo-50 text-petroleo-700 hover:bg-petroleo-100 disabled:opacity-50"><ImageIcon className="size-5" /></button>
                  : <span className="size-11 shrink-0" aria-hidden />}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-noche-800">{corto(c.cocinaId)}</p>
                  <p className="text-xs text-suave">{fmtFecha(c.creado)}, {fmtHora(c.creado)} · contó <span className="num">{fmtRD2(c.contado)}</span> · debía haber <span className="num">{fmtRD2(c.esperado)}</span></p>
                  {c.nota && <p className="text-xs text-noche-700">Encargado: {c.nota}</p>}
                  {c.notaRevision && <p className="text-xs text-noche-700">Su nota: {c.notaRevision}</p>}
                </div>
                <div className="shrink-0 text-right">
                  <p className={clsx("num text-sm font-semibold", cuadra(c) ? "text-verde-600" : "text-rojo-600")}>{resultado(c)}</p>
                  <p className="text-xs text-suave">{c.revisado ? (c.ajustado ? "Caja ajustada" : "Revisado") : ultimo.get(c.cocinaId) !== c ? "Hay un conteo más nuevo" : c.pendientes > 0 ? "Faltan facturas por leer" : "Por revisar"}</p>
                </div>
              </li>
            ))}
          </ul>
        </Tarjeta>
      )}
      <p className="text-xs text-suave">Las facturas de caja chica también cuentan en Gastos y en el 606, pero no en Cuentas por pagar. Si una es de un suplidor que usted paga, ábrala y pásela a suplidores.</p>

      <DialogoConfirmacion abierto={!!ventana} peligro={ventana?.tipo === "anular"} onCancelar={() => !ocupado && setVentana(null)} onConfirmar={confirmar}
        titulo={!ventana ? "" : ventana.tipo === "anular" ? "Anular movimiento" : ventana.tipo === "cierre" ? `Revisar cierre · ${corto(ventana.cierre.cocinaId)}` : `${ventana.tipo === "fondo" ? "Fondo de la caja" : ventana.tipo === "retiro" ? "Retirar dinero" : nueva ? "Abrir caja chica" : "Entregar dinero"} · ${corto(ventana.cocinaId)}`}
        textoConfirmar={ocupado ? "Guardando…" : ventana?.tipo === "anular" ? "Anular" : ventana?.tipo === "fondo" ? "Guardar" : ventana?.tipo === "cierre" ? "Marcar revisado" : "Registrar"}
        mensaje={!ventana ? "" : ventana.tipo === "anular" ? `${ventana.mov.detalle ?? TIPO_CAJA[ventana.mov.tipo]} por ${fmtRD2(ventana.mov.total ?? 0)}. Quedará tachado en la lista y el saldo se corregirá.`
          : ventana.tipo === "fondo" ? "El fondo es lo que debe tener la caja cuando está completa. Cambiarlo no mueve dinero."
          : ventana.tipo === "cierre" ? (ventana.cierre.pendientes > 0
            ? `Hay ${ventana.cierre.pendientes} ${ventana.cierre.pendientes === 1 ? "factura" : "facturas"} de antes del conteo sin leer o por decidir. El resultado puede cambiar: es mejor esperar.`
            : cuadra(ventana.cierre) ? "La caja cuadra con las facturas." : diferencia(ventana.cierre) < 0 ? "En la caja hay menos dinero del que debía. Puede faltar una factura por enviar." : "En la caja hay más dinero del que debía.")
          : ventana.tipo === "retiro" ? `Dinero que usted saca de la caja. Ahora le quedan ${fmtRD2(caja.get(ventana.cocinaId)?.saldo ?? 0)}.`
          : nueva ? "¿Cuánto efectivo le entrega al encargado para empezar? Ese monto queda como el fondo. Se descuentan las facturas que lleguen desde la fecha que ponga aquí."
          : `${(caja.get(ventana.cocinaId)?.saldo ?? 0) < 0 ? "Gastó de más" : "Ahora le quedan"} ${fmtRD2(Math.abs(caja.get(ventana.cocinaId)?.saldo ?? 0))}. ${ventana.monto ? "El monto propuesto es lo que falta para completar el fondo. " : ""}Anótelo cuando ya haya entregado el efectivo.`}>
        {ventana && ventana.tipo !== "anular" && ventana.tipo !== "cierre" && (
          <div className="grid grid-cols-2 gap-3">
            <label className={etiqueta}>{ventana.tipo === "fondo" ? "Fondo (RD$)" : "Monto (RD$)"}<input className={clsx(campo, "num text-right")} inputMode="decimal" value={ventana.monto} onChange={(e) => setVentana({ ...ventana, monto: e.target.value })} /></label>
            {ventana.tipo === "fondo" && <label className={etiqueta}>Avisarme cuando queden (RD$)<input className={clsx(campo, "num text-right")} inputMode="decimal" value={ventana.aviso} onChange={(e) => setVentana({ ...ventana, aviso: e.target.value })} /></label>}
            {ventana.tipo !== "fondo" && <>
              <label className={etiqueta}>Fecha<input type="date" max={hoy} className={campo} value={ventana.fecha} onChange={(e) => setVentana({ ...ventana, fecha: e.target.value })} /></label>
              <label className={clsx(etiqueta, "col-span-2")}>Nota<input className={campo} maxLength={200} placeholder="Opcional" value={ventana.detalle} onChange={(e) => setVentana({ ...ventana, detalle: e.target.value })} /></label>
            </>}
          </div>
        )}
        {ventana?.tipo === "cierre" && (
          <div className="space-y-3">
            <dl className="grid grid-cols-3 gap-2 text-center text-xs text-suave">
              {([["Contó", fmtRD2(ventana.cierre.contado)], ["Debía haber", fmtRD2(ventana.cierre.esperado)], ["Diferencia", cuadra(ventana.cierre) ? "Cuadra" : fmtRD2(diferencia(ventana.cierre))]]).map(([t, v]) => (
                <div key={t} className="rounded-xl bg-fondo px-2 py-2.5"><dt>{t}</dt><dd className="num mt-0.5 text-sm font-semibold text-noche-800">{v}</dd></div>
              ))}
            </dl>
            {diferencia(ventana.cierre) !== 0 && ventana.cierre.pendientes === 0 && (
              <label className="flex min-h-11 items-start gap-3 rounded-xl border border-linea p-3 text-sm text-noche-800">
                <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={ventana.ajustar} onChange={(e) => setVentana({ ...ventana, ajustar: e.target.checked })} />
                <span>Ajustar la caja a lo contado<span className="block text-xs text-suave">{diferencia(ventana.cierre) < 0 ? "Déjelo sin marcar si el encargado va a reponer el dinero o le falta enviar una factura." : "Déjelo sin marcar si todavía va a averiguar de dónde salió."}</span></span>
              </label>
            )}
            <label className={etiqueta}>Nota para el encargado<input className={campo} maxLength={300} placeholder="Opcional" value={ventana.nota} onChange={(e) => setVentana({ ...ventana, nota: e.target.value })} /></label>
          </div>
        )}
        {ventana?.tipo === "anular" && <label className={etiqueta}>Motivo<input className={campo} maxLength={300} placeholder="Ej.: el recibo no corresponde" value={ventana.motivo} onChange={(e) => setVentana({ ...ventana, motivo: e.target.value })} /></label>}
        {error && <p role="alert" className="mt-3 text-sm text-rojo-600">{error}</p>}
      </DialogoConfirmacion>
      {visor && <VisorFoto {...visor} onCerrar={() => setVisor(null)} />}
    </div>
  );
}
