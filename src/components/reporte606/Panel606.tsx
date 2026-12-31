"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useState, useTransition } from "react";
import clsx from "clsx";
import { AlertTriangle, CheckCircle2, FileDown, FileSpreadsheet, Loader2, Pencil } from "lucide-react";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import { fmtRD2, leerMonto } from "@/lib/formato";
import { FORMAS_PAGO, TIPOS_GASTO, TIPOS_ISR, type Datos606, type Fila606, type Reporte606 } from "@/lib/reporte-606";
import { guardar606, type Cambio606 } from "@/lib/acciones/reporte606";

type Empresa = { id: string; nombre: string; rnc: string | null };
type SinEmpresa = { id: string; codigo: string; proveedor: string; comprador: string | null; cocina: string };
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const nombreMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]} de ${m.slice(0, 4)}`;
const dma = (f: string | null) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : "—");
const campo = "w-full rounded-xl border border-linea bg-panel px-3 py-2 text-sm text-noche-800 outline-none focus:border-petroleo-400";

export function Panel606({ empresas, empresa, mes, hoy, reporte: r, sinEmpresa, puedeEditar }: {
  empresas: Empresa[]; empresa: Empresa | null; mes: string; hoy: string; reporte: Reporte606; sinEmpresa: SinEmpresa[]; puedeEditar: boolean;
}) {
  const router = useRouter();
  const [ocupado, iniciar] = useTransition();
  const [abierta, setAbierta] = useState<string | null>(null);
  const [soloFaltan, setSoloFaltan] = useState(false);
  const [forma, setForma] = useState("");
  const [fechaPago, setFechaPago] = useState("");
  const [error, setError] = useState<string | null>(null);

  const ir = (e: string | undefined, m: string) => iniciar(() => router.push(`/reporte-606?${new URLSearchParams({ ...(e ? { empresa: e } : {}), mes: m })}`));
  const guardar = (cambios: Cambio606[], alTerminar?: () => void) => iniciar(async () => {
    const x = await guardar606(cambios);
    setError(x.ok ? null : x.error);
    if (x.ok) alTerminar?.();
  });

  const sinPago = r.filas.filter((f) => f.formaPago === null);
  const porResolver = r.excluidas.filter((x) => x.porResolver);
  const visibles = soloFaltan ? r.filas.filter((f) => f.errores.length || f.avisos.length) : r.filas;
  const listo = r.filas.length > 0 && r.conErrores === 0;
  const enlace = (formato: string) => `/api/reportes/606?${new URLSearchParams({ formato, empresa: empresa?.id ?? "", mes })}`;
  const [a, m] = mes.split("-").map(Number);
  const limite = `15 de ${MESES[m % 12]} de ${m === 12 ? a + 1 : a}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-linea bg-panel p-4">
        <label className="min-w-52 flex-1 text-xs text-suave sm:flex-none">Empresa
          <select className={clsx(campo, "mt-1")} value={empresa?.id ?? ""} onChange={(e) => ir(e.target.value, mes)}>
            {empresas.map((e) => <option key={e.id} value={e.id}>{e.nombre}{e.rnc ? "" : " (sin RNC)"}</option>)}
          </select>
        </label>
        <label className="text-xs text-suave">Mes
          <input type="month" className={clsx(campo, "mt-1")} value={mes} max={hoy.slice(0, 7)} onChange={(e) => e.target.value && ir(empresa?.id, e.target.value)} />
        </label>
        {ocupado && <Loader2 aria-label="Cargando" className="mb-2.5 size-4 animate-spin text-petroleo-600" />}
        {empresa?.rnc && r.filas.length > 0 && (
          <div className="ml-auto flex flex-wrap gap-2">
            <a href={enlace("xlsx")} className="inline-flex items-center gap-2 rounded-xl border border-linea bg-panel px-4 py-2 text-sm text-noche-700 hover:bg-petroleo-50"><FileSpreadsheet className="size-4 text-verde-600" />Excel para el contable</a>
            {listo
              ? <a href={enlace("txt")} className="inline-flex items-center gap-2 rounded-xl bg-petroleo-600 px-4 py-2 text-sm font-medium text-white hover:bg-petroleo-700"><FileDown className="size-4" />Archivo TXT para la DGII</a>
              : <Boton disabled title="Complete los datos que faltan"><FileDown className="size-4" />Archivo TXT para la DGII</Boton>}
          </div>
        )}
      </div>

      {!empresa?.rnc ? (
        <p className="rounded-2xl border border-linea bg-panel p-5 text-sm text-suave">Esta empresa no tiene RNC registrado. Agréguelo en <Link className="text-petroleo-700 underline" href="/configuracion">Configuración</Link>.</p>
      ) : (
        <>
          <div className={clsx("flex items-start gap-3 rounded-2xl border p-4 text-sm", listo && !porResolver.length ? "border-verde-500/30 bg-verde-50" : "border-ambar-500/30 bg-ambar-50")}>
            {listo && !porResolver.length ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-verde-600" /> : <AlertTriangle className="mt-0.5 size-5 shrink-0 text-ambar-600" />}
            <div className="space-y-1 text-noche-800">
              {r.filas.length === 0 && <p className="font-medium">No hay facturas aprobadas para reportar en {nombreMes(mes)}.</p>}
              {r.conErrores > 0 && <p className="font-medium">Faltan datos en {r.conErrores} de {r.filas.length} comprobantes. El archivo para la DGII se activa al completarlos.</p>}
              {listo && <p className="font-medium">Los {r.filas.length} comprobantes tienen todos los datos.{r.conAvisos > 0 && ` Hay ${r.conAvisos} con avisos: revíselos antes de enviar.`}</p>}
              {porResolver.length > 0 && <p>{porResolver.length} {porResolver.length === 1 ? "documento quedó" : "documentos quedaron"} fuera y puede que falte reportarlos. Vea la lista al final.</p>}
              <p className="text-xs text-suave">Fecha límite para enviar {nombreMes(mes)}: {limite}. El tipo de gasto y el reparto entre bienes y servicios son propuestas de la plataforma: su contable debe confirmarlos.</p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[["Comprobantes", String(r.filas.length)], ["Compras sin ITBIS", fmtRD2(r.totales.base)], ["ITBIS facturado", fmtRD2(r.totales.itbis)], ["Retenciones (ITBIS + ISR)", fmtRD2(r.totales.retenido + r.totales.isr)]].map(([t, v]) => (
              <div key={t} className="rounded-2xl border border-linea bg-panel p-4">
                <p className="text-[11px] uppercase tracking-wider text-suave">{t}</p>
                <p className="num mt-1 font-display text-2xl font-semibold text-noche-800">{v}</p>
              </div>
            ))}
          </div>

          {puedeEditar && sinPago.length > 0 && (
            <Tarjeta titulo={`${sinPago.length} sin forma de pago`} subtitulo="Si casi todas se pagaron igual, póngala de una vez y luego cambie las que sean distintas.">
              <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => {
                e.preventDefault();
                guardar(sinPago.map((f) => ({ origen: f.fuente.origen, id: f.fuente.id, datos: { forma_pago: Number(forma), ...(fechaPago && forma !== "4" ? { fecha_pago: fechaPago } : {}) } })), () => { setForma(""); setFechaPago(""); });
              }}>
                <label className="text-xs text-suave">Forma de pago<Opciones className="mt-1" valor={forma} cambiar={setForma} opciones={FORMAS_PAGO} vacio="Elija…" /></label>
                {forma !== "4" && <label className="text-xs text-suave">Fecha de pago (opcional)<input type="date" className={clsx(campo, "mt-1")} value={fechaPago} onChange={(e) => setFechaPago(e.target.value)} /></label>}
                <Boton type="submit" disabled={!forma || ocupado}>Aplicar a las {sinPago.length}</Boton>
              </form>
            </Tarjeta>
          )}
          {error && <p role="alert" className="rounded-xl bg-rojo-50 px-4 py-3 text-sm text-rojo-600">{error}</p>}

          {r.filas.length > 0 && (
            <Tarjeta titulo="Comprobantes del mes" subtitulo="Montos tal como aparecen en la factura" cuerpoClassName="p-0 pt-3"
              accion={<label className="flex items-center gap-2 text-xs text-noche-700"><input type="checkbox" checked={soloFaltan} onChange={(e) => setSoloFaltan(e.target.checked)} />Solo los que hay que revisar</label>}>
              <div className="fichas overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-[11px] uppercase tracking-wider text-suave">
                    <tr className="border-b border-linea">{["Fecha", "Suplidor", "NCF", "Sin ITBIS", "ITBIS", "Tipo de gasto", "Forma de pago", ""].map((t, i) => <th key={i} className={clsx("px-3 py-2 font-medium first:pl-5 last:pr-5", (i === 3 || i === 4) && "text-right")}>{t}</th>)}</tr>
                  </thead>
                  <tbody>
                    {visibles.map((f) => (
                      <Fragment key={f.clave}>
                        <tr className={clsx("align-top", abierta === f.clave ? "" : "border-b border-linea/70")}>
                          <td data-l="Fecha" className="num whitespace-nowrap py-2.5 pl-5 pr-3">{dma(f.fecha)}</td>
                          <td data-l="Suplidor" data-f="titulo" className="min-w-56 px-3 py-2.5">
                            <Link href={`/facturas/${f.fuente.facturaId}`} className="text-noche-800 hover:underline">{f.fuente.proveedor}</Link>
                            <p className="text-xs text-suave">{f.rnc || "Sin RNC"} · {f.fuente.codigo} · {f.fuente.cocina}</p>
                            {f.errores.map((e) => <p key={e} className="text-xs text-rojo-600">{e}</p>)}
                            {f.avisos.map((e) => <p key={e} className="text-xs text-ambar-600">{e}</p>)}
                          </td>
                          <td data-l="NCF" className="num whitespace-nowrap px-3 py-2.5">{f.ncf}{f.ncfModificado && <p className="text-xs text-suave">modifica {f.ncfModificado}</p>}</td>
                          <td data-l="Sin ITBIS" className="num whitespace-nowrap px-3 py-2.5 text-right">{f.base === null ? "—" : fmtRD2(f.base)}</td>
                          <td data-l="ITBIS" className="num whitespace-nowrap px-3 py-2.5 text-right">{f.itbis === null ? "—" : fmtRD2(f.itbis)}</td>
                          <td data-l="Tipo de gasto" className="min-w-40 px-3 py-2.5 text-xs">{f.tipoGasto ? TIPOS_GASTO[f.tipoGasto] : "—"}{f.sugeridos.includes("tipoGasto") && <span className="block text-suave">propuesto</span>}</td>
                          <td data-l="Forma de pago" className="px-3 py-2.5 text-xs">{f.formaPago ? FORMAS_PAGO[f.formaPago] : "—"}{f.sugeridos.includes("formaPago") && <span className="block text-suave">propuesta</span>}{f.fechaPago && <span className="block text-suave">{dma(f.fechaPago)}</span>}</td>
                          <td data-f="acciones" className="py-2 pl-3 pr-5 text-right">
                            {puedeEditar && <button type="button" aria-expanded={abierta === f.clave} onClick={() => { setError(null); setAbierta(abierta === f.clave ? null : f.clave); }} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-petroleo-700 hover:bg-petroleo-50"><Pencil className="size-3.5" />Completar</button>}
                          </td>
                        </tr>
                        {abierta === f.clave && (
                          <tr className="border-b border-linea/70"><td colSpan={8} className="bg-fondo px-5 py-4">
                            <Editor fila={f} ocupado={ocupado} cancelar={() => setAbierta(null)} guardar={(datos) => guardar([{ origen: f.fuente.origen, id: f.fuente.id, datos }], () => setAbierta(null))} />
                          </td></tr>
                        )}
                      </Fragment>
                    ))}
                    {!visibles.length && <tr><td colSpan={8} className="px-5 py-8 text-center text-suave">Nada por revisar.</td></tr>}
                  </tbody>
                </table>
              </div>
            </Tarjeta>
          )}

          {r.excluidas.length > 0 && (
            <Tarjeta titulo={`No van en el reporte (${r.excluidas.length})`} subtitulo="Primero las que todavía se pueden resolver">
              <ul className="divide-y divide-linea/70 text-sm">
                {r.excluidas.map((x) => (
                  <li key={x.clave} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
                    <span><Link className="text-petroleo-700 underline" href={`/facturas/${x.facturaId}`}>{x.codigo}</Link> · {x.proveedor}{x.ncf && <span className="num text-suave"> · {x.ncf}</span>}{x.total !== null && <span className="num text-suave"> · {fmtRD2(x.total)}</span>}</span>
                    <span className={clsx("text-xs", x.porResolver ? "text-ambar-600" : "text-suave")}>{x.motivo}</span>
                  </li>
                ))}
              </ul>
            </Tarjeta>
          )}
        </>
      )}

      {sinEmpresa.length > 0 && (
        <Tarjeta titulo={`Facturas del mes sin empresa reconocida (${sinEmpresa.length})`} subtitulo="El RNC del comprador no se leyó o no es de sus empresas, así que no salen en ningún 606.">
          <ul className="divide-y divide-linea/70 text-sm">
            {sinEmpresa.map((x) => <li key={x.id} className="flex flex-wrap justify-between gap-x-4 py-2"><span><Link className="text-petroleo-700 underline" href={`/facturas/${x.id}`}>{x.codigo}</Link> · {x.proveedor}</span><span className="text-xs text-suave">{x.cocina} · {x.comprador ? `RNC ${x.comprador}` : "sin RNC del comprador"}</span></li>)}
          </ul>
        </Tarjeta>
      )}
    </div>
  );
}

