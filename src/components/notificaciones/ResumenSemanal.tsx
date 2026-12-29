"use client";

import { useState, useTransition } from "react";
import clsx from "clsx";
import { CalendarCheck, Eye, Loader2, MessageCircle, Plus, Send, X } from "lucide-react";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import { enviarResumenAhora, verResumen } from "@/lib/acciones/notificaciones";
import { fmtTelefono, normalizarTelefono } from "@/lib/notificaciones/telefono";
import type { AjustesNotificaciones } from "@/lib/notificaciones/enviar";
import type { EstadoCanales } from "@/lib/datos-notificaciones";

type Vista = { asunto: string; html: string; whatsapp: string };

export function ResumenSemanal({ ajustes: a, cambiar, guardar, cambiado, guardando, canales }: {
  ajustes: AjustesNotificaciones; cambiar: (a: AjustesNotificaciones) => void; guardar: () => void; cambiado: boolean; guardando: boolean; canales: EstadoCanales;
}) {
  const [numero, setNumero] = useState("");
  const [cual, setCual] = useState<"terminada" | "vigente">("terminada");
  const [vista, setVista] = useState<Vista | null>(null);
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, iniciar] = useTransition();

  const correoListo = canales.correo && a.correo_activo && a.correo_destinatarios.length > 0;
  const whatsappListo = canales.whatsapp && a.whatsapp_activo && a.whatsapp_administracion.length > 0;
  const listo = correoListo || whatsappListo;

  const agregar = () => {
    const n = normalizarTelefono(numero);
    if (!n) return setMensaje({ ok: false, texto: "Escriba el número completo, por ejemplo 809 555 1234." });
    if (!a.whatsapp_administracion.includes(n)) cambiar({ ...a, whatsapp_administracion: [...a.whatsapp_administracion, n] });
    setNumero(""); setMensaje(null);
  };
  const elegir = (c: "terminada" | "vigente") => { setCual(c); setVista(null); setMensaje(null); };
  const ver = () => iniciar(async () => {
    setMensaje(null);
    const r = await verResumen(cual);
    if (r.ok) setVista(r.datos); else setMensaje({ ok: false, texto: r.error });
  });
  const enviar = () => iniciar(async () => {
    const r = await enviarResumenAhora(cual);
    if (!r.ok) return setMensaje({ ok: false, texto: r.error });
    const { enviados, fallidos } = r.datos;
    setMensaje({ ok: !fallidos, texto: `Enviados: ${enviados}.${fallidos ? ` No salieron: ${fallidos}. El motivo está en el historial de mensajes.` : ""}` });
  });

  return (
    <Tarjeta titulo={<span className="flex items-center gap-2"><CalendarCheck className="size-4 text-petroleo-600" />Resumen semanal para usted</span>}
      subtitulo="Gasto por cocina, quién no envió y alertas de la semana. Sale solo a las 8:00 a. m. del día siguiente al cierre.">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="space-y-3">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-petroleo-600" checked={a.resumen_semanal} onChange={(e) => cambiar({ ...a, resumen_semanal: e.target.checked })} />
            Enviarme el resumen cada semana
          </label>
          <p className={clsx("rounded-xl px-3 py-2 text-xs", listo && a.resumen_semanal ? "bg-verde-50 text-verde-600" : "bg-ambar-50 text-ambar-600")}>
            {!a.resumen_semanal ? "El resumen automático está apagado."
              : listo ? `Saldrá por ${[correoListo && "correo", whatsappListo && "WhatsApp"].filter(Boolean).join(" y ")}.`
              : canales.correo || canales.whatsapp ? "Falta activar el envío y agregar su correo o su número."
              : "Todavía no puede salir solo: falta conectar el correo o WhatsApp. Mientras tanto puede verlo aquí y compartirlo."}
          </p>
          <div>
            <p className="text-xs font-medium text-noche-700">Números de WhatsApp que lo reciben</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {a.whatsapp_administracion.map((n) => (
                <span key={n} className="inline-flex items-center gap-1 rounded-full bg-petroleo-50 px-2.5 py-1 text-xs text-petroleo-800">
                  {fmtTelefono(n)}
                  <button type="button" aria-label={`Quitar ${fmtTelefono(n)}`} onClick={() => cambiar({ ...a, whatsapp_administracion: a.whatsapp_administracion.filter((x) => x !== n) })}><X className="size-3" /></button>
                </span>
              ))}
              {!a.whatsapp_administracion.length && <span className="text-xs text-suave">Ninguno todavía.</span>}
            </div>
            <div className="mt-2 flex gap-2">
              <input type="tel" aria-label="Número de WhatsApp" value={numero} onChange={(e) => setNumero(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), agregar())}
                placeholder="809 555 1234" className="min-w-0 flex-1 rounded-xl border border-linea px-3 py-1.5 text-sm outline-none focus:border-petroleo-400" />
              <Boton variante="secundario" type="button" onClick={agregar}><Plus className="size-4" />Agregar</Boton>
            </div>
            <p className="mt-1.5 text-xs text-suave">Por correo llega a los destinatarios escritos más abajo, en el recuadro Correo.</p>
          </div>
          <Boton type="button" disabled={!cambiado || guardando} onClick={guardar}>{guardando && <Loader2 className="size-4 animate-spin" />}Guardar ajustes</Boton>
        </div>

        <div className="space-y-3">
          <div className="inline-flex rounded-xl border border-linea p-0.5 text-xs">
            {(["terminada", "vigente"] as const).map((c) => (
              <button key={c} type="button" aria-pressed={cual === c} onClick={() => elegir(c)}
                className={clsx("rounded-lg px-3 py-1.5", cual === c ? "bg-petroleo-600 text-white" : "text-noche-700 hover:bg-petroleo-50")}>
                {c === "terminada" ? "Semana anterior" : "Esta semana hasta ahora"}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Boton variante="secundario" type="button" disabled={ocupado} onClick={ver}>{ocupado ? <Loader2 className="size-4 animate-spin" /> : <Eye className="size-4" />}Ver resumen</Boton>
            {vista && (
              <a href={`https://wa.me/?text=${encodeURIComponent(vista.whatsapp)}`} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-linea bg-white px-4 py-2 text-sm font-medium text-noche-700 transition hover:border-petroleo-200 hover:bg-petroleo-50">
                <MessageCircle className="size-4" />Compartir por WhatsApp
              </a>
            )}
            {listo && <Boton variante="secundario" type="button" disabled={ocupado || cambiado} title={cambiado ? "Guarde los ajustes primero" : undefined} onClick={enviar}><Send className="size-4" />Enviarlo ahora</Boton>}
          </div>
          {mensaje && <p role="status" className={clsx("text-xs", mensaje.ok ? "text-verde-600" : "text-rojo-600")}>{mensaje.texto}</p>}
          {vista && <iframe title={vista.asunto} srcDoc={vista.html} sandbox="" className="h-[520px] w-full rounded-xl border border-linea bg-white" />}
        </div>
      </div>
    </Tarjeta>
  );
}
