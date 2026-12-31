"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import clsx from "clsx";
import {
  ArrowLeft, ArrowRight, Check, CircleAlert, CircleDashed, ExternalLink, FileText, Loader2, MessageSquareWarning, Minus, Plus, Printer, RotateCcw, RotateCw, Save, ShieldCheck, X, ZoomIn, ZoomOut,
} from "lucide-react";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import { InsigniaEstado } from "@/components/ui/Insignias";
import { ParaCocina } from "@/components/betaagro/ParaCocina";
import { TarjetaAuditoria } from "@/components/auditoria/TarjetaAuditoria";
import { ESTADO_DESDE_BD } from "@/lib/cocinas";
import { fmtFecha, fmtHora, fmtRD2, leerMonto } from "@/lib/formato";
import { cambiarDestino } from "@/lib/acciones/caja";
import { corregirFactura, decidirFactura, pedirNuevaFoto, type LineaCorregida } from "@/lib/acciones/facturas";
import { ETIQUETA_CAMPO, TIPO_DOCUMENTO, type DetalleFactura, type LineaDetalle } from "@/lib/tipos-facturas";

type Valores = DetalleFactura["valores"];
type Clave = keyof Valores;
const NUMERICOS: Clave[] = ["subtotal", "descuentos", "itbis", "total_ocr"];
const FECHAS: Clave[] = ["fecha_emision", "fecha_vencimiento"];

const GRUPOS: { titulo: string; campos: Clave[] }[] = [
  { titulo: "Suplidor (quien emite)", campos: ["nombre_proveedor", "razon_social_proveedor", "rnc_proveedor"] },
  { titulo: "Comprador (a quien se factura)", campos: ["razon_social_comprador", "rnc_comprador"] },
  { titulo: "Comprobante", campos: ["ncf", "numero_factura", "tipo_comprobante", "fecha_emision", "fecha_vencimiento"] },
  { titulo: "Montos", campos: ["subtotal", "descuentos", "itbis", "total_ocr"] },
];

const aTexto = (v: string | number | null | undefined) => (v === null || v === undefined ? "" : String(v));
const fechaLarga = (iso: string) => `${fmtFecha(iso)} ${iso.slice(0, 4)}, ${fmtHora(iso)}`;

function ChipConfianza({ valor }: { valor: number | null | undefined }) {
  if (valor === null || valor === undefined) return null;
  const c = valor >= 85 ? "bg-verde-50 text-verde-600" : valor >= 60 ? "bg-ambar-50 text-ambar-600" : "bg-rojo-50 text-rojo-600";
  return <span className={clsx("shrink-0 rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums", c)} title="Confianza de la lectura">{Math.round(valor)} %</span>;
}

function Visor({ doc, facturaId }: { doc: DetalleFactura["documento"]; facturaId?: string }) {
  const [zoom, setZoom] = useState(1);
  const [giro, setGiro] = useState(0);
  if (!doc.url) {
    return (
      <div className="grid h-full min-h-[420px] place-items-center rounded-2xl border border-dashed border-petroleo-200 bg-panel p-8 text-center text-sm text-suave">
        <div><FileText className="mx-auto mb-2 size-8 text-petroleo-300" />{doc.id.startsWith("demo") ? "Factura de demostración: no hay imagen original." : "No se pudo abrir el documento original."}</div>
      </div>
    );
  }
  return (
    <div className="flex h-full min-h-[420px] flex-col overflow-hidden rounded-2xl border border-linea bg-noche-900">
      <div className="flex items-center gap-1 border-b border-white/10 px-3 py-2 text-white">
        <span className="min-w-0 flex-1 truncate text-xs text-white/70">{doc.nombre}</span>
        {doc.tipo !== "application/pdf" && <>
          <button className="grid size-8 place-items-center rounded-lg hover:bg-white/10" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} aria-label="Alejar"><ZoomOut className="size-4" /></button>
          <span className="w-10 text-center text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
          <button className="grid size-8 place-items-center rounded-lg hover:bg-white/10" onClick={() => setZoom((z) => Math.min(4, z + 0.25))} aria-label="Acercar"><ZoomIn className="size-4" /></button>
          <button className="grid size-8 place-items-center rounded-lg hover:bg-white/10" onClick={() => setGiro((g) => (g + 90) % 360)} aria-label="Girar"><RotateCw className="size-4" /></button>
        </>}
        {!doc.id.startsWith("demo") && facturaId && <a href={`/api/imprimir?factura=${facturaId}`} target="_blank" rel="noreferrer" className="grid size-8 place-items-center rounded-lg hover:bg-white/10" aria-label="Imprimir factura (A4)" title="Imprimir factura (A4)"><Printer className="size-4" /></a>}
        <a href={doc.url} target="_blank" rel="noreferrer" className="grid size-8 place-items-center rounded-lg hover:bg-white/10" aria-label="Abrir original"><ExternalLink className="size-4" /></a>
      </div>
      {doc.tipo === "application/pdf"
        ? <iframe src={doc.url} title={doc.nombre} className="min-h-[70vh] flex-1 bg-panel" />
        : (
          <div className="min-h-[70vh] flex-1 overflow-auto p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={doc.url} alt={`Original: ${doc.nombre}`} style={{ width: `${zoom * 100}%`, transform: `rotate(${giro}deg)` }} className="mx-auto max-w-none origin-center transition-transform" />
          </div>
        )}
    </div>
  );
}

