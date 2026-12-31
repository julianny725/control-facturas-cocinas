"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import clsx from "clsx";
import { Camera, CheckCircle2, Images, Loader2 } from "lucide-react";
import { enviarCierre } from "@/lib/acciones/caja";
import type { CajaPortal } from "@/lib/datos-caja";
import { fmtFecha, fmtHora, fmtRD2, leerMonto } from "@/lib/formato";
import { clienteNavegador } from "@/lib/supabase/navegador";
import { BUCKET_CAJA, cuadra, diferencia } from "@/lib/tipos-caja";

/** Achica la foto en el teléfono para gastar menos datos. Si el teléfono no puede, va la original. */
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

type Foto = { archivo: File; vista: string; ruta: string | null };

/** El encargado cuenta el efectivo que le queda y manda la foto. */
export function CierreEncargado({ caja, hecho, demo }: { caja: CajaPortal; hecho: boolean; demo: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const [id, setId] = useState("");
  const [foto, setFoto] = useState<Foto | null>(null);
  const [monto, setMonto] = useState("");
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState(false);
  const [guardando, guardar] = useTransition();
  const camara = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const ultimo = caja.cierres[0];

  const vista = foto?.vista;
  useEffect(() => () => { if (vista) URL.revokeObjectURL(vista); }, [vista]);

  const abrir = () => { setId(crypto.randomUUID()); setFoto(null); setMonto(""); setNota(""); setError(null); setListo(false); setAbierto(true); };
  const elegir = (e: React.ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo) return;
    setError(null);
    setFoto({ archivo, vista: URL.createObjectURL(archivo), ruta: null });
  };
  const enviar = () => {
    if (guardando) return;
    setError(null);
    const m = leerMonto(monto);
    if (m === null || m < 0) return setError("Escriba cuánto efectivo contó. Si no queda nada, escriba 0.");
    if (m > 0 && !foto) return setError("Falta la foto del efectivo.");
    guardar(async () => {
      try {
        let ruta = foto?.ruta ?? null;
        if (foto && !ruta) {
          const blob = await achicar(foto.archivo);
          ruta = `${caja.cocinaId}/${crypto.randomUUID()}.${blob.type === "image/png" ? "png" : "jpg"}`;
          const { error: e } = await clienteNavegador().storage.from(BUCKET_CAJA).upload(ruta, blob, { contentType: blob.type || "image/jpeg" });
          if (e) throw e;
          setFoto({ ...foto, ruta });
        }
        const r = await enviarCierre({ id, contado: m, ruta, nota });
        if (!r.ok) { if (r.fotoInvalida) setFoto(null); setError(r.error); return; }
        setListo(true);
        setAbierto(false);
      } catch (e) {
        console.error("Cierre de caja", e);
        setError("No se pudo enviar. Revise su internet y toque otra vez «Enviar conteo».");
      }
    });
  };

  const campo = "mt-1 h-12 w-full rounded-xl border border-linea bg-panel px-3 text-base text-noche-800 outline-none focus:border-petroleo-400";

  return (
    <section className="space-y-4 rounded-2xl border border-linea bg-panel p-4">
      <div>
        <h3 className="font-display text-lg font-semibold text-noche-800">Cierre de la semana</h3>
        <p className="mt-0.5 text-sm text-suave">{hecho ? "Ya mandó el conteo de esta semana." : "Cuente el efectivo que le queda y mande una foto. Antes de contar, envíe todas sus facturas."}</p>
      </div>
      {listo && <p role="status" className="flex items-center gap-2 rounded-xl bg-verde-50 px-3 py-3 text-sm font-medium text-verde-600"><CheckCircle2 className="size-5 shrink-0" /> Conteo enviado. Administración lo revisará.</p>}
      {ultimo && (
        <div className="rounded-xl bg-fondo px-3 py-2.5 text-sm">
          <p className="text-noche-700">{fmtFecha(ultimo.creado)}, {fmtHora(ultimo.creado)}: contó <span className="num font-semibold">{fmtRD2(ultimo.contado)}</span></p>
          <p className={clsx("text-xs", !ultimo.revisado || cuadra(ultimo) ? "text-suave" : "text-ambar-600")}>
            {!ultimo.revisado ? "Administración todavía no lo ha revisado" : cuadra(ultimo) ? "Revisado: la caja cuadra" : `Revisado: ${diferencia(ultimo) < 0 ? "faltaron" : "sobraron"} ${fmtRD2(Math.abs(diferencia(ultimo)))}`}
          </p>
          {ultimo.notaRevision && <p className="mt-1 text-xs text-noche-700">Administración: {ultimo.notaRevision}</p>}
        </div>
      )}
      {!abierto ? (
        <button type="button" onClick={abrir} className={clsx("h-12 w-full rounded-xl text-base font-semibold", hecho ? "border border-linea text-petroleo-700" : "bg-petroleo-600 text-white")}>{hecho ? "Contar otra vez" : "Contar el efectivo"}</button>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); enviar(); }} className="space-y-4">
          <label className="block text-sm font-medium text-noche-700">¿Cuánto efectivo contó? (RD$)<input className={clsx(campo, "num")} inputMode="decimal" placeholder="0.00" value={monto} onChange={(e) => setMonto(e.target.value)} /></label>
          <input ref={camara} type="file" accept="image/*" capture="environment" hidden onChange={elegir} aria-label="Tomar foto del efectivo" />
          <input ref={galeria} type="file" accept="image/jpeg,image/png" hidden onChange={elegir} aria-label="Escoger foto del efectivo" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {foto && <img src={foto.vista} alt="Foto del efectivo" className="max-h-56 w-full rounded-xl bg-fondo object-contain" />}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={guardando} onClick={() => camara.current?.click()} className="flex h-12 items-center justify-center gap-2 rounded-xl border border-linea text-sm font-semibold text-petroleo-700 disabled:opacity-50"><Camera className="size-5" /> {foto ? "Tomar otra" : "Tomar foto"}</button>
            <button type="button" disabled={guardando} onClick={() => galeria.current?.click()} className="flex h-12 items-center justify-center gap-2 rounded-xl border border-linea text-sm font-semibold text-petroleo-700 disabled:opacity-50"><Images className="size-5" /> Galería</button>
          </div>
          <label className="block text-sm font-medium text-noche-700">Nota<input className={campo} maxLength={300} placeholder="Opcional" value={nota} onChange={(e) => setNota(e.target.value)} /></label>
          {error && <p role="alert" className="rounded-xl bg-rojo-50 px-3 py-2 text-sm text-rojo-600">{error}</p>}
          <button disabled={guardando || demo} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-petroleo-600 text-base font-semibold text-white disabled:opacity-50">{guardando && <Loader2 className="size-5 animate-spin" />} {guardando ? "Enviando…" : "Enviar conteo"}</button>
          <button type="button" disabled={guardando} onClick={() => setAbierto(false)} className="h-11 w-full text-sm font-medium text-suave">Cancelar</button>
        </form>
      )}
    </section>
  );
}
