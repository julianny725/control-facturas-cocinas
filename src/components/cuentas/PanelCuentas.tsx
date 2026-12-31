"use client";

import Link from "next/link";
import { Fragment, useMemo, useState, useTransition } from "react";
import clsx from "clsx";
import { CalendarDays, ChevronDown, CircleAlert, Search, X } from "lucide-react";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import { DialogoConfirmacion } from "@/components/ui/DialogoConfirmacion";
import type { Cocina } from "@/lib/cocinas";
import { fmtN, fmtRD2, leerMonto } from "@/lib/formato";
import { DIAS_AVISO, porSuplidor, seDebe, totales, type Cuenta, type Situacion } from "@/lib/cuentas-calculo";
import { anularPago, fijarPlazo, fijarVencimiento, registrarPago } from "@/lib/acciones/cuentas";

const METODO: Record<string, string> = { transferencia: "Transferencia", efectivo: "Efectivo", cheque: "Cheque", tarjeta: "Tarjeta", otro: "Otro" };
const ESTILO: Record<Situacion, string> = {
  vencida: "bg-rojo-50 text-rojo-600", por_vencer: "bg-ambar-50 text-ambar-600", al_dia: "bg-petroleo-50 text-petroleo-700",
  sin_fecha: "bg-fondo text-suave", pagada: "bg-verde-50 text-verde-600", a_favor: "bg-dorado-100 text-dorado-600",
};
type Vista = "deuda" | "vencida" | "por_vencer" | "sin_fecha" | "pagadas";
const VISTAS: [Vista, string][] = [["deuda", "Por pagar"], ["vencida", "Vencidas"], ["por_vencer", "Vencen pronto"], ["sin_fecha", "Sin fecha"], ["pagadas", "Pagadas"]];
const enVista = (c: Cuenta, v: Vista) => (v === "deuda" ? seDebe(c) : v === "pagadas" ? !seDebe(c) : c.situacion === v);
const fecha = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");
const plural = (n: number, uno: string, varios: string) => `${fmtN(n)} ${n === 1 ? uno : varios}`;

function textoSituacion(c: Cuenta) {
  if (c.situacion === "pagada") return "Pagada";
  if (c.situacion === "a_favor") return "Saldo a favor";
  if (c.dias === null) return "Sin fecha";
  if (c.dias < 0) return `Vencida hace ${plural(-c.dias, "día", "días")}`;
  return c.dias === 0 ? "Vence hoy" : `Vence en ${plural(c.dias, "día", "días")}`;
}

type Ventana =
  | { tipo: "pago"; ids: string[]; monto: string; fecha: string; metodo: string; referencia: string }
  | { tipo: "anular"; id: string; detalle: string; motivo: string }
  | { tipo: "plazo"; rnc: string; nombre: string; dias: string }
  | { tipo: "vence"; id: string; codigo: string; fecha: string; tenia: boolean };

