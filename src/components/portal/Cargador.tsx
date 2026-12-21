"use client";

import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { Upload as Tus } from "tus-js-client";
import { AlertTriangle, CheckCircle2, FileText, ImageIcon, Loader2, RotateCcw, Send, X } from "lucide-react";
import clsx from "clsx";
import { clienteNavegador } from "@/lib/supabase/navegador";
import { SUPABASE_URL } from "@/lib/supabase/config";
import { EXTENSIONES, TAMANO_MAXIMO, extensionDe, fmtTamano, tipoPorNombre } from "@/lib/archivos";
import { finalizarEnvio, iniciarEnvio, registrarDocumento } from "@/lib/acciones/recepcion";

type Estado = "en_espera" | "subiendo" | "validando" | "listo" | "error";
type Item = {
  id: string; archivo: File; tipo: string; estado: Estado; progreso: number; error?: string;
  ruta?: string; subido?: boolean; duplicado?: boolean; vista?: string;
};
export type Confirmacion = { recibidoEn: string; documentos: number; fueraDePlazo: boolean; duplicados: number };
export type CargadorRef = { abrir: (modo: "camara" | "galeria" | "archivos") => void };

const SIMULTANEOS = 3;

export const Cargador = forwardRef<CargadorRef, { habilitado: boolean; corrigeEnvioId?: string; corrigeDocumentoId?: string; onTerminado: (c: Confirmacion) => void }>(
  function Cargador({ habilitado, corrigeEnvioId, corrigeDocumentoId, onTerminado }, ref) {
    const [items, setItems] = useState<Item[]>([]);
    const [enviando, setEnviando] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [comentario, setComentario] = useState("");
    const envio = useRef<{ envioId: string; cocinaId: string; anio: string } | null>(null);
    const camara = useRef<HTMLInputElement>(null);
    const galeria = useRef<HTMLInputElement>(null);
    const archivos = useRef<HTMLInputElement>(null);

    useImperativeHandle(ref, () => ({
      abrir: (modo) => (modo === "camara" ? camara : modo === "galeria" ? galeria : archivos).current?.click(),
    }));

    const actualizar = (id: string, cambios: Partial<Item>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...cambios } : x)));

    function agregar(lista: FileList | null) {
      if (!lista) return;
      const nuevos: Item[] = Array.from(lista).map((archivo) => {
        const tipo = tipoPorNombre(archivo.name, archivo.type);
        const error = !tipo ? "Solo se aceptan JPG, JPEG, PNG y PDF." : archivo.size > TAMANO_MAXIMO ? `Supera el límite de ${fmtTamano(TAMANO_MAXIMO)} por archivo.` : archivo.size === 0 ? "El archivo está vacío." : undefined;
        return {
          id: crypto.randomUUID(), archivo, tipo, estado: error ? "error" : "en_espera", progreso: 0, error,
          vista: tipo.startsWith("image/") ? URL.createObjectURL(archivo) : undefined,
        };
      });
      setItems((xs) => [...xs, ...nuevos]);
    }

    function quitar(id: string) {
      setItems((xs) => xs.filter((x) => x.id !== id || x.estado === "listo" || x.estado === "subiendo" || x.estado === "validando"));
    }

    async function subir(item: Item, token: string) {
      const e = envio.current!;
      const ruta = item.ruta ?? `${e.cocinaId}/${e.anio}/${e.envioId}/${item.id}.${extensionDe(item.tipo)}`;
      actualizar(item.id, { estado: "subiendo", ruta, error: undefined });
      if (!item.subido) {
        await new Promise<void>((resolver, rechazar) => {
          const subida = new Tus(item.archivo, {
            endpoint: `${SUPABASE_URL}/storage/v1/upload/resumable`,
            retryDelays: [0, 2000, 5000, 10000, 20000],
            headers: { authorization: `Bearer ${token}`, "x-upsert": "false" },
            uploadDataDuringCreation: true,
            removeFingerprintOnSuccess: true,
            metadata: { bucketName: "documentos", objectName: ruta, contentType: item.tipo, cacheControl: "3600" },
            chunkSize: 6 * 1024 * 1024,
            onProgress: (enviados, total) => actualizar(item.id, { progreso: Math.round((enviados / total) * 100) }),
            onError: (err) => rechazar(err),
            onSuccess: () => resolver(),
          });
          subida.findPreviousUploads().then((previas) => {
            if (previas.length) subida.resumeFromPreviousUpload(previas[0]);
            subida.start();
          });
        });
        actualizar(item.id, { subido: true, progreso: 100 });
      }
      actualizar(item.id, { estado: "validando" });
      const r = await registrarDocumento({ envioId: e.envioId, ruta, nombreOriginal: item.archivo.name, documentoOriginalId: corrigeDocumentoId ?? null });
      if (!r.ok) {
        // Si el servidor rechazó el contenido, el archivo se descartó: no se reintenta con la misma ruta.
        actualizar(item.id, { estado: "error", error: r.error, subido: false, ruta: undefined });
        return;
      }
      actualizar(item.id, { estado: "listo", duplicado: !!r.datos.duplicadoDe });
    }

    async function enviar(soloFallidos = false) {
      setError(null);
      setEnviando(true);
      try {
        const { data } = await clienteNavegador().auth.getSession();
        const token = data.session?.access_token;
        if (!token) throw new Error("Su sesión expiró. Vuelva a abrir su enlace.");
        if (!envio.current) {
          const r = await iniciarEnvio({ comentario, corrigeEnvioId });
          if (!r.ok) throw new Error(r.error);
          envio.current = r.datos;
        }
        const cola = items.filter((x) => (soloFallidos ? x.estado === "error" && x.tipo && x.archivo.size <= TAMANO_MAXIMO && x.archivo.size > 0 : x.estado === "en_espera"));
        let i = 0;
        const trabajador = async () => {
          while (i < cola.length) {
            const item = cola[i++];
            try { await subir(item, token); }
            catch (err) { actualizar(item.id, { estado: "error", error: `Fallo de conexión: ${(err as Error).message ?? err}. Puede reintentar.` }); }
          }
        };
        await Promise.all(Array.from({ length: SIMULTANEOS }, trabajador));
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setEnviando(false);
      }
    }

    async function terminar() {
      if (!envio.current) return;
      setEnviando(true);
      const r = await finalizarEnvio(envio.current.envioId);
      setEnviando(false);
      if (!r.ok) { setError(r.error); return; }
      onTerminado({ ...r.datos, duplicados: items.filter((x) => x.duplicado).length });
      items.forEach((x) => x.vista && URL.revokeObjectURL(x.vista));
      setItems([]);
      setComentario("");
      envio.current = null;
    }

    const listos = items.filter((x) => x.estado === "listo").length;
    const enEspera = items.filter((x) => x.estado === "en_espera").length;
    const fallidos = items.filter((x) => x.estado === "error").length;
    const reintentables = items.filter((x) => x.estado === "error" && x.tipo && x.archivo.size > 0 && x.archivo.size <= TAMANO_MAXIMO).length;
    const ocupado = enviando || items.some((x) => x.estado === "subiendo" || x.estado === "validando");

    return (
      <div className="space-y-4">
        <input ref={camara} type="file" accept="image/*" capture="environment" multiple hidden onChange={(e) => { agregar(e.target.files); e.target.value = ""; }} />
        <input ref={galeria} type="file" accept="image/jpeg,image/png" multiple hidden onChange={(e) => { agregar(e.target.files); e.target.value = ""; }} />
        <input ref={archivos} type="file" accept={EXTENSIONES} multiple hidden onChange={(e) => { agregar(e.target.files); e.target.value = ""; }} />

        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-petroleo-200 bg-white p-6 text-center text-sm text-suave">
            Añada fotografías o archivos con los botones de arriba. Puede añadir todos los que necesite y hacer varios envíos durante la semana.
          </div>
        ) : (
          <ul className="space-y-2">
            {items.map((x) => (
              <li key={x.id} className="flex items-center gap-3 rounded-xl border border-linea bg-white p-2.5">
                <div className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-fondo">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {x.vista ? <img src={x.vista} alt="" className="size-full object-cover" /> : x.tipo === "application/pdf" ? <FileText className="size-5 text-petroleo-600" /> : <ImageIcon className="size-5 text-suave" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-tinta">{x.archivo.name}</p>
                  <p className={clsx("text-xs", x.estado === "error" ? "text-rojo-600" : x.duplicado ? "text-coral-600" : "text-suave")}>
                    {x.estado === "en_espera" && `${fmtTamano(x.archivo.size)} · listo para enviar`}
                    {x.estado === "subiendo" && `Subiendo… ${x.progreso} %`}
                    {x.estado === "validando" && "Verificando en el servidor…"}
                    {x.estado === "listo" && (x.duplicado ? "Recibido · igual a un archivo enviado antes (administración lo revisará)" : "Recibido y guardado")}
                    {x.estado === "error" && x.error}
                  </p>
                  {(x.estado === "subiendo" || x.estado === "validando") && (
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-fondo"><div className="h-full rounded-full bg-petroleo-500 transition-all" style={{ width: `${x.progreso}%` }} /></div>
                  )}
                </div>
                {x.estado === "listo" && <CheckCircle2 className="size-5 shrink-0 text-verde-500" />}
                {(x.estado === "subiendo" || x.estado === "validando") && <Loader2 className="size-5 shrink-0 animate-spin text-petroleo-500" />}
                {(x.estado === "en_espera" || x.estado === "error") && (
                  <button onClick={() => quitar(x.id)} className="grid size-8 shrink-0 place-items-center rounded-lg text-suave hover:bg-fondo" aria-label={`Quitar ${x.archivo.name}`}><X className="size-4" /></button>
                )}
              </li>
            ))}
          </ul>
        )}

        {items.length > 0 && !envio.current && (
          <textarea value={comentario} onChange={(e) => setComentario(e.target.value)} rows={2} placeholder="Comentario para administración (opcional)"
            className="w-full rounded-xl border border-linea bg-white p-3 text-sm outline-none focus:border-petroleo-400" />
        )}

        {error && <p role="alert" className="flex items-start gap-2 rounded-xl bg-rojo-50 px-3 py-2 text-sm text-rojo-600"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{error}</p>}

        {!habilitado && items.length > 0 && <p className="rounded-xl bg-dorado-100 px-3 py-2 text-xs text-dorado-600">Modo demostración: el envío real se activa al conectar Supabase.</p>}

        <div className="grid gap-2">
          {enEspera > 0 && (
            <button disabled={!habilitado || ocupado} onClick={() => enviar(false)}
              className="flex h-12 items-center justify-center gap-2 rounded-xl bg-petroleo-600 text-sm font-semibold text-white shadow-sm hover:bg-petroleo-700 disabled:opacity-50">
              {ocupado ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Enviar {enEspera} {enEspera === 1 ? "archivo" : "archivos"}
            </button>
          )}
          {reintentables > 0 && !ocupado && envio.current && (
            <button onClick={() => enviar(true)} className="flex h-11 items-center justify-center gap-2 rounded-xl border border-coral-500 bg-white text-sm font-semibold text-coral-600">
              <RotateCcw className="size-4" /> Reintentar {reintentables} {reintentables === 1 ? "fallido" : "fallidos"}
            </button>
          )}
          {listos > 0 && enEspera === 0 && !ocupado && (
            <button onClick={terminar} className="flex h-12 items-center justify-center gap-2 rounded-xl bg-noche-800 text-sm font-semibold text-white">
              <CheckCircle2 className="size-4 text-dorado-400" /> Terminar envío ({listos} recibidos{fallidos ? `, ${fallidos} con error` : ""})
            </button>
          )}
        </div>
      </div>
    );
  },
);