function Opciones({ valor, cambiar, opciones, vacio, className }: { valor: string; cambiar: (v: string) => void; opciones: Record<number, string>; vacio: string; className?: string }) {
  return (
    <select className={clsx(campo, className)} value={valor} onChange={(e) => cambiar(e.target.value)}>
      <option value="">{vacio}</option>
      {Object.entries(opciones).map(([k, v]) => <option key={k} value={k}>{k.padStart(2, "0")} · {v}</option>)}
    </select>
  );
}

type Clave = keyof Datos606;
const NUMEROS: Clave[] = ["monto_base", "monto_servicios", "itbis", "itbis_retenido", "itbis_proporcionalidad", "itbis_costo", "isr_monto", "isc", "otros_impuestos", "propina"];

function Editor({ fila: f, guardar, cancelar, ocupado }: { fila: Fila606; guardar: (d: Partial<Datos606>) => void; cancelar: () => void; ocupado: boolean }) {
  const t = (n: number | null) => (n === null ? "" : n.toFixed(2));
  const inicial: Record<Clave, string> = {
    tipo_gasto: String(f.tipoGasto ?? ""), forma_pago: String(f.formaPago ?? ""), fecha_pago: f.fechaPago ?? "", ncf_modificado: f.ncfModificado ?? "", isr_tipo: String(f.isrTipo ?? ""),
    monto_base: t(f.base), monto_servicios: t(f.servicios), itbis: t(f.itbis), itbis_retenido: t(f.itbisRetenido), itbis_proporcionalidad: t(f.proporcionalidad),
    itbis_costo: t(f.itbisCosto), isr_monto: t(f.isrMonto), isc: t(f.isc), otros_impuestos: t(f.otros), propina: t(f.propina),
  };
  const [v, setV] = useState(inicial);
  const [error, setError] = useState<string | null>(null);
  const poner = (k: Clave) => (x: string) => setV((p) => ({ ...p, [k]: x }));

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    const d: Record<string, string | number | null> = {};
    for (const k of Object.keys(v) as Clave[]) {
      if (NUMEROS.includes(k)) {
        const n = leerMonto(v[k]);
        if (v[k].trim() && (n === null || n < 0)) { setError(`«${v[k]}» no es un monto válido.`); return; }
        if (v[k] !== inicial[k]) d[k] = n;
      } else if (v[k] !== inicial[k]) d[k] = v[k] === "" ? null : k === "fecha_pago" || k === "ncf_modificado" ? v[k] : Number(v[k]);
    }
    // Guardar confirma las propuestas de la plataforma, aunque no se hayan cambiado.
    if (v.tipo_gasto) d.tipo_gasto = Number(v.tipo_gasto);
    if (v.forma_pago) { d.forma_pago = Number(v.forma_pago); d.fecha_pago = v.fecha_pago || null; }
    for (const [k, x] of [["isc", v.isc], ["otros_impuestos", v.otros_impuestos], ["propina", v.propina]]) if (f.fuente.otros) d[k] = leerMonto(x) ?? 0;
    if (f.fuente.origen === "nota") { d.monto_base = leerMonto(v.monto_base); d.itbis = leerMonto(v.itbis); }
    setError(null);
    guardar(d as Partial<Datos606>);
  }
  const monto = (k: Clave, t: string) => (
    <label key={k} className="text-xs text-suave">{t}<input inputMode="decimal" className={clsx(campo, "num mt-1")} value={v[k]} onChange={(e) => poner(k)(e.target.value)} /></label>
  );
  return (
    <form onSubmit={enviar} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs text-suave lg:col-span-2">Tipo de gasto<Opciones className="mt-1" valor={v.tipo_gasto} cambiar={poner("tipo_gasto")} opciones={TIPOS_GASTO} vacio="Elija…" /></label>
        <label className="text-xs text-suave">Forma de pago<Opciones className="mt-1" valor={v.forma_pago} cambiar={poner("forma_pago")} opciones={FORMAS_PAGO} vacio="Elija…" /></label>
        <label className="text-xs text-suave">Fecha de pago<input type="date" className={clsx(campo, "mt-1")} value={v.fecha_pago} onChange={(e) => poner("fecha_pago")(e.target.value)} /></label>
        {monto("monto_base", "Monto sin ITBIS")}{monto("itbis", "ITBIS facturado")}{monto("monto_servicios", "De ese monto, servicios")}{monto("propina", "Propina legal")}
      </div>
      <details open={!!(f.itbisRetenido || f.isrMonto || f.isc || f.otros || f.itbisCosto || f.proporcionalidad || /^(B0[34]|E3[34])/.test(f.ncf))}>
        <summary className="cursor-pointer text-xs font-medium text-petroleo-700">Retenciones y otros impuestos (para el contable)</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {monto("itbis_retenido", "ITBIS retenido")}
          <label className="text-xs text-suave">Tipo de retención de ISR<Opciones className="mt-1" valor={v.isr_tipo} cambiar={poner("isr_tipo")} opciones={TIPOS_ISR} vacio="Ninguna" /></label>
          {monto("isr_monto", "Monto de ISR retenido")}{monto("itbis_costo", "ITBIS llevado al costo")}{monto("itbis_proporcionalidad", "ITBIS en proporcionalidad (Art. 349)")}
          {monto("isc", "Impuesto selectivo al consumo")}{monto("otros_impuestos", "Otros impuestos o tasas")}
          {/^(B0[34]|E3[34])/.test(f.ncf) && <label className="text-xs text-suave">NCF que modifica<input className={clsx(campo, "num mt-1")} value={v.ncf_modificado} onChange={(e) => poner("ncf_modificado")(e.target.value)} /></label>}
        </div>
      </details>
      {error && <p className="text-xs text-rojo-600">{error}</p>}
      <div className="flex gap-2"><Boton type="submit" disabled={ocupado}>Guardar</Boton><Boton type="button" variante="secundario" onClick={cancelar}>Cancelar</Boton></div>
    </form>
  );
}
