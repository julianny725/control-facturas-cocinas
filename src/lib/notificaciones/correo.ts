import "server-only";
import type { ResultadoEnvio } from "./whatsapp";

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

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Plantilla HTML sencilla con los colores de la plataforma. */
export function htmlCorreo(titulo: string, parrafos: string[], filas: [string, string][] = [], enlace?: { texto: string; url: string }) {
  return `<!doctype html><html><body style="margin:0;background:#f4f6f8;font-family:Arial,Helvetica,sans-serif;color:#1f2937">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#0f2a3d;color:#ffffff;padding:16px 24px;font-size:14px;letter-spacing:.04em">CONTROL DE FACTURAS · SEIS COCINAS</td></tr>
<tr><td style="padding:24px"><h1 style="margin:0 0 12px;font-size:20px;color:#0b5566">${esc(titulo)}</h1>
${parrafos.map((p) => `<p style="margin:0 0 12px;font-size:14px;line-height:1.5">${esc(p)}</p>`).join("")}
${filas.length ? `<table width="100%" cellpadding="6" style="border-collapse:collapse;font-size:13px;margin:8px 0 16px">${filas.map(([a, b]) => `<tr><td style="border-bottom:1px solid #e5e7eb;color:#6b7280">${esc(a)}</td><td style="border-bottom:1px solid #e5e7eb">${esc(b)}</td></tr>`).join("")}</table>` : ""}
${enlace ? `<a href="${esc(enlace.url)}" style="display:inline-block;background:#0b5566;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-size:14px">${esc(enlace.texto)}</a>` : ""}
</td></tr></table></td></tr></table></body></html>`;
}