export function RevisionFactura({ f, demo }: { f: DetalleFactura; demo: boolean }) {
  const decidida = f.estado === "aprobada" || f.estado === "rechazada";
  const editable = !demo && f.permisos.corregir && !decidida;
  const inicial = useMemo(() => Object.fromEntries(Object.entries(f.valores).map(([k, v]) => [k, aTexto(v)])) as Record<Clave, string>, [f.valores]);
  const [valores, setValores] = useState(inicial);
  const [lineas, setLineas] = useState<LineaDetalle[]>(f.lineas);
  const [motivo, setMotivo] = useState("");
  const [mensaje, setMensaje] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [ocupado, iniciar] = useTransition();
  const [decision, setDecision] = useState<{ estado: "pendiente_revision" | "datos_incompletos" | "documento_ilegible" | "aprobada" | "rechazada"; motivo: string; total: string } | null>(null);
  const [excepcion, setExcepcion] = useState("");
  const [foto, setFoto] = useState("");

  const cambiosCampos = useMemo(() => {
    const c: Record<string, string | number | null> = {};
    for (const k of Object.keys(valores) as Clave[]) {
      if (valores[k] === inicial[k]) continue;
      c[k] = NUMERICOS.includes(k) ? leerMonto(valores[k]) : valores[k].trim() || null;
    }
    return c;
  }, [valores, inicial]);

  const cambiosLineas = useMemo(() => {
    const out: LineaCorregida[] = [];
    for (const l of lineas) {
      const o = f.lineas.find((x) => x.linea === l.linea);
      const d: LineaCorregida = { linea: l.linea };
      let hay = false;
      for (const k of ["descripcion", "unidad", "cantidad", "precio_unitario", "subtotal", "anulada"] as const) {
        if (!o || o[k] !== l[k]) { (d as Record<string, unknown>)[k] = l[k]; hay = true; }
      }
      if (hay) out.push(d);
    }
    return out;
  }, [lineas, f.lineas]);

  const hayCambios = Object.keys(cambiosCampos).length > 0 || cambiosLineas.length > 0;
  const montoInvalido = NUMERICOS.some((k) => valores[k].trim() !== "" && leerMonto(valores[k]) === null);

  const guardar = () => iniciar(async () => {
    setMensaje(null);
    const r = await corregirFactura(f.id, cambiosCampos, cambiosLineas, motivo);
    if (!r.ok) { setMensaje({ tipo: "error", texto: r.error }); return; }
    setMotivo("");
    setMensaje({ tipo: "ok", texto: `Se guardaron ${r.datos} cambio(s) con su motivo en el historial.` });
  });

  const decidir = () => decision && iniciar(async () => {
    setMensaje(null);
    const total = decision.estado === "aprobada" ? leerMonto(decision.total) ?? undefined : undefined;
    const r = await decidirFactura(f.id, decision.estado, decision.motivo, total, f.semanaCerrada ? excepcion : undefined);
    if (!r.ok) { setMensaje({ tipo: "error", texto: r.error }); return; }
    setDecision(null); setExcepcion("");
    window.scrollTo({ top: 0 }); // el resultado y «Siguiente factura» están arriba
    setMensaje({ tipo: "ok", texto: f.semanaCerrada ? "Decisión registrada como excepción autorizada de una semana cerrada." : "Decisión registrada." + (r.datos.alertas ? ` También se ${r.datos.alertas === 1 ? "cerró 1 alerta" : `cerraron ${r.datos.alertas} alertas`} de esta factura.` : "") });
  });

  const cambiarA = () => iniciar(async () => {
    setMensaje(null);
    const nuevo = f.destino === "caja_chica" ? "suplidor" : "caja_chica";
    const r = await cambiarDestino(f.documento.id, f.id, nuevo);
    setMensaje(r.ok ? { tipo: "ok", texto: nuevo === "suplidor" ? "La factura pasó a suplidores y ya no se descuenta de la caja chica." : "La factura pasó a la caja chica de la cocina." } : { tipo: "error", texto: r.error });
  });

  const enviarFoto = () => iniciar(async () => {
    setMensaje(null);
    const r = await pedirNuevaFoto(f.id, foto);
    if (!r.ok) { setMensaje({ tipo: "error", texto: r.error }); return; }
    setFoto("");
    setMensaje({ tipo: "ok", texto: "Se pidió la foto nueva; el encargado la verá en su portal." });
  });

  const cambiarLinea = (linea: number, k: keyof LineaDetalle, v: string | boolean) => setLineas((ls) => ls.map((l) => l.linea !== linea ? l : {
    ...l, [k]: typeof v === "boolean" ? v : k === "descripcion" || k === "unidad" ? (v || null) : leerMonto(v),
  }));
  const agregarLinea = () => setLineas((ls) => [...ls, { linea: Math.max(0, ...ls.map((l) => l.linea)) + 1, descripcion: null, cantidad: null, unidad: null, precio_unitario: null, subtotal: null, itbis: null, descuento: null, anulada: false, confianza: null }]);

  const sumaLineas = lineas.filter((l) => !l.anulada).reduce((a, l) => a + (l.subtotal ?? 0), 0);
  const avisos = [
    ...(f.ocr.legible === false ? [`Documento ilegible: ${f.ocr.motivoIlegible ?? "no se pudieron leer los datos principales."}`] : []),
    ...(f.ocr.faltantes.length ? [`No se leyó: ${f.ocr.faltantes.join(", ")}.`] : []),
    ...f.ocr.avisos,
  ];

  return (
    <div className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/facturas" className="toque inline-flex items-center gap-1.5 text-sm font-medium text-petroleo-700 hover:underline"><ArrowLeft className="size-4" /> Facturas</Link>
        <span className="text-suave">/</span>
        <h1 className="font-mono text-xl font-semibold text-noche-800">{f.codigo}</h1>
        <InsigniaEstado estado={ESTADO_DESDE_BD[f.estado] ?? "Pendiente de revisión"} />
        {f.fueraDePlazo && <span className="rounded-full bg-coral-50 px-2 py-0.5 text-[11px] font-semibold text-coral-600">Recibida fuera de plazo</span>}
        {f.siguiente && !decidida && <EnlaceSiguiente f={f} />}
      </div>
      <p className="-mt-2 text-sm text-suave">
        {f.cocinaNombre} · enviada por {f.encargado || "—"} el {fechaLarga(f.recibido)}
        {f.ocr.motor && <> · leída con {f.ocr.motor}{f.ocr.respaldo && " (modelo de respaldo)"}</>}
        {f.ocr.tipoDocumento && <> · {TIPO_DOCUMENTO[f.ocr.tipoDocumento] ?? f.ocr.tipoDocumento}</>}
      </p>

      {f.destino && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-linea bg-panel px-4 py-3 text-sm text-noche-800">
          <span>{f.destino === "caja_chica" ? <>Va a la <Link href="/caja-chica" className="font-semibold text-petroleo-700 underline">caja chica</Link> de {f.cocinaNombre}.</> : <>Va a <Link href="/cuentas-por-pagar" className="font-semibold text-petroleo-700 underline">suplidores</Link>: se paga por Cuentas por pagar.</>}</span>
          {f.permisos.destino && !f.compra && <Boton variante="secundario" className="min-h-11" disabled={ocupado} onClick={cambiarA}>{f.destino === "caja_chica" ? "Pasar a suplidores" : "Pasar a caja chica"}</Boton>}
        </div>
      )}
      {f.compra && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-linea bg-panel px-4 py-3 text-sm text-noche-800">
          <span>Está en el renglón de <Link href="/betaagro" className="font-semibold text-petroleo-700 underline">Betaagro</Link>.</span>
          <div className="w-full sm:w-64"><ParaCocina documentoId={f.documento.id} valor={f.compra.paraCocina} cocinas={f.compra.cocinas} puede={f.permisos.corregir || f.permisos.procesar} /></div>
        </div>
      )}
      {demo && <p className="rounded-xl bg-dorado-100 px-4 py-2.5 text-sm text-noche-700">Modo demostración: los datos son ficticios y las acciones están desactivadas.</p>}
      {mensaje && <p role="status" className={clsx("rounded-xl px-4 py-2.5 text-sm", mensaje.tipo === "ok" ? "bg-verde-50 text-verde-600" : "bg-rojo-50 text-rojo-600")}>{mensaje.texto}</p>}
      {decidida && !demo && (f.siguiente
        ? <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-petroleo-200 bg-petroleo-50 px-4 py-3 text-sm text-noche-800"><span>{f.porRevisar === 1 ? "Queda 1 factura por revisar." : `Quedan ${f.porRevisar} facturas por revisar.`}</span><EnlaceSiguiente f={f} principal /></div>
        : <p className="rounded-2xl bg-verde-50 px-4 py-3 text-sm text-verde-600">No quedan más facturas por revisar.</p>)}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0 xl:sticky xl:top-20 xl:self-start"><Visor doc={f.documento} facturaId={f.id} /></div>

        <div className="min-w-0 space-y-5">
          {!demo && <TarjetaAuditoria facturaId={f.id} auditoria={f.auditoria} puedeAuditar={f.permisos.revisar} decidida={decidida} />}
          {(avisos.length > 0 || f.ocr.observaciones.length > 0 || f.ocr.duplicadoDe || f.reemplazaA || f.reemplazadaPor) && (
            <div className="space-y-2 rounded-2xl border border-coral-500/30 bg-coral-50/60 p-4 text-sm">
              {avisos.map((a, i) => <p key={i} className="flex gap-2 text-noche-800"><CircleAlert className="mt-0.5 size-4 shrink-0 text-coral-600" />{a}</p>)}
              {f.ocr.observaciones.map((a, i) => <p key={`o${i}`} className="flex gap-2 text-noche-700"><MessageSquareWarning className="mt-0.5 size-4 shrink-0 text-coral-500" />{a}</p>)}
              {f.reemplazaA && <p className="text-noche-700">Esta foto corrige a <Link className="font-mono font-semibold text-petroleo-700 underline" href={`/facturas/${f.reemplazaA.id}`}>{f.reemplazaA.codigo}</Link>.</p>}
              {f.reemplazadaPor && <p className="text-noche-700">Hay una foto nueva para esta factura: <Link className="font-mono font-semibold text-petroleo-700 underline" href={`/facturas/${f.reemplazadaPor.id}`}>{f.reemplazadaPor.codigo}</Link>.</p>}
            </div>
          )}

          {f.ocr.verificaciones.length > 0 && (
            <Tarjeta titulo="Comparación de valores" subtitulo="Cálculos hechos con los números leídos; ninguno se completa por cuenta propia.">
              <ul className="space-y-2 text-sm">
                {f.ocr.verificaciones.map((v, i) => (
                  <li key={i} className="flex gap-2.5">
                    {v.resultado === "coincide" ? <Check className="mt-0.5 size-4 shrink-0 text-verde-600" /> : v.resultado === "no_coincide" ? <X className="mt-0.5 size-4 shrink-0 text-rojo-600" /> : <CircleDashed className="mt-0.5 size-4 shrink-0 text-suave" />}
                    <span><span className="font-medium text-noche-800">{v.regla}</span> <span className="text-suave">— {v.detalle}</span></span>
                  </li>
                ))}
              </ul>
            </Tarjeta>
          )}

          <Tarjeta titulo="Datos de la factura" subtitulo={editable ? "Corrija mirando el original. Cada cambio queda registrado con su motivo." : decidida ? "La factura ya tiene una decisión. Para corregirla, use «Cambiar la decisión» más abajo." : "Solo lectura."}
            accion={f.confianza !== null ? <span className="text-xs text-suave">Confianza general <ChipConfianza valor={f.confianza} /></span> : undefined}>
            <div className="min-w-0 space-y-5">
              {GRUPOS.map((g) => (
                <fieldset key={g.titulo}>
                  <legend className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-dorado-600">{g.titulo}</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {g.campos.map((k) => {
                      const ocr = f.ocr.campos[k];
                      const leido = aTexto(ocr?.valor);
                      const difiere = ocr && leido !== valores[k] && !(NUMERICOS.includes(k) && leerMonto(valores[k]) === (ocr.valor as number | null));
                      return (
                        <label key={k} className="block">
                          <span className="mb-1 flex items-center justify-between gap-2 text-xs font-medium text-noche-600">{ETIQUETA_CAMPO[k]}<ChipConfianza valor={ocr?.confianza} /></span>
                          <input
                            type={FECHAS.includes(k) ? "date" : "text"} inputMode={NUMERICOS.includes(k) ? "decimal" : undefined}
                            value={valores[k]} disabled={!editable} onChange={(e) => setValores((v) => ({ ...v, [k]: e.target.value }))}
                            className={clsx("w-full rounded-xl border bg-panel px-3 py-2 text-sm text-noche-800 outline-none focus:border-petroleo-400 disabled:bg-fondo",
                              valores[k] === "" ? "border-ambar-500/50" : "border-linea", (k.startsWith("rnc") || k === "ncf") && "font-mono")}
                            placeholder={valores[k] === "" ? "No leído" : undefined}
                          />
                          {difiere && <span className="mt-1 block text-[11px] text-suave">Se leyó: <span className="font-mono">{leido || "nada"}</span></span>}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              ))}
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-noche-600">{ETIQUETA_CAMPO.categoria_id}</span>
                <select value={valores.categoria_id} disabled={!editable} onChange={(e) => setValores((v) => ({ ...v, categoria_id: e.target.value }))}
                  className="w-full rounded-xl border border-linea bg-panel px-3 py-2 text-sm disabled:bg-fondo">
                  <option value="">Sin categoría</option>
                  {f.categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                </select>
              </label>
            </div>
          </Tarjeta>

          <Tarjeta titulo="Detalle de productos" subtitulo={lineas.length ? `Suma de líneas vigentes: ${fmtRD2(sumaLineas)}` : "No se leyeron líneas de detalle."}
            accion={editable ? <Boton variante="secundario" className="px-3 py-1.5 text-xs" onClick={agregarLinea}><Plus className="size-3.5" /> Agregar línea</Boton> : undefined}
            cuerpoClassName="p-0 pt-3">
            {lineas.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="bg-fondo text-left text-[11px] uppercase tracking-wider text-suave">
                    <tr><th className="px-3 py-2">#</th><th className="px-2 py-2">Descripción</th><th className="px-2 py-2 text-right">Cant.</th><th className="px-2 py-2">Unidad</th><th className="px-2 py-2 text-right">Precio</th><th className="px-2 py-2 text-right">Importe</th><th className="px-3 py-2 text-center">Anular</th></tr>
                  </thead>
                  <tbody className="divide-y divide-linea">
                    {lineas.map((l) => {
                      const calc = l.cantidad !== null && l.precio_unitario !== null ? l.cantidad * l.precio_unitario - (l.descuento ?? 0) : null;
                      const descuadre = calc !== null && l.subtotal !== null && Math.abs(calc - l.subtotal) > 1 && !(l.itbis !== null && Math.abs(calc + l.itbis - l.subtotal) <= 1);
                      const celda = "w-full rounded-lg border border-transparent bg-transparent px-1.5 py-1 outline-none focus:border-petroleo-300 focus:bg-panel disabled:text-noche-700";
                      return (
                        <tr key={l.linea} className={clsx(l.anulada && "opacity-45 line-through", descuadre && "bg-rojo-50/50")}>
                          <td className="px-3 py-1.5 text-xs text-suave">{l.linea} <ChipConfianza valor={l.confianza} /></td>
                          <td className="px-2 py-1.5"><input className={celda} disabled={!editable} defaultValue={l.descripcion ?? ""} onBlur={(e) => cambiarLinea(l.linea, "descripcion", e.target.value)} aria-label={`Descripción línea ${l.linea}`} /></td>
                          <td className="w-20 px-2 py-1.5"><input className={clsx(celda, "text-right tabular-nums")} disabled={!editable} defaultValue={aTexto(l.cantidad)} onBlur={(e) => cambiarLinea(l.linea, "cantidad", e.target.value)} aria-label={`Cantidad línea ${l.linea}`} /></td>
                          <td className="w-20 px-2 py-1.5"><input className={celda} disabled={!editable} defaultValue={l.unidad ?? ""} onBlur={(e) => cambiarLinea(l.linea, "unidad", e.target.value)} aria-label={`Unidad línea ${l.linea}`} /></td>
                          <td className="w-28 px-2 py-1.5"><input className={clsx(celda, "text-right tabular-nums")} disabled={!editable} defaultValue={aTexto(l.precio_unitario)} onBlur={(e) => cambiarLinea(l.linea, "precio_unitario", e.target.value)} aria-label={`Precio línea ${l.linea}`} /></td>
                          <td className="w-28 px-2 py-1.5"><input className={clsx(celda, "text-right tabular-nums", descuadre && "text-rojo-600")} disabled={!editable} defaultValue={aTexto(l.subtotal)} onBlur={(e) => cambiarLinea(l.linea, "subtotal", e.target.value)} aria-label={`Importe línea ${l.linea}`} title={descuadre && calc !== null ? `Cantidad × precio = ${fmtRD2(calc)}` : undefined} /></td>
                          <td className="px-3 py-1.5 text-center"><label className="inline-grid min-w-11 cursor-pointer place-items-center"><input type="checkbox" disabled={!editable} checked={l.anulada} onChange={(e) => cambiarLinea(l.linea, "anulada", e.target.checked)} className="size-4 accent-rojo-500" aria-label={`Anular línea ${l.linea}`} /></label></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div className="h-3" />
          </Tarjeta>

          {editable && (
            <div className="sticky bottom-20 z-10 lg:bottom-3 flex flex-col gap-2 rounded-2xl border border-linea bg-panel/95 p-3 shadow-lg backdrop-blur sm:flex-row sm:items-center">
              <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo de la corrección (obligatorio)"
                className="flex-1 rounded-xl border border-linea px-3 py-2 text-sm outline-none focus:border-petroleo-400" />
              <Boton onClick={guardar} disabled={!hayCambios || !motivo.trim() || montoInvalido || ocupado}>
                {ocupado ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Guardar correcciones
              </Boton>
              {montoInvalido && <span className="text-xs text-rojo-600">Revise los montos: use solo números.</span>}
            </div>
          )}

          {!demo && (f.permisos.revisar || f.permisos.aprobar) && !decidida && (!f.semanaCerrada || f.permisos.excepcion) && (
            <Tarjeta titulo="Decisión de administración" subtitulo="La lectura automática es una recomendación. La aprobación final es de administración y exige los datos fiscales completos.">
              <div className="flex flex-wrap gap-2">
                {f.permisos.revisar && <>
                  <Boton variante="secundario" onClick={() => setDecision({ estado: "pendiente_revision", motivo: "", total: "" })}>Pendiente de revisión</Boton>
                  <Boton variante="secundario" onClick={() => setDecision({ estado: "datos_incompletos", motivo: "", total: "" })}>Datos incompletos</Boton>
                  <Boton variante="secundario" onClick={() => setDecision({ estado: "documento_ilegible", motivo: "", total: "" })}>Ilegible</Boton>
                </>}
                {f.permisos.aprobar && <>
                  <Boton onClick={() => setDecision({ estado: "aprobada", motivo: "", total: valores.total_ocr })} className="bg-verde-600 hover:bg-verde-500"><ShieldCheck className="size-4" /> Aprobar</Boton>
                  <Boton variante="peligro" onClick={() => setDecision({ estado: "rechazada", motivo: "", total: "" })}>Rechazar</Boton>
                </>}
              </div>
              {decision && (
                <div className="mt-4 space-y-3 rounded-xl border border-linea bg-fondo p-4">
                  <p className="text-sm font-medium text-noche-800">Marcar como «{ESTADO_DESDE_BD[decision.estado]}»</p>
                  {hayCambios && <p className="text-xs text-coral-600">Tiene correcciones sin guardar. Guárdelas antes de decidir.</p>}
                  {f.semanaCerrada && (
                    <label className="block rounded-xl bg-dorado-100 p-3 text-xs font-medium text-noche-700">La semana de esta factura ya está cerrada. La decisión quedará registrada como excepción autorizada. Motivo de la excepción (obligatorio)
                      <textarea value={excepcion} onChange={(e) => setExcepcion(e.target.value)} rows={2} className="mt-1 w-full rounded-xl border border-linea bg-panel px-3 py-2 text-sm" />
                    </label>
                  )}
                  {decision.estado === "aprobada" && (
                    <label className="block text-xs font-medium text-noche-600">Total aprobado (RD$)
                      <input value={decision.total} onChange={(e) => setDecision({ ...decision, total: e.target.value })} inputMode="decimal" className="mt-1 w-full rounded-xl border border-linea bg-panel px-3 py-2 text-sm tabular-nums" />
                    </label>
                  )}
                  <label className="block text-xs font-medium text-noche-600">Motivo {decision.estado === "aprobada" ? "(opcional)" : decision.estado === "pendiente_revision" ? "(obligatorio)" : "(obligatorio; el encargado lo verá en su portal)"}
                    <textarea value={decision.motivo} onChange={(e) => setDecision({ ...decision, motivo: e.target.value })} rows={2} className="mt-1 w-full rounded-xl border border-linea bg-panel px-3 py-2 text-sm" />
                  </label>
                  <div className="flex gap-2">
                    <Boton onClick={decidir} disabled={ocupado || hayCambios || (f.semanaCerrada && excepcion.trim().length < 10) || (decision.estado !== "aprobada" && !decision.motivo.trim()) || (decision.estado === "aprobada" && leerMonto(decision.total) === null)}>
                      {ocupado ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Confirmar
                    </Boton>
                    <Boton variante="fantasma" onClick={() => setDecision(null)}>Cancelar</Boton>
                  </div>
                </div>
              )}
            </Tarjeta>
          )}

          {!demo && decidida && f.permisos.aprobar && (!f.semanaCerrada || f.permisos.excepcion) && (
            <Tarjeta titulo="¿Se equivocó al decidir?" subtitulo="La factura vuelve a revisión para corregirla y decidir de nuevo. La decisión anterior y el motivo quedan en el historial.">
              {!decision ? (
                <Boton variante="secundario" onClick={() => setDecision({ estado: "pendiente_revision", motivo: "", total: "" })}><RotateCcw className="size-4" /> Cambiar la decisión</Boton>
              ) : (
                <div className="space-y-3">
                  {f.estado === "aprobada" && <p className="text-sm text-coral-600">Mientras esté en revisión, su monto no contará como gasto aprobado.</p>}
                  {f.semanaCerrada && (
                    <label className="block rounded-xl bg-dorado-100 p-3 text-xs font-medium text-noche-700">La semana ya está cerrada: el cambio quedará como excepción autorizada. Motivo de la excepción (mínimo 10 letras)
                      <textarea value={excepcion} onChange={(e) => setExcepcion(e.target.value)} rows={2} className="mt-1 w-full rounded-xl border border-linea bg-panel px-3 py-2 text-sm" />
                    </label>
                  )}
                  <label className="block text-xs font-medium text-noche-600">¿Por qué cambia la decisión? (obligatorio)
                    <textarea value={decision.motivo} onChange={(e) => setDecision({ ...decision, motivo: e.target.value })} rows={2} className="mt-1 w-full rounded-xl border border-linea bg-panel px-3 py-2 text-sm" />
                  </label>
                  <div className="flex gap-2">
                    <Boton onClick={decidir} disabled={ocupado || !decision.motivo.trim() || (f.semanaCerrada && excepcion.trim().length < 10)}>
                      {ocupado ? <Loader2 className="size-4 animate-spin" /> : <RotateCcw className="size-4" />} Volver a revisión
                    </Boton>
                    <Boton variante="fantasma" onClick={() => setDecision(null)}>Cancelar</Boton>
                  </div>
                </div>
              )}
            </Tarjeta>
          )}

          {!demo && f.permisos.revisar && !decidida && f.deEncargado && (
            <Tarjeta titulo="Pedir una foto nueva al encargado" subtitulo="Le llega como observación en su portal, con la opción de reenviar el documento.">
              <textarea value={foto} onChange={(e) => setFoto(e.target.value)} rows={2} placeholder="Ej.: La foto está cortada abajo; envíe la factura completa con el total visible."
                className="w-full rounded-xl border border-linea px-3 py-2 text-sm outline-none focus:border-petroleo-400" />
              <div className="mt-2 flex justify-end"><Boton variante="secundario" onClick={enviarFoto} disabled={!foto.trim() || ocupado}><MessageSquareWarning className="size-4" /> Enviar solicitud</Boton></div>
            </Tarjeta>
          )}

          <Historial f={f} />
        </div>
      </div>
    </div>
  );
}

function EnlaceSiguiente({ f, principal }: { f: DetalleFactura; principal?: boolean }) {
  return (
    <Link href={`/facturas/${f.siguiente!.id}`} className={clsx("inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium", principal ? "bg-petroleo-600 text-white hover:bg-petroleo-700" : "ml-auto border border-linea bg-panel text-petroleo-700 hover:bg-petroleo-50")}>
      Siguiente factura <ArrowRight className="size-4" />
    </Link>
  );
}

function Historial({ f }: { f: DetalleFactura }) {
  const [pestana, setPestana] = useState<"correcciones" | "decisiones" | "lecturas" | "observaciones">("correcciones");
  const pestanas = [
    { id: "correcciones", etiqueta: "Correcciones", n: f.correcciones.length },
    { id: "decisiones", etiqueta: "Decisiones", n: f.decisiones.length },
    { id: "lecturas", etiqueta: "Lecturas", n: f.lecturas.length },
    { id: "observaciones", etiqueta: "Observaciones", n: f.observaciones.length },
  ] as const;
  const vacio = <p className="text-sm text-suave">Sin registros.</p>;
  return (
    <Tarjeta titulo="Historial" subtitulo="Registro inalterable: nada de lo anotado aquí se puede editar ni borrar.">
      <div className="mb-3 flex flex-wrap gap-1.5">
        {pestanas.map((p) => (
          <button key={p.id} onClick={() => setPestana(p.id)} className={clsx("rounded-full px-3 py-1 text-xs font-medium", pestana === p.id ? "bg-petroleo-600 text-white" : "bg-fondo text-noche-600")}>
            {p.etiqueta} <span className="tabular-nums opacity-70">{p.n}</span>
          </button>
        ))}
      </div>
      {pestana === "correcciones" && (f.correcciones.length === 0 ? vacio : (
        <ul className="space-y-2.5 text-sm">
          {f.correcciones.map((c, i) => (
            <li key={i} className="border-l-2 border-petroleo-200 pl-3">
              <p className="text-noche-800"><strong>{ETIQUETA_CAMPO[c.campo] ?? c.campo}</strong>{c.linea !== null && ` (línea ${c.linea})`}: <span className="font-mono text-suave line-through">{c.anterior ?? "vacío"}</span> <Minus className="inline size-3" /> <span className="font-mono">{c.nuevo ?? "vacío"}</span></p>
              <p className="text-xs text-suave">{c.usuario} · {fechaLarga(c.fecha)} · «{c.motivo}»{c.valorOcr !== null && ` · se leyó: ${c.valorOcr}`}</p>
            </li>
          ))}
        </ul>
      ))}
      {pestana === "decisiones" && (f.decisiones.length === 0 ? vacio : (
        <ul className="space-y-2.5 text-sm">
          {f.decisiones.map((d, i) => (
            <li key={i} className="border-l-2 border-dorado-300 pl-3">
              <p className="text-noche-800">{ESTADO_DESDE_BD[d.anterior]} → <strong>{ESTADO_DESDE_BD[d.nuevo]}</strong>{d.total !== null && ` · total aprobado ${fmtRD2(d.total)}`}</p>
              <p className="text-xs text-suave">{d.usuario} · {fechaLarga(d.fecha)}{d.motivo && ` · «${d.motivo}»`}</p>
            </li>
          ))}
        </ul>
      ))}
      {pestana === "lecturas" && (f.lecturas.length === 0 ? vacio : (
        <ul className="space-y-2 text-sm">
          {f.lecturas.map((l, i) => (
            <li key={i} className="flex flex-wrap gap-x-2 text-noche-700">
              <span className="font-medium">Intento {l.intento}</span><span className="text-suave">{l.motor}</span><span>{l.estado}</span>
              <span className="text-xs text-suave">{fechaLarga(l.iniciado)}</span>
              {l.error && <span className="w-full text-xs text-rojo-600">{l.error}</span>}
            </li>
          ))}
        </ul>
      ))}
      {pestana === "observaciones" && (f.observaciones.length === 0 ? vacio : (
        <ul className="space-y-2.5 text-sm">
          {f.observaciones.map((o, i) => (
            <li key={i} className={clsx("border-l-2 pl-3", o.esRespuesta ? "border-verde-500/50" : "border-coral-500/50")}>
              <p className="text-noche-800">{o.texto}</p>
              <p className="text-xs text-suave">{o.esRespuesta ? "Respuesta del encargado" : o.autor} · {fechaLarga(o.fecha)}</p>
            </li>
          ))}
        </ul>
      ))}
    </Tarjeta>
  );
}
