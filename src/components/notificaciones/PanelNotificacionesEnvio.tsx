"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import clsx from "clsx";
import { CheckCircle2, CircleAlert, Copy, Loader2, Mail, MessageCircle, Plus, Send, X } from "lucide-react";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import type { Cocina } from "@/lib/cocinas";
import { fmtFecha, fmtHora } from "@/lib/formato";
import { fmtTelefono } from "@/lib/notificaciones/telefono";
import { ejecutarAvisos, guardarAjustesNotificaciones } from "@/lib/acciones/notificaciones";
import type { AjustesNotificaciones } from "@/lib/notificaciones/enviar";
import { ResumenSemanal } from "./ResumenSemanal";
import type { EstadoCanales, FilaEntrante, FilaNotificacion } from "@/lib/datos-notificaciones";

type Ajustes = AjustesNotificaciones;

const AVISO: Record<string, string> = {
  correccion: "Corrección solicitada", recordatorio: "Recordatorio de envío", alertas_altas: "Resumen de alertas altas", acuse_recibo: "Acuse de recibo",
  cierre_semanal: "Cierre de la semana", resumen_semanal: "Resumen semanal",
};
const ESTADO: Record<FilaNotificacion["estado"], { texto: string; clase: string }> = {
  pendiente: { texto: "Enviando", clase: "bg-fondo text-suave" },
  enviada: { texto: "Enviada", clase: "bg-petroleo-50 text-petroleo-700" },
  entregada: { texto: "Entregada", clase: "bg-verde-50 text-verde-600" },
  fallida: { texto: "Falló", clase: "bg-rojo-50 text-rojo-600" },
  sin_configurar: { texto: "Sin configurar", clase: "bg-ambar-50 text-ambar-600" },
};
const ENTRANTE: Record<string, string> = {
  registrado: "bg-verde-50 text-verde-600", rechazado: "bg-coral-50 text-coral-600", error: "bg-rojo-50 text-rojo-600", recibido: "bg-fondo text-suave",
};
const destino = (n: FilaNotificacion) => (n.canal === "whatsapp" && /^\d+$/.test(n.destinatario) ? fmtTelefono(n.destinatario) : n.destinatario);

