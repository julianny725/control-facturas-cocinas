const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Plantilla HTML sencilla con los colores de la plataforma. */
export function htmlCorreo(titulo: string, parrafos: string[], filas: [string, string][] = [], enlace?: { texto: string; url: string },
  secciones: { titulo: string; filas: [string, string][]; vacio?: string }[] = []) {
  const tabla = (f: [string, string][]) => `<table width="100%" cellpadding="6" style="border-collapse:collapse;font-size:13px;margin:8px 0 16px">${f.map(([a, b]) => `<tr><td style="border-bottom:1px solid #e5e7eb;color:#6b7280">${esc(a)}</td><td style="border-bottom:1px solid #e5e7eb">${esc(b)}</td></tr>`).join("")}</table>`;
  return `<!doctype html><html><body style="margin:0;background:#f4f6f8;font-family:Arial,Helvetica,sans-serif;color:#1f2937">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:12px">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#0f2a3d;color:#ffffff;padding:16px 24px;font-size:14px;letter-spacing:.04em">CONTROL DE FACTURAS · SEIS COCINAS</td></tr>
<tr><td style="padding:20px"><h1 style="margin:0 0 12px;font-size:20px;color:#0b5566">${esc(titulo)}</h1>
${parrafos.map((p) => `<p style="margin:0 0 12px;font-size:14px;line-height:1.5">${esc(p)}</p>`).join("")}
${filas.length ? tabla(filas) : ""}
${secciones.map((x) => `<h2 style="margin:16px 0 4px;font-size:15px;color:#0f2a3d">${esc(x.titulo)}</h2>${x.filas.length ? tabla(x.filas) : x.vacio ? `<p style="margin:0 0 12px;font-size:14px">${esc(x.vacio)}</p>` : ""}`).join("")}
${enlace ? `<a href="${esc(enlace.url)}" style="display:inline-block;background:#0b5566;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-size:14px">${esc(enlace.texto)}</a>` : ""}
</td></tr></table></td></tr></table></body></html>`;
}
