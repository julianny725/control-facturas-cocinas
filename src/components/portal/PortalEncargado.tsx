"use client";

import { useCallback, useRef, useState, useTransition } from "react";
import clsx from "clsx";
import {
  Camera, ChefHat, CheckCircle2, ChevronLeft, Clock, FileText, FileUp, Images, Inbox, MessageSquare, ListChecks, Eye, AlertTriangle, LogOut, Reply, X, Coins,
} from "lucide-react";
import { fmtFecha, fmtHora, fmtRD2 } from "@/lib/formato";
import { fmtTamano } from "@/lib/archivos";
import { atenderObservacion, enlaceDocumento, responderObservacion } from "@/lib/acciones/recepcion";
import { salirPortal } from "@/lib/acciones/sesion";
import { DialogoConfirmacion } from "@/components/ui/DialogoConfirmacion";
import { CajaEncargado } from "@/components/caja/CajaEncargado";
import type { CajaPortal } from "@/lib/datos-caja";
import { Cargador, type CargadorRef, type Confirmacion, type SinTerminar } from "./Cargador";

export type DatosPortal = {
  nombre: string; cocina: string; provincia: string;
  /** Null si la cocina todavía no tiene caja chica. */
  caja: CajaPortal | null;
  periodo: { apertura: string; cierre: string } | null;
  ahora: number;
  stats: { enviosSemana: number; documentosSemana: number; facturasSemana: number; pendientes: number };
  observaciones: { id: string; texto: string; creado: string; mia: boolean; respuestaA: string | null; leida: boolean; correccion: boolean; documento: string | null; documentoId: string | null; envioId: string | null }[];
  envios: { id: string; recibido: string; archivos: number; estado: string; fueraDePlazo: boolean; corrige: boolean }[];
  documentos: { id: string; nombre: string; tipo: string; tamano: number; subido: string; envioId: string; estado: string | null; esCorreccion: boolean; originalId: string | null; suplidor: string | null; motivo: string | null }[];
};

type Vista = "inicio" | "enviar" | "documentos" | "observaciones" | "entregas" | "caja";
const ESTADO_ENVIO: Record<string, string> = { recibido: "Recibido", en_cola: "En cola de análisis", procesando: "Analizando", procesado: "Procesado", con_errores: "Con errores" };
const ESTADO_FACTURA: Record<string, [string, string]> = {
  aprobada: ["Aprobada", "bg-verde-50 text-verde-600"], rechazada: ["Rechazada", "bg-rojo-50 text-rojo-600"],
  pendiente_revision: ["En revisión", "bg-ambar-50 text-ambar-600"], rnc_no_coincide: ["Observada", "bg-coral-50 text-coral-600"],
  fuera_del_corte: ["Observada", "bg-coral-50 text-coral-600"], posible_duplicado: ["Observada", "bg-coral-50 text-coral-600"],
  documento_ilegible: ["Ilegible", "bg-coral-50 text-coral-600"], datos_incompletos: ["Incompleta", "bg-ambar-50 text-ambar-600"],
};

