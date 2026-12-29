import "server-only";
import type { ResultadoEnvio } from "./whatsapp";

export { htmlCorreo } from "./plantilla-correo";

/** Correo transaccional con Resend. Variables: RESEND_API_KEY y CORREO_REMITENTE ("Facturas <avisos@sudominio.com>"). */
export const correoConfigurado = () => Boolean(process.env.RESEND_API_KEY && process.env.CORREO_REMITENTE);

export async function enviarCorreo(para: string[], asunto: string, html: string, texto: string, claveIdempotencia?: string): Promise<ResultadoEnvio> {
  if (!correoConfigurado()) return { ok: false, error: "El correo no está configurado.", reintentar: false };
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json",
        ...(claveIdempotencia ? { "Idempotency-Key": claveIdempotencia.slice(0, 256) } : {}),
      },
      body: JSON.stringify({ from: process.env.CORREO_REMITENTE, to: para, subject: asunto, html, text: texto }),
      signal: AbortSignal.timeout(20000),
    });
    const datos = (await r.json().catch(() => ({}))) as { id?: string; message?: string };
    if (r.ok && datos.id) return { ok: true, id: datos.id };
    return { ok: false, error: `El servicio de correo lo rechazó: ${datos.message ?? `HTTP ${r.status}`}`, reintentar: r.status === 429 || r.status >= 500 };
  } catch (e) {
    return { ok: false, error: `Sin respuesta del servicio de correo: ${(e as Error).message}`, reintentar: true };
  }
}
