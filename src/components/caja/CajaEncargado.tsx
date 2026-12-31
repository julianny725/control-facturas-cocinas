"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import clsx from "clsx";
import { Camera, CheckCircle2, ImageIcon, Images, Loader2 } from "lucide-react";
import { clienteNavegador } from "@/lib/supabase/navegador";
import { enlaceRecibo, registrarGastoCaja } from "@/lib/acciones/caja";
import type { CajaPortal } from "@/lib/datos-caja";
import { fmtRD2, leerMonto } from "@/lib/formato";
import { BUCKET_CAJA, fechaCorta, quedaPoco, TIPO_CAJA, type MovimientoCaja } from "@/lib/tipos-caja";
import { VisorRecibo } from "./VisorRecibo";

/** Achica la foto en el teléfono (el recibo sigue leyéndose) para gastar menos datos. Si el teléfono no puede, va la original. */
async function achicar(archivo: File): Promise<Blob> {
  try {
    const img = await createImageBitmap(archivo);
    const escala = Math.min(1, 2000 / Math.max(img.width, img.height));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.round(img.width * escala);
    lienzo.height = Math.round(img.height * escala);
    const ctx = lienzo.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, lienzo.width, lienzo.height);
    ctx.drawImage(img, 0, 0, lienzo.width, lienzo.height);
    img.close();
    return await new Promise((si, no) => lienzo.toBlob((b) => (b ? si(b) : no(new Error("sin imagen"))), "image/jpeg", 0.85));
  } catch {
    return archivo;
  }
}

type Foto = { archivo: File; vista: string; id: string; ruta: string | null };