export function PortalEncargado({ datos, demo }: { datos: DatosPortal; demo: boolean }) {
  const [vista, setVista] = useState<Vista>("inicio");
  const [confirmacion, setConfirmacion] = useState<Confirmacion | null>(null);
  const [correccion, setCorreccion] = useState<{ envioId: string; documentoId: string; nombre: string; observacionId?: string } | null>(null);
  const [sinTerminar, setSinTerminar] = useState<SinTerminar>({ fotos: 0, enviando: false });
  const [saliendo, setSaliendo] = useState(false);
  const [visor, setVisor] = useState<{ url: string; tipo: string; nombre: string } | null>(null);
  const [respuesta, setRespuesta] = useState<{ id: string; texto: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const cargador = useRef<CargadorRef>(null);

  const sinLeer = datos.observaciones.filter((o) => !o.mia && !o.leida).length;
  const cierre = datos.periodo ? new Date(datos.periodo.cierre).getTime() : null;
  const horasRestantes = cierre ? Math.max(0, Math.floor((cierre - datos.ahora) / 3600000)) : null;

  // Sin semana vigente no se insiste: el conteo sigue disponible dentro de Caja chica.
  const cierreHecho = !!datos.caja?.cierres.some((c) => datos.periodo && Date.parse(c.creado) >= Date.parse(datos.periodo.apertura));
  const pedirCierre = !!datos.caja && !cierreHecho && horasRestantes !== null && horasRestantes < 48;

  const abrirCarga = (modo: "camara" | "galeria" | "archivos") => {
    setConfirmacion(null);
    setVista("enviar");
    setTimeout(() => cargador.current?.abrir(modo), 50);
  };

  const irAInicio = useCallback(() => { setSaliendo(false); setVista("inicio"); setCorreccion(null); setSinTerminar({ fotos: 0, enviando: false }); }, []);
  const volver = () => {
    if (vista === "enviar" && (sinTerminar.fotos > 0 || sinTerminar.enviando)) setSaliendo(true);
    else irAInicio();
  };
  const terminado = (c: Confirmacion) => {
    const obs = correccion?.observacionId;
    setConfirmacion(c);
    irAInicio();
    if (obs) iniciar(async () => { const r = await atenderObservacion(obs); if (!r.ok) setError(r.error); });
  };
  const yaCorregido = (documentoId: string | null) => !!documentoId && datos.documentos.some((d) => d.originalId === documentoId);

  const ver = (id: string) => iniciar(async () => {
    if (demo) return;
    const r = await enlaceDocumento(id);
    if (r.ok) setVisor(r.datos); else setError(r.error);
  });

  const Encabezado = ({ titulo }: { titulo: string }) => (
    <div className="mb-4 flex items-center gap-2">
      <button onClick={volver} className="grid size-10 place-items-center rounded-xl border border-linea bg-panel" aria-label="Volver"><ChevronLeft className="size-5" /></button>
      <h2 className="font-display text-xl font-semibold text-noche-800">{titulo}</h2>
    </div>
  );

  return (
    <div className="mx-auto min-h-screen max-w-lg bg-fondo pb-10">
      {demo && <div className="bg-dorado-100 px-4 py-1.5 text-center text-[11.5px] font-medium text-dorado-600">Vista previa con datos de demostración</div>}

      <header className="rounded-b-3xl bg-petroleo-700 px-5 pb-6 pt-5 text-white">
        <div className="flex items-center justify-between">
          <p className="text-[10.5px] uppercase tracking-[0.2em] text-dorado-400">Portal del encargado</p>
          {!demo && vista === "inicio" && <form action={salirPortal}><button className="flex items-center gap-1.5 rounded-lg px-2 py-2 text-xs text-white/70"><LogOut className="size-4" /> Salir</button></form>}
        </div>
        <h1 className="mt-1 font-display text-2xl font-semibold leading-tight">{datos.nombre}</h1>
        <p className="mt-0.5 flex items-center gap-1.5 text-sm text-white/70"><ChefHat className="size-4" /> {datos.cocina} · {datos.provincia}</p>
        {datos.periodo && (
          <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-white/5 p-3">
              <p className="text-white/50">Semana vigente</p>
              <p className="mt-0.5 font-semibold">{fmtFecha(datos.periodo.apertura)} – {fmtFecha(datos.periodo.cierre)}</p>
            </div>
            <div className={clsx("rounded-xl p-3", horasRestantes !== null && horasRestantes < 24 ? "bg-coral-500/20" : "bg-white/5")}>
              <p className="text-white/50">Cierre</p>
              <p className="mt-0.5 font-semibold">{fmtFecha(datos.periodo.cierre)} · {fmtHora(datos.periodo.cierre)}</p>
              {horasRestantes !== null && <p className={clsx("mt-0.5", horasRestantes < 24 ? "text-coral-500" : "text-dorado-300")}>{horasRestantes >= 48 ? `Faltan ${Math.floor(horasRestantes / 24)} días` : `Faltan ${horasRestantes} horas`}</p>}
            </div>
          </div>
        )}
      </header>

      <main className="px-4 pt-5">
        {error && <p role="alert" className="mb-4 flex justify-between rounded-xl bg-rojo-50 px-3 py-2 text-sm text-rojo-600">{error}<button onClick={() => setError(null)}><X className="size-4" /></button></p>}

        {confirmacion && (
          <div className="mb-5 rounded-2xl border border-verde-500/30 bg-verde-50 p-4">
            <p className="flex items-center gap-2 font-semibold text-verde-600"><CheckCircle2 className="size-5" /> Envío recibido</p>
            <p className="mt-1 text-sm text-tinta">
              Se recibieron <strong>{confirmacion.documentos}</strong> {confirmacion.documentos === 1 ? "documento" : "documentos"} el {fmtFecha(confirmacion.recibidoEn)} a las {fmtHora(confirmacion.recibidoEn)}.
            </p>
            {datos.caja && <p className="mt-1 text-xs text-suave">Se descontará de su caja chica cuando se termine de leer.</p>}
            {confirmacion.fueraDePlazo && <p className="mt-1 text-xs text-coral-600">Este envío llegó después del cierre de la semana y quedará marcado como fuera de plazo.</p>}
            {confirmacion.duplicados > 0 && <p className="mt-1 text-xs text-coral-600">{confirmacion.duplicados} archivo(s) son iguales a otros enviados antes. Administración los revisará.</p>}
            <button onClick={() => setConfirmacion(null)} className="mt-2 text-xs font-semibold text-verde-600 underline">Cerrar</button>
          </div>
        )}

        {vista === "inicio" && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Dato etiqueta="Facturas recibidas esta semana" valor={datos.stats.documentosSemana} />
              <Dato etiqueta="Documentos pendientes de revisión" valor={datos.stats.pendientes} alerta={datos.stats.pendientes > 0} />
            </div>
            {sinLeer > 0 && (
              <button onClick={() => setVista("observaciones")} className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-coral-500/40 bg-coral-50 p-4 text-left">
                <AlertTriangle className="size-5 shrink-0 text-coral-600" />
                <span className="text-sm text-tinta"><strong>{sinLeer}</strong> {sinLeer === 1 ? "observación nueva" : "observaciones nuevas"} de administración</span>
              </button>
            )}
            {pedirCierre && (
              <button onClick={() => { setConfirmacion(null); setVista("caja"); }} className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-ambar-500/40 bg-ambar-50 p-4 text-left">
                <Coins className="size-5 shrink-0 text-ambar-600" />
                <span className="text-sm text-tinta">Falta el <strong>cierre de caja</strong> de esta semana: cuente el efectivo y mande la foto</span>
              </button>
            )}
            <div className="mt-5 grid grid-cols-2 gap-3">
              <BotonGrande icono={Camera} titulo="Tomar fotografías" principal onClick={() => abrirCarga("camara")} />
              <BotonGrande icono={Images} titulo="Seleccionar imágenes" onClick={() => abrirCarga("galeria")} />
              <BotonGrande icono={FileUp} titulo="Subir facturas" detalle="JPG, PNG o PDF" onClick={() => abrirCarga("archivos")} />
              <BotonGrande icono={FileText} titulo="Ver mis documentos" onClick={() => setVista("documentos")} />
              <BotonGrande icono={MessageSquare} titulo="Consultar observaciones" contador={sinLeer} onClick={() => setVista("observaciones")} />
              <BotonGrande icono={ListChecks} titulo="Estado de mis entregas" onClick={() => setVista("entregas")} />
              {datos.caja && <div className="col-span-2 grid"><BotonGrande icono={Coins} titulo="Caja chica" detalle={datos.caja.saldo < 0 ? `Se pasó por ${fmtRD2(-datos.caja.saldo)}` : `Le quedan ${fmtRD2(datos.caja.saldo)}`} onClick={() => { setConfirmacion(null); setVista("caja"); }} /></div>}
            </div>
            <h3 className="mb-2 mt-7 text-xs font-semibold uppercase tracking-[0.16em] text-suave">Últimas entregas</h3>
            <ListaEnvios envios={datos.envios.slice(0, 4)} />
            <p className="mt-6 text-center text-[11px] text-suave">Límite técnico: {fmtTamano(50 * 1024 * 1024)} por archivo. Sin límite de cantidad de fotografías ni de envíos.</p>
          </>
        )}

        {vista === "enviar" && (
          <>
            <Encabezado titulo={correccion ? "Enviar corrección" : "Enviar documentos"} />
            {correccion && <p className="mb-3 rounded-xl bg-petroleo-50 px-3 py-2 text-xs text-petroleo-700">Corrección de “{correccion.nombre}”. El original se conserva; este envío queda relacionado con él.</p>}
            <div className="mb-4 grid grid-cols-3 gap-2">
              <BotonPeque icono={Camera} t="Cámara" onClick={() => cargador.current?.abrir("camara")} />
              <BotonPeque icono={Images} t="Galería" onClick={() => cargador.current?.abrir("galeria")} />
              <BotonPeque icono={FileUp} t="Archivos" onClick={() => cargador.current?.abrir("archivos")} />
            </div>
            <Cargador ref={cargador} habilitado={!demo} corrigeEnvioId={correccion?.envioId} corrigeDocumentoId={correccion?.documentoId}
              onSinTerminar={setSinTerminar} onTerminado={terminado} />
          </>
        )}

        {vista === "documentos" && (
          <>
            <Encabezado titulo="Mis documentos" />
            <p className="mb-3 text-xs text-suave">Los documentos enviados no se pueden modificar ni sustituir. Si hay un error, envíe una corrección relacionada.</p>
            <ul className="space-y-2">
              {datos.documentos.length === 0 && <li className="rounded-xl bg-panel p-6 text-center text-sm text-suave">Aún no ha enviado documentos.</li>}
              {datos.documentos.map((d) => {
                const [et, cls] = d.estado ? ESTADO_FACTURA[d.estado] ?? ["En revisión", "bg-ambar-50 text-ambar-600"] : ["Recibido", "bg-petroleo-50 text-petroleo-700"];
                return (
                  <li key={d.id} className="rounded-xl border border-linea bg-panel p-3">
                    <div className="flex items-start gap-3">
                      <button type="button" disabled={pendiente || demo} onClick={() => ver(d.id)} aria-label={`Abrir ${d.suplidor ?? d.nombre}`} className="relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-lg border border-linea bg-fondo">
                        {d.tipo === "application/pdf" ? <FileText className="size-6 text-petroleo-600" /> : <Images className="size-6 text-petroleo-600" />}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {!demo && d.tipo !== "application/pdf" && <img src={`/api/miniatura/${d.id}`} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} className="absolute inset-0 size-full object-cover" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{d.suplidor ?? d.nombre}</p>
                        <p className="text-xs text-suave">{fmtFecha(d.subido)} · {fmtHora(d.subido)} · {fmtTamano(d.tamano)}{d.esCorreccion && " · corrección"}</p>
                        {d.suplidor && <p className="truncate text-[11px] text-suave">{d.nombre}</p>}
                      </div>
                      <span className={clsx("rounded-full px-2 py-0.5 text-[11px] font-medium", cls)}>{et}</span>
                    </div>
                    {d.motivo && <p className="mt-2 rounded-lg bg-coral-50 px-3 py-2 text-xs text-tinta"><strong>Motivo:</strong> {d.motivo}</p>}
                    <div className="mt-2 flex gap-2">
                      <button disabled={pendiente || demo} onClick={() => ver(d.id)} className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-petroleo-700 hover:bg-petroleo-50 disabled:opacity-50"><Eye className="size-3.5" /> Ver</button>
                      <button onClick={() => { setCorreccion({ envioId: d.envioId, documentoId: d.id, nombre: d.nombre }); setConfirmacion(null); setVista("enviar"); }} className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-petroleo-700 hover:bg-petroleo-50"><Reply className="size-3.5" /> Enviar corrección</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}

        {vista === "observaciones" && (
          <>
            <Encabezado titulo="Observaciones" />
            <ul className="space-y-3">
              {datos.observaciones.filter((o) => !o.respuestaA).length === 0 && <li className="rounded-xl bg-panel p-6 text-center text-sm text-suave">No tiene observaciones de administración.</li>}
              {datos.observaciones.filter((o) => !o.respuestaA).map((o) => (
                <li key={o.id} className={clsx("rounded-2xl border bg-panel p-4", !o.leida && !o.mia ? "border-coral-500/50" : "border-linea")}>
                  <div className="flex items-center justify-between gap-2 text-xs text-suave">
                    <span>Administración · {fmtFecha(o.creado)} {fmtHora(o.creado)}</span>
                    {o.correccion && <span className="rounded-full bg-coral-50 px-2 py-0.5 font-semibold text-coral-600">Solicita corrección</span>}
                  </div>
                  <p className="mt-1.5 text-sm text-tinta">{o.texto}</p>
                  {o.documento && <p className="mt-1 text-xs text-suave">Documento: {o.documento}</p>}
                  {datos.observaciones.filter((r) => r.respuestaA === o.id).map((r) => (
                    <p key={r.id} className="mt-2 rounded-xl bg-fondo px-3 py-2 text-sm"><span className="text-xs text-suave">Su respuesta · {fmtFecha(r.creado)}:</span> {r.texto}</p>
                  ))}
                  {!o.mia && o.documentoId && o.envioId && respuesta?.id !== o.id && (o.correccion || yaCorregido(o.documentoId)) && (
                    <>
                      {yaCorregido(o.documentoId) && <p className="mt-3 flex items-center gap-1.5 text-sm font-medium text-verde-600"><CheckCircle2 className="size-4" /> Ya envió una foto nueva</p>}
                      <button onClick={() => { setCorreccion({ envioId: o.envioId!, documentoId: o.documentoId!, nombre: o.documento ?? "la factura", observacionId: o.id }); setConfirmacion(null); setVista("enviar"); }}
                        className={clsx("mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold", yaCorregido(o.documentoId) ? "border border-linea bg-panel text-petroleo-700" : "bg-petroleo-600 text-white")}>
                        <Camera className="size-4" /> {yaCorregido(o.documentoId) ? "Enviar otra foto" : "Enviar foto nueva"}
                      </button>
                    </>
                  )}
                  {respuesta?.id === o.id ? (
                    <div className="mt-3 space-y-2">
                      <textarea autoFocus rows={3} value={respuesta.texto} onChange={(e) => setRespuesta({ id: o.id, texto: e.target.value })} className="w-full rounded-xl border border-linea p-3 text-sm outline-none focus:border-petroleo-400" />
                      <div className="flex gap-2">
                        <button disabled={pendiente || demo} onClick={() => iniciar(async () => { const r = await responderObservacion(o.id, respuesta.texto); if (r.ok) setRespuesta(null); else setError(r.error); })}
                          className="rounded-xl bg-petroleo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Enviar respuesta</button>
                        <button onClick={() => setRespuesta(null)} className="rounded-xl px-3 py-2 text-sm text-suave">Cancelar</button>
                      </div>
                    </div>
                  ) : (
                    <button onClick={() => setRespuesta({ id: o.id, texto: "" })} className="mt-2 text-xs font-semibold text-petroleo-700">Responder</button>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}

        {vista === "caja" && datos.caja && (
          <>
            <Encabezado titulo="Caja chica" />
            <CajaEncargado caja={datos.caja} cierreHecho={cierreHecho} demo={demo} ocupado={pendiente || demo} onVer={ver} onEnviar={() => abrirCarga("camara")} />
          </>
        )}

        {vista === "entregas" && (
          <>
            <Encabezado titulo="Estado de mis entregas" />
            <ListaEnvios envios={datos.envios} />
          </>
        )}
      </main>

      <DialogoConfirmacion
        abierto={saliendo}
        titulo={sinTerminar.enviando ? "Sus fotos se están enviando" : "Todavía no ha enviado sus fotos"}
        mensaje={sinTerminar.enviando ? "Si sale ahora, las que faltan no llegarán. Espere a que termine." : `Si sale ahora, ${sinTerminar.fotos === 1 ? "se quitará 1 archivo" : `se quitarán ${sinTerminar.fotos} archivos`} de la lista y tendrá que escogerlos otra vez.`}
        textoCancelar="Quedarme aquí" textoConfirmar={sinTerminar.enviando ? "Salir de todos modos" : "Salir sin enviar"} peligro
        onCancelar={() => setSaliendo(false)} onConfirmar={irAInicio}
      />

      {visor && (
        <div className="fixed inset-0 z-50 flex flex-col bg-noche-900/95" role="dialog" aria-label={visor.nombre}>
          <div className="flex items-center justify-between p-3 text-white">
            <p className="truncate text-sm">{visor.nombre}</p>
            <button onClick={() => setVisor(null)} className="grid size-10 place-items-center rounded-xl bg-white/10" aria-label="Cerrar"><X className="size-5" /></button>
          </div>
          {visor.tipo === "application/pdf"
            ? <iframe src={visor.url} className="flex-1 bg-panel" title={visor.nombre} />
            // eslint-disable-next-line @next/next/no-img-element
            : <img src={visor.url} alt={visor.nombre} className="min-h-0 flex-1 object-contain" />}
        </div>
      )}
    </div>
  );

  function ListaEnvios({ envios }: { envios: DatosPortal["envios"] }) {
    if (envios.length === 0) return <p className="rounded-xl bg-panel p-6 text-center text-sm text-suave">Todavía no hay envíos.</p>;
    return (
      <ul className="space-y-2">
        {envios.map((e) => (
          <li key={e.id} className="flex items-center gap-3 rounded-xl border border-linea bg-panel p-3">
            <span className="grid size-9 place-items-center rounded-full bg-petroleo-50 text-petroleo-600"><Inbox className="size-4" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{e.archivos} {e.archivos === 1 ? "archivo" : "archivos"}{e.corrige && " · corrección"}</p>
              <p className="text-xs text-suave">{fmtFecha(e.recibido)} · {fmtHora(e.recibido)}</p>
            </div>
            <div className="text-right">
              <p className="text-xs font-medium text-noche-700">{ESTADO_ENVIO[e.estado] ?? e.estado}</p>
              {e.fueraDePlazo && <p className="flex items-center justify-end gap-1 text-[11px] text-coral-600"><Clock className="size-3" /> Fuera de plazo</p>}
            </div>
          </li>
        ))}
      </ul>
    );
  }
}

function Dato({ etiqueta, valor, alerta }: { etiqueta: string; valor: number; alerta?: boolean }) {
  return (
    <div className="rounded-2xl border border-linea bg-panel p-4">
      <p className={clsx("num font-display text-3xl font-semibold", alerta ? "text-coral-600" : "text-noche-800")}>{valor}</p>
      <p className="mt-0.5 text-xs leading-snug text-suave">{etiqueta}</p>
    </div>
  );
}

function BotonGrande({ icono: I, titulo, detalle, principal, contador, onClick }: { icono: React.ElementType; titulo: string; detalle?: string; principal?: boolean; contador?: number; onClick: () => void }) {
  return (
    <button onClick={onClick} className={clsx("relative flex min-h-28 flex-col items-start justify-between rounded-2xl p-4 text-left shadow-sm transition active:scale-[0.98]",
      principal ? "bg-petroleo-600 text-white" : "border border-linea bg-panel text-noche-800")}>
      <I className={clsx("size-6", principal ? "text-dorado-300" : "text-petroleo-600")} />
      <span>
        <span className="block text-[15px] font-semibold leading-tight">{titulo}</span>
        {detalle && <span className={clsx("text-[11px]", principal ? "text-white/70" : "text-suave")}>{detalle}</span>}
      </span>
      {!!contador && <span className="absolute right-3 top-3 grid min-w-6 place-items-center rounded-full bg-coral-500 px-1.5 text-xs font-bold text-white">{contador}</span>}
    </button>
  );
}

function BotonPeque({ icono: I, t, onClick }: { icono: React.ElementType; t: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex flex-col items-center gap-1 rounded-xl border border-linea bg-panel py-3 text-xs font-semibold text-noche-700">
      <I className="size-5 text-petroleo-600" /> {t}
    </button>
  );
}
