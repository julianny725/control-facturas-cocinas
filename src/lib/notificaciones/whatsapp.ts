import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * WhatsApp Business Platform (Cloud API de Meta).
 * Variables: WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN,
 * y opcionalmente WHATSAPP_API_VERSION (por defecto v26.0).
 */
const VERSION = () => process.env.WHATSAPP_API_VERSION || "v26.0";
const GRAPH = () => `https://graph.facebook.com/${VERSION()}`;

export const whatsappConfigurado = () => Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
export const webhookConfigurado = () => Boolean(process.env.WHATSAPP_APP_SECRET && process.env.WHATSAPP_VERIFY_TOKEN);

export type ResultadoEnvio = { ok: true; id: string } | { ok: false; error: string; reintentar: boolean };

/** Mensajes iniciados por la empresa requieren una plantilla aprobada por Meta. */
export type Plantilla = { nombre: string; idioma: string; parametros: string[] };

async function llamarGraph(cuerpo: Record<string, unknown>): Promise<ResultadoEnvio> {
  if (!whatsappConfigurado()) return { ok: false, error: "WhatsApp no está configurado.", reintentar: false };
  try {
    const r = await fetch(`${GRAPH()}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", ...cuerpo }),
      signal: AbortSignal.timeout(20000),
    });
    const datos = (await r.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string; code?: number } };
    const id = datos.messages?.[0]?.id;
    if (r.ok && id) return { ok: true, id };
    const msg = datos.error?.message ?? `HTTP ${r.status}`;
    return { ok: false, error: `Meta rechazó el mensaje: ${msg}`, reintentar: r.status === 429 || r.status >= 500 };
  } catch (e) {
    return { ok: false, error: `Sin respuesta de Meta: ${(e as Error).message}`, reintentar: true };
  }
}

export function enviarPlantilla(telefono: string, p: Plantilla) {
  return llamarGraph({
    to: telefono, type: "template",
    template: {
      name: p.nombre, language: { code: p.idioma },
      components: p.parametros.length ? [{ type: "body", parameters: p.parametros.map((text) => ({ type: "text", text: text.slice(0, 1000) })) }] : undefined,
    },
  });
}

/** Texto libre: Meta solo lo entrega dentro de las 24 horas siguientes a un mensaje del encargado. */
export function enviarTexto(telefono: string, texto: string, responderA?: string) {
  return llamarGraph({ to: telefono, type: "text", text: { body: texto.slice(0, 4000), preview_url: false }, ...(responderA ? { context: { message_id: responderA } } : {}) });
}

/** Comprueba la firma X-Hub-Signature-256 que Meta pone en cada llamada al webhook. */
export function firmaValida(cuerpo: string, firma: string | null): boolean {
  const secreto = process.env.WHATSAPP_APP_SECRET;
  if (!secreto || !firma?.startsWith("sha256=")) return false;
  const esperada = Buffer.from("sha256=" + createHmac("sha256", secreto).update(cuerpo, "utf8").digest("hex"));
  const recibida = Buffer.from(firma);
  return esperada.length === recibida.length && timingSafeEqual(esperada, recibida);
}

/** Descarga un archivo enviado por WhatsApp: primero se pide su URL temporal y luego los bytes. */
export async function descargarMedio(mediaId: string): Promise<{ bytes: Uint8Array; tipo: string }> {
  const auth = { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` };
  const info = await fetch(`${GRAPH()}/${encodeURIComponent(mediaId)}`, { headers: auth, signal: AbortSignal.timeout(20000) });
  const meta = (await info.json().catch(() => ({}))) as { url?: string; mime_type?: string; file_size?: number };
  if (!info.ok || !meta.url) throw new Error(`No se obtuvo el archivo de Meta (HTTP ${info.status}).`);
  if (meta.file_size && meta.file_size > 50 * 1024 * 1024) throw new Error("El archivo supera 50 MB.");
  const r = await fetch(meta.url, { headers: auth, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`No se pudo descargar el archivo (HTTP ${r.status}).`);
  return { bytes: new Uint8Array(await r.arrayBuffer()), tipo: meta.mime_type ?? "" };
}
