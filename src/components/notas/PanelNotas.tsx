"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import clsx from "clsx";
import { Check, Loader2, Plus, X } from "lucide-react";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import type { Cocina } from "@/lib/cocinas";
import { fmtFecha, fmtRD, leerMonto } from "@/lib/formato";
import { decidirNota, registrarNota } from "@/lib/acciones/notas";
import type { FacturaElegible, FilaNota } from "@/lib/datos-notas";

const TIPO: Record<string, string> = { nota_credito: "Nota de crédito", devolucion: "Devolución", anulacion: "Anulación", ajuste: "Ajuste" };
const ESTADO: Record<string, { t: string; c: string }> = {
  pendiente_revision: { t: "Pendiente", c: "bg-ambar-50 text-ambar-600" }, aprobada: { t: "Aprobada", c: "bg-verde-50 text-verde-600" }, rechazada: { t: "Rechazada", c: "bg-rojo-50 text-rojo-600" },
};
const fmt2 = (n: number) => `RD$${n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;

export function PanelNotas({ cocinas, notas, elegibles, puede, hoy }: { cocinas: Cocina[]; notas: FilaNota[]; elegibles: FacturaElegible[]; puede: { registrar: boolean; decidir: boolean }; hoy: string }) {
  const [abierto, setAbierto] = useState(false);
  const [buscar, setBuscar] = useState("");
  const [facturaId, setFacturaId] = useState<string | null>(null);
  const [form, setForm] = useState({ tipo: "nota_credito", ncf: "", fecha: hoy, monto: "", motivo: "" });
  const [decision, setDecision] = useState<{ id: string; estado: "aprobada" | "rechazada"; motivo: string } | null>(null);
  const [mensaje, setMensaje] = useState<{ ok: boolean; t: string } | null>(null);
  const [ocupado, iniciar] = useTransition();
  const cocina = (id: string) => cocinas.find((c) => c.id === id);
  const fact = elegibles.find((f) => f.id === facturaId) ?? null;
  const resultados = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    if (!q) return [];
    return elegibles.filter((f) => [f.codigo, f.ncf, f.proveedor].some((x) => x?.toLowerCase().includes(q))).slice(0, 8);
  }, [buscar, elegibles]);
  const disponible = fact ? Math.max(0, (fact.total ?? 0) - fact.acreditado) : 0;

  // Resumen por factura: bruto, créditos aprobados, neto
  const porFactura = useMemo(() => {
    const m = new Map<string, { f: FilaNota["factura"]; cocinaId: string; aprobados: number; pendientes: number }>();
    for (const n of notas) {
      const e = m.get(n.factura.id) ?? { f: n.factura, cocinaId: n.cocinaId, aprobados: 0, pendientes: 0 };
      if (n.estado === "aprobada") e.aprobados += n.monto; else if (n.estado === "pendiente_revision") e.pendientes += n.monto;
      m.set(n.factura.id, e);
    }
    return [...m.values()];
  }, [notas]);

  const registrar = () => iniciar(async () => {
    if (!fact) return;
    const monto = form.tipo === "anulacion" ? disponible : leerMonto(form.monto) ?? NaN;
    const r = await registrarNota({ facturaId: fact.id, tipo: form.tipo, ncf: form.ncf, ncfModificado: fact.ncf ?? "", fecha: form.fecha, monto, motivo: form.motivo });
    if (r.ok) { setMensaje({ ok: true, t: "Registrada. Queda pendiente hasta que administración la apruebe." }); setAbierto(false); setFacturaId(null); setBuscar(""); setForm({ tipo: "nota_credito", ncf: "", fecha: hoy, monto: "", motivo: "" }); }
    else setMensaje({ ok: false, t: r.error });
  });
  const decidir = () => iniciar(async () => {
    if (!decision) return;
    const r = await decidirNota(decision.id, decision.estado, decision.motivo);
    setMensaje(r.ok ? { ok: true, t: decision.estado === "aprobada" ? "Nota aprobada: se descuenta del gasto aprobado." : "Nota rechazada." } : { ok: false, t: r.error });
    if (r.ok) setDecision(null);
  });
  const campo = "w-full rounded-xl border border-linea px-3 py-2 text-sm outline-none focus:border-petroleo-400";

  return (
    <div className="space-y-6">
      {mensaje && <p className={clsx("rounded-xl px-4 py-2 text-sm", mensaje.ok ? "bg-verde-50 text-verde-600" : "bg-rojo-50 text-rojo-600")}>{mensaje.t}</p>}
      {puede.registrar && !abierto && <Boton type="button" onClick={() => { setAbierto(true); setMensaje(null); }}><Plus className="size-4" />Registrar nota de crédito, devolución, anulación o ajuste</Boton>}

      {abierto && (
        <Tarjeta titulo="Nueva nota" subtitulo="Siempre se relaciona con su factura original. Entra pendiente y no se descuenta hasta que se apruebe." accion={<button type="button" onClick={() => setAbierto(false)} aria-label="Cerrar"><X className="size-4 text-suave" /></button>}>
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-noche-600">Factura original</label>
              {fact ? (
                <div className="mt-1 flex items-start justify-between gap-2 rounded-xl border border-petroleo-300 bg-petroleo-50 p-3 text-sm">
                  <div>
                    <p className="font-semibold text-noche-800">{fact.codigo} · {fact.proveedor ?? "Suplidor sin leer"}</p>
                    <p className="text-xs text-suave">{cocina(fact.cocinaId)?.nombreCorto} · NCF {fact.ncf ?? "—"} · total {fact.total !== null ? fmt2(fact.total) : "—"} · ya acreditado {fmt2(fact.acreditado)}</p>
                    <p className="text-xs font-medium text-petroleo-700">Disponible para acreditar: {fmt2(disponible)}{fact.estado !== "aprobada" && " · la factura aún no está aprobada"}</p>
                  </div>
                  <button type="button" className="text-xs text-petroleo-700 underline" onClick={() => setFacturaId(null)}>Cambiar</button>
                </div>
              ) : (
                <>
                  <input className={clsx(campo, "mt-1")} placeholder="Buscar por código (FAC-…), NCF o suplidor" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
                  <ul className="mt-1 divide-y divide-linea rounded-xl border border-linea empty:hidden">
                    {resultados.map((f) => (
                      <li key={f.id}><button type="button" onClick={() => setFacturaId(f.id)} className="w-full px-3 py-2 text-left text-sm hover:bg-fondo">
                        <span className="font-medium">{f.codigo}</span> · {f.proveedor ?? "—"} <span className="text-xs text-suave">· {cocina(f.cocinaId)?.nombreCorto} · {f.ncf ?? "sin NCF"} · {f.total !== null ? fmt2(f.total) : "—"}</span>
                      </button></li>
                    ))}
                  </ul>
                  {buscar && !resultados.length && <p className="mt-1 text-xs text-suave">Sin coincidencias entre facturas aprobadas o pendientes.</p>}
                </>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-medium text-noche-600">Tipo
                <select className={clsx(campo, "mt-1")} value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>{Object.entries(TIPO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              </label>
              <label className="text-xs font-medium text-noche-600">Fecha<input type="date" className={clsx(campo, "mt-1")} value={form.fecha} onChange={(e) => setForm({ ...form, fecha: e.target.value })} /></label>
              <label className="text-xs font-medium text-noche-600">NCF de la nota (B04… / E34…)<input className={clsx(campo, "mt-1 font-mono")} value={form.ncf} onChange={(e) => setForm({ ...form, ncf: e.target.value })} placeholder="Opcional" /></label>
              <label className="text-xs font-medium text-noche-600">Monto
                <input className={clsx(campo, "mt-1 text-right")} inputMode="decimal" disabled={form.tipo === "anulacion"} value={form.tipo === "anulacion" ? disponible.toFixed(2) : form.monto} onChange={(e) => setForm({ ...form, monto: e.target.value })} placeholder="0.00" />
              </label>
              <label className="col-span-2 text-xs font-medium text-noche-600">Motivo<input className={clsx(campo, "mt-1")} value={form.motivo} onChange={(e) => setForm({ ...form, motivo: e.target.value })} placeholder="Ej.: devolución de 2 sacos de arroz dañados" /></label>
            </div>
          </div>
          <div className="mt-4 flex gap-2">
            <Boton type="button" disabled={!fact || ocupado || !form.motivo.trim()} onClick={registrar}>{ocupado && <Loader2 className="size-4 animate-spin" />}Registrar</Boton>
            <Boton type="button" variante="secundario" onClick={() => setAbierto(false)}>Cancelar</Boton>
          </div>
        </Tarjeta>
      )}

      <Tarjeta titulo="Notas registradas" subtitulo={`${notas.length} en total · nunca se borran`} cuerpoClassName="p-0 pt-3">
        <div className="fichas overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-wider text-suave">
              <tr className="border-b border-linea"><th className="px-5 py-2 font-medium">Fecha</th><th className="px-3 py-2 font-medium">Tipo y NCF</th><th className="px-3 py-2 font-medium">Factura original</th><th className="px-3 py-2 font-medium">Cocina</th><th className="px-3 py-2 text-right font-medium">Monto</th><th className="px-3 py-2 font-medium">Estado</th><th className="px-5 py-2 font-medium" /></tr>
            </thead>
            <tbody>
              {notas.map((n) => (
                <tr key={n.id} className="border-b border-linea/70 align-top last:border-0">
                  <td data-l="Fecha" className="whitespace-nowrap px-5 py-2.5 text-xs">{fmtFecha(`${n.fecha}T16:00:00Z`)}</td>
                  <td data-l="Tipo y NCF" data-f="titulo" className="px-3 py-2.5"><span className="text-noche-800">{TIPO[n.tipo]}</span><span className="block font-mono text-[11px] text-suave">{n.ncf ?? "sin NCF"}</span>{n.motivo && <span className="block text-xs text-suave">{n.motivo}</span>}</td>
                  <td data-l="Factura original" className="px-3 py-2.5"><Link href={`/facturas/${n.factura.id}`} className="text-petroleo-700 hover:underline">{n.factura.codigo}</Link><span className="block text-xs text-suave">{n.factura.proveedor ?? "—"} · {n.factura.ncf ?? "sin NCF"}</span></td>
                  <td data-l="Cocina" className="whitespace-nowrap px-3 py-2.5 text-xs">{cocina(n.cocinaId)?.nombreCorto}</td>
                  <td data-l="Monto" className="num whitespace-nowrap px-3 py-2.5 text-right">{fmt2(n.monto)}</td>
                  <td data-l="Estado" className="px-3 py-2.5">
                    <span className={clsx("rounded-full px-2 py-0.5 text-xs font-medium", ESTADO[n.estado]?.c)}>{ESTADO[n.estado]?.t ?? n.estado}</span>
                    <span className="mt-1 block text-[11px] text-suave">{n.registradoPor ? `Registró ${n.registradoPor}` : ""}{n.decididoPor ? ` · decidió ${n.decididoPor}` : ""}</span>
                    {n.motivoDecision && <span className="block text-[11px] text-suave">“{n.motivoDecision}”</span>}
                  </td>
                  <td data-f="acciones" className="px-5 py-2.5 text-right">
                    {puede.decidir && n.estado === "pendiente_revision" && (decision?.id === n.id ? (
                      <div className="flex min-w-[220px] flex-col gap-1.5">
                        <input autoFocus className="rounded-lg border border-linea px-2 py-1 text-xs" placeholder={decision.estado === "rechazada" ? "Motivo del rechazo (obligatorio)" : "Comentario (opcional)"} value={decision.motivo} onChange={(e) => setDecision({ ...decision, motivo: e.target.value })} />
                        <div className="flex justify-end gap-1">
                          <Boton type="button" className="px-2 py-1 text-xs" variante={decision.estado === "aprobada" ? "primario" : "peligro"} disabled={ocupado} onClick={decidir}>Confirmar</Boton>
                          <Boton type="button" className="px-2 py-1 text-xs" variante="fantasma" onClick={() => setDecision(null)}>Cancelar</Boton>
                        </div>
                      </div>
                    ) : (
                      <div className="flex justify-end gap-1">
                        <button type="button" onClick={() => setDecision({ id: n.id, estado: "aprobada", motivo: "" })} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-verde-600 hover:bg-verde-50"><Check className="size-3.5" />Aprobar</button>
                        <button type="button" onClick={() => setDecision({ id: n.id, estado: "rechazada", motivo: "" })} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-rojo-600 hover:bg-rojo-50"><X className="size-3.5" />Rechazar</button>
                      </div>
                    ))}
                  </td>
                </tr>
              ))}
              {!notas.length && <tr><td colSpan={7} className="px-5 py-12 text-center text-suave">No hay notas de crédito registradas.</td></tr>}
            </tbody>
          </table>
        </div>
      </Tarjeta>

      {porFactura.length > 0 && (
        <Tarjeta titulo="Importe bruto, créditos y neto por factura" cuerpoClassName="p-0 pt-3">
          <div className="fichas overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-[11px] uppercase tracking-wider text-suave"><tr className="border-b border-linea"><th className="px-5 py-2 font-medium">Factura</th><th className="px-3 py-2 text-right font-medium">Importe bruto</th><th className="px-3 py-2 text-right font-medium">Créditos aprobados</th><th className="px-3 py-2 text-right font-medium">Créditos pendientes</th><th className="px-5 py-2 text-right font-medium">Importe neto</th></tr></thead>
              <tbody>
                {porFactura.map((x) => (
                  <tr key={x.f.id} className="border-b border-linea/70 last:border-0">
                    <td data-f="titulo" className="px-5 py-2"><Link href={`/facturas/${x.f.id}`} className="text-petroleo-700 hover:underline">{x.f.codigo}</Link> <span className="text-xs text-suave">· {x.f.proveedor ?? "—"} · {cocina(x.cocinaId)?.nombreCorto}{!x.f.aprobada && " · factura sin aprobar"}</span></td>
                    <td data-l="Importe bruto" className="num px-3 py-2 text-right">{x.f.total !== null ? fmtRD(x.f.total) : "—"}</td>
                    <td data-l="Créditos aprobados" className="num px-3 py-2 text-right text-verde-600">{fmtRD(x.aprobados)}</td>
                    <td data-l="Créditos pendientes" className="num px-3 py-2 text-right text-ambar-600">{fmtRD(x.pendientes)}</td>
                    <td data-l="Neto" className="num px-5 py-2 text-right font-semibold">{x.f.total !== null ? fmtRD(x.f.total - x.aprobados) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Tarjeta>
      )}
    </div>
  );
}
