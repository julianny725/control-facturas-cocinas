import { timingSafeEqual } from "node:crypto";
import { firmaValida, webhookConfigurado, whatsappConfigurado } from "@/lib/notificaciones/whatsapp";
import { procesarWebhook, type CargaWebhook } from "@/lib/notificaciones/entrante";

export const maxDuration = 60;

const iguales = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/** Verificación del webhook: Meta envía hub.verify_token y espera de vuelta hub.challenge. */
export async function GET(req: Request) {
  const u = new URL(req.url).searchParams;
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (u.get("hub.mode") === "subscribe" && token && iguales(u.get("hub.verify_token") ?? "", token))
    return new Response(u.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  return new Response("No autorizado", { status: 403 });
}

/** Mensajes y estados de entrega. Solo se acepta lo que viene firmado por Meta con el secreto de la app. */
export async function POST(req: Request) {
  if (!webhookConfigurado() || !whatsappConfigurado()) return Response.json({ error: "WhatsApp no está configurado" }, { status: 503 });
  const cuerpo = await req.text();
  if (!firmaValida(cuerpo, req.headers.get("x-hub-signature-256"))) return Response.json({ error: "Firma no válida" }, { status: 401 });
  let carga: CargaWebhook;
  try { carga = JSON.parse(cuerpo); } catch { return Response.json({ error: "JSON no válido" }, { status: 400 }); }
  try {
    const r = await procesarWebhook(carga);
    return Response.json({ recibidos: r.length });
  } catch (e) {
    // Error 500: Meta reintentará; los mensajes ya registrados no se duplican.
    console.error("Webhook de WhatsApp", e);
    return Response.json({ error: "Error interno" }, { status: 500 });
  }
}