export function PanelCuentas({ cocinas, cuentas, plazos, hoy, sinAprobar, pagadasSinAprobar, puedePagar }: {
  cocinas: Cocina[]; cuentas: Cuenta[]; plazos: [string, number][]; hoy: string;
  sinAprobar: { facturas: number; monto: number }; pagadasSinAprobar: { id: string; codigo: string }[]; puedePagar: boolean;
}) {
  const [cocina, setCocina] = useState("");
  const [vista, setVista] = useState<Vista>("deuda");
  const [suplidor, setSuplidor] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [abierta, setAbierta] = useState<string | null>(null);
  const [ventana, setVentana] = useState<Ventana | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();

  const mapaPlazos = useMemo(() => new Map(plazos), [plazos]);
  const deCocina = useMemo(() => cuentas.filter((c) => !cocina || c.cocinaId === cocina), [cuentas, cocina]);
  const t = useMemo(() => totales(deCocina), [deCocina]);
  const suplidores = useMemo(() => porSuplidor(deCocina, mapaPlazos), [deCocina, mapaPlazos]);
  const visibles = useMemo(() => {
    const b = q.trim().toLowerCase();
    return deCocina.filter((c) => enVista(c, vista) && (!suplidor || c.clave === suplidor) && (!b || [c.codigo, c.ncf, c.proveedor, c.rnc].some((x) => x?.toLowerCase().includes(b))));
  }, [deCocina, vista, suplidor, q]);
  const corto = (id: string) => cocinas.find((c) => c.id === id)?.nombreCorto ?? "";
  // Solo cuenta lo que se ve: nada se paga por estar marcado en otro filtro.
  const elegidas = visibles.filter((c) => marcadas.has(c.id) && seDebe(c));
  const pagables = visibles.filter(seDebe);
  const suma = (l: Cuenta[]) => Math.round(l.reduce((s, c) => s + c.saldo, 0) * 100) / 100;
  const nombreFiltro = suplidor ? cuentas.find((c) => c.clave === suplidor)?.proveedor : null;

  const abrir = (v: Ventana) => { setError(null); setAviso(null); setVentana(v); };
  const abrirPago = (l: Cuenta[]) => abrir({ tipo: "pago", ids: l.map((c) => c.id), monto: suma(l).toFixed(2), fecha: hoy, metodo: "", referencia: "" });
  const marcar = (id: string) => setMarcadas((m) => { const n = new Set(m); if (!n.delete(id)) n.add(id); return n; });

  const confirmar = () => {
    if (!ventana || ocupado) return;
    iniciar(async () => {
      const v = ventana;
      const r = v.tipo === "pago" ? await registrarPago({ facturas: v.ids, monto: leerMonto(v.monto), fecha: v.fecha, metodo: v.metodo, referencia: v.referencia })
        : v.tipo === "anular" ? await anularPago(v.id, v.motivo)
        : v.tipo === "plazo" ? await fijarPlazo(v.rnc, v.dias)
        : await fijarVencimiento(v.id, v.fecha);
      if (!r.ok) { setError(r.error); return; }
      if (v.tipo === "pago") setMarcadas(new Set());
      setAviso(v.tipo === "pago" ? (v.ids.length > 1 ? `Pago registrado en ${v.ids.length} facturas.` : "Pago registrado.") : v.tipo === "anular" ? "Pago anulado: ese monto vuelve a deberse." : v.tipo === "plazo" ? "Plazo guardado." : "Fecha límite guardada.");
      setVentana(null);
    });
  };

  const campo = "mt-1 w-full rounded-xl border border-linea bg-panel px-3 py-2 text-sm text-noche-800 outline-none focus:border-petroleo-400";
  const etiqueta = "block text-xs font-medium text-noche-600";
  const pagando = ventana?.tipo === "pago" ? cuentas.filter((c) => ventana.ids.includes(c.id)) : [];

  const kpis: [string, number, string, Vista, string][] = [
    ["Total por pagar", t.deuda, plural(t.facturas, "factura", "facturas"), "deuda", "text-noche-800"],
    ["Vencido", t.vencido, plural(t.vencidas, "factura", "facturas"), "vencida", t.vencidas ? "text-rojo-600" : "text-noche-800"],
    [`Vence en ${DIAS_AVISO} días`, t.pronto, plural(t.prontas, "factura", "facturas"), "por_vencer", t.prontas ? "text-ambar-600" : "text-noche-800"],
    ["Sin fecha límite", t.sinFecha, plural(t.sinFechas, "factura", "facturas"), "sin_fecha", "text-noche-800"],
  ];

  const vencimiento = (c: Cuenta) => (
    <>
      <span className={clsx("rounded-full px-2 py-0.5 text-xs font-medium", ESTILO[c.situacion])}>{textoSituacion(c)}</span>
      {seDebe(c) && <span className="mt-1 flex items-center gap-1.5 text-xs text-suave">{c.vence && <span className="num">{fecha(c.vence)}</span>}
      {puedePagar && <button type="button" onClick={() => abrir({ tipo: "vence", id: c.id, codigo: c.codigo, fecha: c.vence ?? c.sugerida ?? "", tenia: c.origenVence === "manual" })} className="inline-flex items-center gap-1 font-medium text-petroleo-700 hover:underline"><CalendarDays className="size-3.5" />{c.vence ? "Cambiar" : "Poner fecha"}</button>}</span>}
    </>
  );

  return (
    <div className="space-y-6">
      {aviso && <p role="status" className="rounded-xl bg-verde-50 px-4 py-2 text-sm text-verde-600">{aviso}</p>}
      {pagadasSinAprobar.length > 0 && (
        <p className="flex items-start gap-2 rounded-xl bg-coral-50 px-4 py-2.5 text-sm text-coral-600"><CircleAlert className="mt-0.5 size-4 shrink-0" />
          <span>Tienen un pago registrado, pero ya no están aprobadas: {pagadasSinAprobar.map((f, i) => <Fragment key={f.id}>{i > 0 && ", "}<Link className="font-medium underline" href={`/facturas/${f.id}`}>{f.codigo}</Link></Fragment>)}. Revíselas.</span></p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <select aria-label="Cocina" value={cocina} onChange={(e) => { setCocina(e.target.value); setSuplidor(null); }} className="rounded-xl border border-linea bg-panel px-3 py-2 text-sm outline-none focus:border-petroleo-400">
          <option value="">Todas las cocinas</option>
          {cocinas.map((c) => <option key={c.id} value={c.id}>{c.nombreCorto}</option>)}
        </select>
        {sinAprobar.facturas > 0 && (
          <p className="text-sm text-suave">Además hay {plural(sinAprobar.facturas, "factura", "facturas")} sin aprobar ({fmtRD2(sinAprobar.monto)}) en todas las cocinas. <Link href="/facturas" className="font-medium text-petroleo-700 hover:underline">Revisarlas</Link></p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map(([titulo, monto, detalle, v, color]) => (
          <button key={v} type="button" aria-pressed={vista === v} onClick={() => { setVista(v); setSuplidor(null); }}
            className={clsx("rounded-2xl border bg-panel p-4 text-left transition hover:border-petroleo-300 focus-visible:outline-2 focus-visible:outline-petroleo-500", vista === v ? "border-petroleo-400" : "border-linea")}>
            <p className="text-xs font-medium text-suave">{titulo}</p>
            <p className={clsx("num mt-1 text-lg font-semibold sm:text-xl", color)}>{fmtRD2(monto)}</p>
            <p className="text-xs text-suave">{detalle}</p>
          </button>
        ))}
      </div>

      {suplidores.length > 0 && (
        <Tarjeta titulo="A quién se le debe" subtitulo="El plazo son los días de crédito que da cada suplidor. Con él se calcula cuándo vence cada factura." cuerpoClassName="p-0! pt-3!">
          <div className="scroll-fino max-h-[420px] overflow-auto">
            <table className="w-full sm:min-w-[640px] text-sm">
              <thead className="text-left text-[11px] uppercase tracking-wider text-suave">
                <tr className="border-b border-linea"><th className="px-3 py-2 sm:px-5 font-medium">Suplidor</th><th className="px-3 py-2 text-right font-medium">Se le debe</th><th className="hidden sm:table-cell px-3 py-2 text-right font-medium">Vencido</th><th className="hidden sm:table-cell px-3 py-2 font-medium">Primer vencimiento</th><th className="px-3 py-2 sm:px-5 font-medium">Plazo</th></tr>
              </thead>
              <tbody>
                {suplidores.map((s) => (
                  <tr key={s.clave} className={clsx("border-b border-linea/70 last:border-0", suplidor === s.clave && "bg-petroleo-50")}>
                    <td className="px-3 py-2.5 sm:px-5"><button type="button" onClick={() => { setSuplidor(suplidor === s.clave ? null : s.clave); setVista("deuda"); }} className="text-left font-medium text-petroleo-700 hover:underline">{s.nombre}</button>
                      <span className="block text-xs text-suave">{plural(s.facturas, "factura", "facturas")}{s.rnc && <span className="hidden sm:inline"> · RNC {s.rnc}</span>}</span></td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-right font-semibold text-noche-800">{fmtRD2(s.saldo)}</td>
                    <td className={clsx("num hidden whitespace-nowrap px-3 py-2.5 text-right sm:table-cell", s.vencido ? "text-rojo-600" : "text-suave")}>{s.vencido ? fmtRD2(s.vencido) : "—"}</td>
                    <td className="num hidden whitespace-nowrap px-3 py-2.5 text-noche-700 sm:table-cell">{fecha(s.proxima)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 sm:px-5 text-noche-700">
                      {!s.rnc ? <span className="text-xs text-suave">Sin RNC</span> : <>
                        {s.plazo === null ? "" : s.plazo === 0 ? "Al contado" : plural(s.plazo, "día", "días")}
                        {puedePagar && <button type="button" onClick={() => abrir({ tipo: "plazo", rnc: s.rnc!, nombre: s.nombre, dias: s.plazo === null ? "" : String(s.plazo) })} className={clsx("text-xs font-medium text-petroleo-700 hover:underline", s.plazo !== null && "block sm:ml-2 sm:inline")}>{s.plazo === null ? "Poner plazo" : "Cambiar"}</button>}
                        {!puedePagar && s.plazo === null && "—"}
                      </>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Tarjeta>
      )}

      <Tarjeta titulo="Facturas" subtitulo={`${plural(visibles.length, "factura", "facturas")} en esta lista`} cuerpoClassName="p-0! pt-3!">
        <div className="flex flex-col gap-3 border-b border-linea px-5 pb-3 lg:flex-row lg:items-center">
          <div className="flex flex-wrap gap-1.5">
            {VISTAS.map(([v, texto]) => (
              <button key={v} type="button" aria-pressed={vista === v} onClick={() => setVista(v)}
                className={clsx("rounded-full px-3 py-1.5 text-xs font-medium transition", vista === v ? "bg-petroleo-600 text-white" : "bg-fondo text-noche-700 hover:bg-petroleo-50")}>{texto}</button>
            ))}
          </div>
          <label className="relative flex-1"><span className="sr-only">Buscar</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-suave" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por suplidor, código, NCF o RNC" className="w-full rounded-xl border border-linea py-2 pl-9 pr-3 text-sm outline-none focus:border-petroleo-400" />
          </label>
          {nombreFiltro && <button type="button" onClick={() => setSuplidor(null)} className="inline-flex items-center gap-1 self-start rounded-full bg-petroleo-50 px-3 py-1.5 text-xs font-medium text-petroleo-700">{nombreFiltro}<X className="size-3.5" aria-label="Quitar filtro" /></button>}
        </div>

        {visibles.length === 0 ? (
          <p className="px-6 py-14 text-center text-sm text-suave">
            {cuentas.length === 0 ? "Todavía no hay facturas aprobadas. Cuando apruebe una, aparecerá aquí como pendiente de pago."
              : vista === "pagadas" ? "No hay facturas pagadas con estos filtros." : "No hay facturas por pagar con estos filtros."}</p>
        ) : (
          <div className="fichas overflow-x-auto">
            {puedePagar && pagables.length > 0 && <div className="solo-ficha border-b border-linea px-4">
              <label className="flex items-center gap-2.5 text-sm text-noche-700"><input type="checkbox" checked={elegidas.length === pagables.length} onChange={(e) => setMarcadas(new Set(e.target.checked ? pagables.map((c) => c.id) : []))} />Marcar todas</label>
            </div>}
            <table className="w-full sm:min-w-[820px] text-sm">
              <thead className="text-left text-[11px] uppercase tracking-wider text-suave">
                <tr className="border-b border-linea">
                  <th className="w-10 py-2 pl-1 sm:pl-3">{puedePagar && pagables.length > 0 && <label className="inline-grid min-w-11 cursor-pointer place-items-center"><input type="checkbox" aria-label="Marcar todas" className="size-4 accent-petroleo-600" checked={elegidas.length === pagables.length} onChange={(e) => setMarcadas(new Set(e.target.checked ? pagables.map((c) => c.id) : []))} /></label>}</th>
                  <th className="px-3 py-2 font-medium">Factura</th><th className="px-3 py-2 font-medium">Cocina</th><th className="px-3 py-2 font-medium">Fecha</th><th className="px-3 py-2 font-medium">Vence</th><th className="px-3 py-2 text-right font-medium">{vista === "pagadas" ? "Pagado" : "Se debe"}</th><th className="px-5 py-2" />
                </tr>
              </thead>
              <tbody>
                {visibles.map((c) => (
                  <Fragment key={c.id}>
                    <tr className={clsx("align-top", abierta !== c.id && "border-b border-linea/70 last:border-0")}>
                      <td data-f="marca" className="py-1 pl-1 sm:pl-3">{puedePagar && seDebe(c) && <label className="inline-grid min-w-11 cursor-pointer place-items-center"><input type="checkbox" aria-label={`Marcar ${c.codigo}`} className="size-4 accent-petroleo-600" checked={marcadas.has(c.id)} onChange={() => marcar(c.id)} /></label>}</td>
                      <td data-f="titulo" className="px-3 py-2.5"><span className="font-medium text-noche-800">{c.proveedor}</span>
                        <span className="block text-xs text-suave"><Link href={`/facturas/${c.id}`} className="text-petroleo-700 hover:underline">{c.codigo}</Link> · {c.ncf ?? "sin NCF"}</span></td>
                      <td data-l="Cocina" className="whitespace-nowrap px-3 py-2.5 text-noche-700">{corto(c.cocinaId)}</td>
                      <td data-l="Fecha" className="num whitespace-nowrap px-3 py-2.5 text-noche-700">{fecha(c.emision)}</td>
                      <td data-l="Vence" className="whitespace-nowrap px-3 py-2.5">{vencimiento(c)}</td>
                      <td data-l={vista === "pagadas" ? "Pagado" : "Se debe"} className="num whitespace-nowrap px-3 py-2.5 text-right"><span className="font-semibold text-noche-800">{fmtRD2(vista === "pagadas" ? c.pagado : c.saldo)}</span>
                        {seDebe(c) && c.saldo !== c.total && <span className="block text-xs text-suave">de {fmtRD2(c.total)}</span>}
                        {c.situacion === "a_favor" && <span className="block text-xs text-dorado-600">{fmtRD2(-c.saldo)} a favor</span>}</td>
                      <td data-f="acciones" className="whitespace-nowrap px-5 py-2 text-right"><div>
                        {puedePagar && seDebe(c) && <Boton type="button" variante="secundario" className="px-3 py-1.5 text-xs" onClick={() => abrirPago([c])}>Marcar pagada</Boton>}
                        <button type="button" aria-expanded={abierta === c.id} aria-label={`Ver pagos de ${c.codigo}`} onClick={() => setAbierta(abierta === c.id ? null : c.id)} className="inline-flex items-center justify-center gap-1.5 rounded-lg p-1.5 align-middle text-suave hover:bg-fondo"><ChevronDown className={clsx("size-4 transition", abierta === c.id && "rotate-180")} /><span className="solo-ficha text-xs font-medium">Ver pagos</span></button>
                      </div></td>
                    </tr>
                    {abierta === c.id && (
                      <tr className="border-b border-linea/70"><td /><td colSpan={6} className="px-3 pb-4">
                        <div className="rounded-xl bg-fondo p-3 text-xs text-noche-700">
                          <p>Total aprobado {fmtRD2(c.total)}{c.creditos > 0 && ` · notas de crédito ${fmtRD2(c.creditos)}`} · pagado {fmtRD2(c.pagado)} · {c.saldo < 0 ? `a favor ${fmtRD2(-c.saldo)}` : `se debe ${fmtRD2(c.saldo)}`}</p>
                          {c.pagos.length === 0 ? <p className="mt-1 text-suave">No tiene pagos registrados.</p> : (
                            <ul className="mt-2 space-y-1.5">
                              {c.pagos.map((p) => (
                                <li key={p.id} className="flex flex-wrap items-center gap-x-2">
                                  <span className={clsx("num", p.anulado && "text-suave line-through")}>{fecha(p.fecha)} · {fmtRD2(p.monto)} · {METODO[p.metodo] ?? p.metodo}{p.referencia && ` · ${p.referencia}`}</span>
                                  {p.registradoPor && <span className="text-suave">Registró {p.registradoPor}</span>}
                                  {p.anulado ? <span className="text-rojo-600">Anulado: {p.motivoAnulacion}</span>
                                    : puedePagar && <button type="button" onClick={() => abrir({ tipo: "anular", id: p.id, detalle: `${fmtRD2(p.monto)} de ${c.codigo}`, motivo: "" })} className="font-medium text-rojo-600 hover:underline">Anular</button>}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </td></tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Tarjeta>

      {elegidas.length > 0 && (
        <div className="sticky bottom-20 z-20 lg:bottom-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-petroleo-700 px-5 py-3 text-white shadow-xl">
          <p className="text-sm">{plural(elegidas.length, "factura marcada", "facturas marcadas")} · <span className="num font-semibold">{fmtRD2(suma(elegidas))}</span></p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setMarcadas(new Set())} className="rounded-xl px-3 py-2 text-sm text-white/80 hover:bg-white/10">Desmarcar</button>
            <Boton type="button" variante="secundario" onClick={() => abrirPago(elegidas)}>Marcar pagadas</Boton>
          </div>
        </div>
      )}

      <DialogoConfirmacion abierto={!!ventana} peligro={ventana?.tipo === "anular"} onCancelar={() => !ocupado && setVentana(null)} onConfirmar={confirmar}
        titulo={ventana?.tipo === "pago" ? (pagando.length > 1 ? `Registrar pago de ${pagando.length} facturas` : "Registrar pago") : ventana?.tipo === "anular" ? "Anular pago" : ventana?.tipo === "plazo" ? "Plazo del suplidor" : "Fecha límite de pago"}
        textoConfirmar={ocupado ? "Guardando…" : ventana?.tipo === "pago" ? "Registrar pago" : ventana?.tipo === "anular" ? "Anular pago" : "Guardar"}
        mensaje={ventana?.tipo === "pago" ? (pagando.length > 1 ? `Se marcarán como pagadas por completo. Total: ${fmtRD2(suma(pagando))}.` : `${pagando[0]?.proveedor ?? ""} · ${pagando[0]?.codigo ?? ""}. Se debe ${fmtRD2(suma(pagando))}. Si pagó solo una parte, cambie el monto.`)
          : ventana?.tipo === "anular" ? `El pago de ${ventana.detalle} quedará tachado en el historial y ese monto volverá a deberse.`
          : ventana?.tipo === "plazo" ? `¿Cuántos días de crédito da ${ventana.nombre}? Se cuentan desde la fecha de cada factura. Escriba 0 si es al contado, o déjelo vacío para quitar el plazo.`
          : ventana?.tipo === "vence" ? `Hasta cuándo se puede pagar ${ventana.codigo}.${ventana.tenia ? " Déjela vacía para volver a usar el plazo del suplidor." : ""}` : ""}>
        {ventana?.tipo === "pago" && (
          <div className="grid grid-cols-2 gap-3">
            {pagando.length === 1 && <label className={etiqueta}>Monto pagado (RD$)<input className={clsx(campo, "num text-right")} inputMode="decimal" value={ventana.monto} onChange={(e) => setVentana({ ...ventana, monto: e.target.value })} /></label>}
            <label className={etiqueta}>Fecha del pago<input type="date" max={hoy} className={campo} value={ventana.fecha} onChange={(e) => setVentana({ ...ventana, fecha: e.target.value })} /></label>
            <label className={etiqueta}>Forma de pago
              <select className={campo} value={ventana.metodo} onChange={(e) => setVentana({ ...ventana, metodo: e.target.value })}><option value="">Elegir…</option>{Object.entries(METODO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className={clsx(etiqueta, pagando.length > 1 && "col-span-2")}>Número de referencia<input className={campo} placeholder="Opcional" maxLength={100} value={ventana.referencia} onChange={(e) => setVentana({ ...ventana, referencia: e.target.value })} /></label>
          </div>
        )}
        {ventana?.tipo === "anular" && <label className={etiqueta}>Motivo<input className={campo} maxLength={300} placeholder="Ej.: el cheque fue devuelto" value={ventana.motivo} onChange={(e) => setVentana({ ...ventana, motivo: e.target.value })} /></label>}
        {ventana?.tipo === "plazo" && <label className={etiqueta}>Días de crédito<input className={campo} inputMode="numeric" maxLength={3} placeholder="Ej.: 30" value={ventana.dias} onChange={(e) => setVentana({ ...ventana, dias: e.target.value })} /></label>}
        {ventana?.tipo === "vence" && <label className={etiqueta}>Fecha límite<input type="date" className={campo} value={ventana.fecha} onChange={(e) => setVentana({ ...ventana, fecha: e.target.value })} /></label>}
        {error && <p role="alert" className="mt-3 text-sm text-rojo-600">{error}</p>}
      </DialogoConfirmacion>
    </div>
  );
}