function Requisito({ listo, nombre, tecnico, detalle }: { listo: boolean; nombre: string; tecnico: string; detalle: string }) {
  return (
    <li className="flex items-start gap-2.5 py-1.5">
      {listo ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-verde-500" /> : <CircleAlert className="mt-0.5 size-4 shrink-0 text-ambar-500" />}
      <div className="min-w-0 text-sm">
        <span className="font-semibold text-noche-800">{nombre}</span>
        <span className={clsx("ml-2 text-xs", listo ? "text-verde-600" : "text-ambar-600")}>{listo ? "listo" : "falta"}</span>
        {!listo && (
          <details className="text-xs text-suave">
            <summary className="cursor-pointer text-petroleo-700">Cómo configurarlo</summary>
            <p className="mt-1">{detalle}</p>
            <p className="mt-1">En Vercel se guarda como <code className="break-all font-mono text-noche-800">{tecnico}</code></p>
          </details>
        )}
      </div>
    </li>
  );
}

export function PanelNotificacionesEnvio({ cocinas, canales, ajustes, puedeGestionar, notificaciones, entrantes }: {
  cocinas: Cocina[]; canales: EstadoCanales; ajustes: Ajustes; puedeGestionar: boolean; notificaciones: FilaNotificacion[]; entrantes: FilaEntrante[];
}) {
  const [a, setA] = useState<Ajustes>(ajustes);
  const [nuevo, setNuevo] = useState("");
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [ocupado, iniciar] = useTransition();
  const [tab, setTab] = useState<"salientes" | "entrantes">("salientes");
  const cocina = (id: string | null) => cocinas.find((c) => c.id === id)?.nombreCorto ?? "—";
  const cambiado = JSON.stringify(a) !== JSON.stringify(ajustes);

  const guardar = (v: Ajustes) => iniciar(async () => {
    const r = await guardarAjustesNotificaciones(v);
    setMensaje(r.ok ? { ok: true, texto: "Ajustes guardados." } : { ok: false, texto: r.error });
  });
  const agregar = () => {
    const c = nuevo.trim().toLowerCase();
    if (!c) return;
    if (!a.correo_destinatarios.includes(c)) setA({ ...a, correo_destinatarios: [...a.correo_destinatarios, c] });
    setNuevo("");
  };
  const ejecutar = () => iniciar(async () => {
    const r = await ejecutarAvisos();
    if (!r.ok) return setMensaje({ ok: false, texto: r.error });
    const rec = Object.entries(r.datos.recordatorios).map(([k, n]) => `${n} ${k.replace("_", " ")}`).join(", ") || "ninguno pendiente";
    setMensaje({ ok: true, texto: `Recordatorios: ${rec}. Alertas altas nuevas: ${r.datos.alertas}${r.datos.alertas ? ` (${r.datos.estadoAlertas.replace("_", " ")})` : ""}.` });
  });

  const enviadas = notificaciones.filter((n) => n.estado === "enviada" || n.estado === "entregada").length;
  const problemas = notificaciones.filter((n) => n.estado === "fallida" || n.estado === "sin_configurar").length;

  return (
    <div className="space-y-6">
      {puedeGestionar && <ResumenSemanal ajustes={a} cambiar={setA} guardar={() => guardar(a)} cambiado={cambiado} guardando={ocupado} canales={canales} />}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Tarjeta titulo={<span className="flex items-center gap-2"><MessageCircle className="size-4 text-petroleo-600" />WhatsApp Business</span>}
          subtitulo="Recibir fotos de facturas y avisar a los encargados">
          <ul className="divide-y divide-linea">
            <Requisito listo={canales.whatsapp} nombre="Permiso para enviar mensajes" tecnico="WHATSAPP_TOKEN y WHATSAPP_PHONE_NUMBER_ID" detalle="Meta for Developers → su app → WhatsApp → Configuración de la API (token permanente de usuario del sistema)." />
            <Requisito listo={canales.webhook} nombre="Permiso para recibir fotos" tecnico="WHATSAPP_APP_SECRET y WHATSAPP_VERIFY_TOKEN" detalle="Secreto de la app (Configuración › Básica) y una palabra clave que usted inventa para verificar el webhook." />
            <Requisito listo={!!canales.plantillaCorreccion} nombre="Mensaje para pedir una foto nueva" tecnico="WHATSAPP_PLANTILLA_CORRECCION" detalle={canales.plantillaCorreccion ? `Plantilla: ${canales.plantillaCorreccion}` : "Plantilla aprobada por Meta con 3 variables: nombre, cocina y motivo."} />
            <Requisito listo={!!canales.plantillaRecordatorio} nombre="Mensaje de recordatorio" tecnico="WHATSAPP_PLANTILLA_RECORDATORIO" detalle={canales.plantillaRecordatorio ? `Plantilla: ${canales.plantillaRecordatorio}` : "Plantilla aprobada con 3 variables: nombre, cocina y fecha de cierre."} />
            <Requisito listo={!!canales.plantillaResumen} nombre="Mensaje del resumen semanal" tecnico="WHATSAPP_PLANTILLA_RESUMEN" detalle="Plantilla aprobada con 5 variables: semana, gasto, detalle por cocina, quién no envió y alertas." />
          </ul>
          <div className="mt-3 rounded-xl bg-fondo p-3 text-xs">
            <p className="text-suave">Dirección para pegar en Meta (campo <b>messages</b>):</p>
            <div className="mt-1 flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-noche-800">{canales.urlWebhook}</code>
              <button type="button" className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-petroleo-700 hover:bg-panel"
                onClick={() => { navigator.clipboard.writeText(canales.urlWebhook); setCopiado(true); setTimeout(() => setCopiado(false), 1500); }}>
                <Copy className="size-3.5" />{copiado ? "Copiado" : "Copiar"}
              </button>
            </div>
          </div>
        </Tarjeta>

        <Tarjeta titulo={<span className="flex items-center gap-2"><Mail className="size-4 text-petroleo-600" />Correo</span>}
          subtitulo="Resúmenes de alertas altas para administración y avisos a encargados con correo">
          <ul className="divide-y divide-linea">
            <Requisito listo={canales.correo} nombre="Correo de la plataforma" tecnico="RESEND_API_KEY y CORREO_REMITENTE" detalle={canales.remitente ? `Remitente: ${canales.remitente}` : "resend.com → API Keys, con un dominio verificado. Remitente, p. ej.: Facturas <avisos@sudominio.com>"} />
            <Requisito listo={canales.cron} nombre="Avisos automáticos cada hora" tecnico="CRON_SECRET" detalle="Envía los recordatorios antes del cierre y resumen de alertas." />
          </ul>

          <div className="mt-4 space-y-3 border-t border-linea pt-4">
            <div className="flex flex-wrap gap-4 text-sm">
              {(["whatsapp_activo", "correo_activo"] as const).map((k) => (
                <label key={k} className="flex items-center gap-2">
                  <input type="checkbox" className="size-4 accent-petroleo-600" disabled={!puedeGestionar} checked={a[k]} onChange={(e) => setA({ ...a, [k]: e.target.checked })} />
                  {k === "whatsapp_activo" ? "Enviar por WhatsApp" : "Enviar por correo"}
                </label>
              ))}
            </div>
            <div>
              <p className="text-xs font-medium text-noche-700">Quién recibe las alertas y el resumen semanal</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {a.correo_destinatarios.map((c) => (
                  <span key={c} className="inline-flex items-center gap-1 rounded-full bg-petroleo-50 px-2.5 py-1 text-xs text-petroleo-800">
                    {c}
                    {puedeGestionar && <button type="button" aria-label={`Quitar ${c}`} onClick={() => setA({ ...a, correo_destinatarios: a.correo_destinatarios.filter((x) => x !== c) })}><X className="size-3" /></button>}
                  </span>
                ))}
                {!a.correo_destinatarios.length && <span className="text-xs text-suave">Ninguno todavía.</span>}
              </div>
              {puedeGestionar && (
                <div className="mt-2 flex gap-2">
                  <input type="email" value={nuevo} onChange={(e) => setNuevo(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), agregar())}
                    placeholder="correo@empresa.com" className="min-w-0 flex-1 rounded-xl border border-linea px-3 py-1.5 text-sm outline-none focus:border-petroleo-400" />
                  <Boton variante="secundario" type="button" onClick={agregar}><Plus className="size-4" />Agregar</Boton>
                </div>
              )}
            </div>
            {puedeGestionar && (
              <div className="flex flex-wrap items-center gap-2">
                <Boton type="button" disabled={!cambiado || ocupado} onClick={() => guardar(a)}>{ocupado && <Loader2 className="size-4 animate-spin" />}Guardar ajustes</Boton>
                <Boton variante="secundario" type="button" disabled={ocupado} onClick={ejecutar}><Send className="size-4" />Revisar y enviar avisos ahora</Boton>
              </div>
            )}
            {mensaje && <p className={clsx("text-xs", mensaje.ok ? "text-verde-600" : "text-rojo-600")}>{mensaje.texto}</p>}
          </div>
        </Tarjeta>
      </div>

      <Tarjeta
        titulo="Historial de mensajes"
        subtitulo={`${enviadas} enviados o entregados · ${problemas} con problema (de los últimos ${notificaciones.length})`}
        accion={
          <div className="flex rounded-xl border border-linea p-0.5 text-xs">
            {(["salientes", "entrantes"] as const).map((t) => (
              <button key={t} type="button" onClick={() => setTab(t)}
                className={clsx("rounded-lg px-3 py-1.5", tab === t ? "bg-petroleo-600 text-white" : "text-noche-700 hover:bg-petroleo-50")}>
                {t === "salientes" ? `Avisos enviados (${notificaciones.length})` : `Recibidos por WhatsApp (${entrantes.length})`}
              </button>
            ))}
          </div>
        }
        cuerpoClassName="p-0 pt-3"
      >
        <div className="fichas overflow-x-auto">
          {tab === "salientes" ? (
            <table className="w-full text-sm">
              <thead className="text-left text-[11px] uppercase tracking-wider text-suave">
                <tr className="border-b border-linea"><th className="px-5 py-2 font-medium">Fecha</th><th className="px-3 py-2 font-medium">Aviso</th><th className="px-3 py-2 font-medium">Canal y destino</th><th className="px-3 py-2 font-medium">Cocina</th><th className="px-5 py-2 font-medium">Resultado</th></tr>
              </thead>
              <tbody>
                {notificaciones.map((n) => (
                  <tr key={n.id} className="border-b border-linea/70 align-top last:border-0">
                    <td data-l="Fecha" className="whitespace-nowrap px-5 py-2.5 text-xs text-suave">{fmtFecha(n.creadoEn)} · {fmtHora(n.creadoEn)}</td>
                    <td data-l="Aviso" data-f="titulo" className="px-3 py-2.5 text-noche-800">{AVISO[n.plantilla] ?? n.plantilla}</td>
                    <td data-l="Canal y destino" className="px-3 py-2.5"><span className="flex items-center gap-1.5 text-xs text-noche-700">{n.canal === "whatsapp" ? <MessageCircle className="size-3.5 text-petroleo-600" /> : <Mail className="size-3.5 text-petroleo-600" />}<span className="max-w-[260px] truncate">{destino(n)}</span></span></td>
                    <td data-l="Cocina" className="whitespace-nowrap px-3 py-2.5 text-xs">{cocina(n.cocinaId)}</td>
                    <td data-l="Resultado" className="px-5 py-2.5">
                      <span className={clsx("inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", ESTADO[n.estado].clase)}>{ESTADO[n.estado].texto}</span>
                      {n.error && <p className="mt-1 max-w-sm text-xs text-suave">{n.error}</p>}
                    </td>
                  </tr>
                ))}
                {!notificaciones.length && <tr><td colSpan={5} className="px-5 py-10 text-center text-sm text-suave">Todavía no se ha generado ningún aviso.</td></tr>}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-[11px] uppercase tracking-wider text-suave">
                <tr className="border-b border-linea"><th className="px-5 py-2 font-medium">Fecha</th><th className="px-3 py-2 font-medium">Número</th><th className="px-3 py-2 font-medium">Encargado</th><th className="px-3 py-2 font-medium">Contenido</th><th className="px-5 py-2 font-medium">Resultado</th></tr>
              </thead>
              <tbody>
                {entrantes.map((m) => (
                  <tr key={m.id} className="border-b border-linea/70 align-top last:border-0">
                    <td data-l="Fecha" className="whitespace-nowrap px-5 py-2.5 text-xs text-suave">{fmtFecha(m.recibidoEn)} · {fmtHora(m.recibidoEn)}</td>
                    <td data-l="Número" className="whitespace-nowrap px-3 py-2.5 text-xs">{fmtTelefono(m.telefono)}</td>
                    <td data-l="Encargado" className="px-3 py-2.5 text-xs">{m.encargado ? `${m.encargado} · ${cocina(m.cocinaId)}` : "No registrado"}</td>
                    <td data-l="Contenido" data-f="titulo" className="px-3 py-2.5 text-xs text-noche-700">{m.tipo === "image" ? "Foto" : m.tipo === "document" ? "Documento" : m.tipo === "text" ? "Texto" : m.tipo}{m.texto && <span className="text-suave"> · {m.texto.slice(0, 80)}</span>}</td>
                    <td data-l="Resultado" className="px-5 py-2.5">
                      <span className={clsx("inline-block rounded-full px-2 py-0.5 text-xs font-medium", ENTRANTE[m.estado] ?? ENTRANTE.recibido)}>{m.estado[0].toUpperCase() + m.estado.slice(1)}</span>
                      {m.detalle && <p className="mt-1 max-w-sm text-xs text-suave">{m.detalle}</p>}
                      {m.documentoId && <Link href="/facturas" className="text-xs text-petroleo-700 hover:underline">Ver en Facturas</Link>}
                    </td>
                  </tr>
                ))}
                {!entrantes.length && <tr><td colSpan={5} className="px-5 py-10 text-center text-sm text-suave">Aún no ha llegado ningún mensaje por WhatsApp.</td></tr>}
              </tbody>
            </table>
          )}
        </div>
      </Tarjeta>
    </div>
  );
}