export function CajaEncargado({ caja, cocinaId, demo }: { caja: CajaPortal; cocinaId: string; demo: boolean }) {
  const [foto, setFoto] = useState<Foto | null>(null);
  const [monto, setMonto] = useState("");
  const [detalle, setDetalle] = useState("");
  const [fecha, setFecha] = useState(caja.hoy);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState<string | null>(null);
  const [visor, setVisor] = useState<{ url: string; titulo: string } | null>(null);
  const [guardando, guardar] = useTransition();
  const [abriendo, abrir] = useTransition();
  const camara = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);

  const vista = foto?.vista;
  useEffect(() => () => { if (vista) URL.revokeObjectURL(vista); }, [vista]);

  const elegir = (e: React.ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo) return;
    setError(null); setListo(null);
    setFoto({ archivo, vista: URL.createObjectURL(archivo), id: crypto.randomUUID(), ruta: null });
  };

  const enviar = () => {
    if (guardando) return;
    setError(null); setListo(null);
    const m = leerMonto(monto);
    if (!foto) return setError("Falta la foto del recibo.");
    if (!m || m <= 0) return setError("Escriba cuánto se gastó.");
    if (m > caja.saldo) return setError(`En la caja solo quedan ${fmtRD2(caja.saldo)}. Revise el monto o pida a administración que reponga dinero.`);
    if (!detalle.trim()) return setError("Escriba en qué se gastó.");
    guardar(async () => {
      try {
        let ruta = foto.ruta;
        if (!ruta) {
          const blob = await achicar(foto.archivo);
          ruta = `${cocinaId}/${foto.id}.${blob.type === "image/png" ? "png" : "jpg"}`;
          const { error: e } = await clienteNavegador().storage.from(BUCKET_CAJA).upload(ruta, blob, { contentType: blob.type || "image/jpeg" });
          // «Ya existe» = llegó en un intento anterior cuya respuesta se perdió
          if (e && !/already exists|duplicate/i.test(e.message)) throw e;
          setFoto({ ...foto, ruta });
        }
        const r = await registrarGastoCaja({ id: foto.id, monto: m, fecha, detalle, ruta });
        if (!r.ok) { if (r.fotoInvalida) setFoto(null); setError(r.error); return; }
        setListo(`Gasto de ${fmtRD2(m)} registrado.`);
        setFoto(null); setMonto(""); setDetalle(""); setFecha(caja.hoy);
      } catch (e) {
        console.error("Gasto de caja chica", e);
        setError("No se pudo enviar. Revise su internet y toque otra vez «Registrar gasto».");
      }
    });
  };

  const ver = (m: MovimientoCaja) => abrir(async () => {
    if (demo) return;
    const r = await enlaceRecibo(m.id);
    if (r.ok) setVisor({ url: r.url, titulo: `${m.detalle} · ${fmtRD2(m.monto)}` }); else setError(r.error);
  });

  const campo = "mt-1 h-12 w-full rounded-xl border border-linea bg-panel px-3 text-base text-noche-800 outline-none focus:border-petroleo-400";
  const poco = quedaPoco(caja);

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-linea bg-panel p-4">
        <p className="text-sm text-suave">Le queda en la caja</p>
        <p className={clsx("num font-display text-4xl font-semibold", poco ? "text-ambar-600" : "text-noche-800")}>{fmtRD2(caja.saldo)}</p>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-fondo" aria-hidden><div className={clsx("h-full rounded-full", poco ? "bg-ambar-500" : "bg-verde-500")} style={{ width: `${Math.min(100, Math.max(0, (caja.saldo / caja.fondo) * 100))}%` }} /></div>
        <p className="mt-2 text-xs text-suave">Fondo completo: <span className="num">{fmtRD2(caja.fondo)}</span></p>
      </div>

      {listo && <p role="status" className="flex items-center gap-2 rounded-xl bg-verde-50 px-3 py-3 text-sm font-medium text-verde-600"><CheckCircle2 className="size-5 shrink-0" /> {listo}</p>}

      {caja.saldo <= 0 ? <p className="rounded-xl bg-ambar-50 px-3 py-3 text-sm text-ambar-600">No queda dinero en la caja. Pida a administración que reponga para poder anotar más gastos.</p> : (
        <form onSubmit={(e) => { e.preventDefault(); enviar(); }} className="space-y-4 rounded-2xl border border-linea bg-panel p-4">
          <h3 className="font-display text-lg font-semibold text-noche-800">Registrar un gasto</h3>
          <input ref={camara} type="file" accept="image/*" capture="environment" hidden onChange={elegir} aria-label="Tomar foto del recibo" />
          <input ref={galeria} type="file" accept="image/jpeg,image/png" hidden onChange={elegir} aria-label="Escoger foto del recibo" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {foto && <img src={foto.vista} alt="Foto del recibo" className="max-h-56 w-full rounded-xl bg-fondo object-contain" />}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={guardando} onClick={() => camara.current?.click()} className={clsx("flex h-12 items-center justify-center gap-2 rounded-xl text-sm font-semibold disabled:opacity-50", foto ? "border border-linea text-petroleo-700" : "bg-petroleo-600 text-white")}><Camera className="size-5" /> {foto ? "Tomar otra" : "Foto del recibo"}</button>
            <button type="button" disabled={guardando} onClick={() => galeria.current?.click()} className="flex h-12 items-center justify-center gap-2 rounded-xl border border-linea text-sm font-semibold text-petroleo-700 disabled:opacity-50"><Images className="size-5" /> Galería</button>
          </div>
          <label className="block text-sm font-medium text-noche-700">¿Cuánto se gastó? (RD$)<input className={clsx(campo, "num")} inputMode="decimal" placeholder="0.00" value={monto} onChange={(e) => setMonto(e.target.value)} /></label>
          <label className="block text-sm font-medium text-noche-700">¿En qué?<input className={campo} maxLength={300} placeholder="Ej.: hielo, transporte, gas" value={detalle} onChange={(e) => setDetalle(e.target.value)} /></label>
          <label className="block text-sm font-medium text-noche-700">Fecha del gasto<input type="date" max={caja.hoy} className={campo} value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
          {error && <p role="alert" className="rounded-xl bg-rojo-50 px-3 py-2 text-sm text-rojo-600">{error}</p>}
          {demo && <p className="rounded-xl bg-dorado-100 px-3 py-2 text-xs text-dorado-600">Modo demostración: no se guarda nada.</p>}
          <button disabled={guardando || demo} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-petroleo-600 text-base font-semibold text-white disabled:opacity-50">{guardando && <Loader2 className="size-5 animate-spin" />} {guardando ? "Guardando…" : "Registrar gasto"}</button>
          <p className="text-xs text-suave">Si le dieron una factura con NCF, envíela también con «Subir facturas».</p>
        </form>
      )}
      {error && caja.saldo <= 0 && <p role="alert" className="rounded-xl bg-rojo-50 px-3 py-2 text-sm text-rojo-600">{error}</p>}

      <div>
        <h3 className="mb-2 text-sm font-semibold text-noche-700">Últimos movimientos</h3>
        <ul className="space-y-2">
          {caja.movimientos.map((m) => {
            const anulado = !!m.motivoAnulacion;
            return (
              <li key={m.id} className="flex items-center gap-3 rounded-xl border border-linea bg-panel p-3">
                {m.tieneFoto
                  ? <button type="button" disabled={abriendo || demo} onClick={() => ver(m)} aria-label={`Ver recibo de ${m.detalle}`} className="grid size-11 shrink-0 place-items-center rounded-xl bg-petroleo-50 text-petroleo-700 disabled:opacity-50"><ImageIcon className="size-5" /></button>
                  : <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-fondo font-semibold text-suave" aria-hidden>{m.tipo === "entrega" ? "+" : "−"}</span>}
                <div className="min-w-0 flex-1">
                  <p className={clsx("text-sm font-medium", anulado && "line-through opacity-60")}>{m.tipo === "gasto" ? m.detalle : TIPO_CAJA[m.tipo]}</p>
                  <p className="text-xs text-suave">{fechaCorta(m.fecha)}</p>
                  {anulado && <p className="text-xs text-rojo-600">Anulado: {m.motivoAnulacion}</p>}
                </div>
                <p className={clsx("num shrink-0 text-sm font-semibold", anulado ? "text-suave line-through" : m.tipo === "entrega" && "text-verde-600")}>{m.tipo === "entrega" ? "+" : "−"}{fmtRD2(m.monto)}</p>
              </li>
            );
          })}
        </ul>
      </div>
      {visor && <VisorRecibo {...visor} onCerrar={() => setVisor(null)} />}
    </div>
  );
}
