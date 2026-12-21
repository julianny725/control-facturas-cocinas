/** Abre una ventana de impresión A4 con fotografías originales, sin recortes ni deformaciones. */
export function imprimirImagenes(opciones: {
  titulo: string;
  subtitulo: string;
  documentos: { url: string; nombre: string; detalle?: string; tipo: string }[];
}) {
  const v = window.open("", "_blank");
  if (!v) return false;
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const imagenes = opciones.documentos.filter((d) => d.tipo.startsWith("image/"));
  const pdfs = opciones.documentos.filter((d) => d.tipo === "application/pdf");
  const total = imagenes.length + 1;
  const generado = new Date().toLocaleString("es-DO", { timeZone: "America/Santo_Domingo" });
  v.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(opciones.titulo)}</title>
<style>
@page { size: A4; margin: 12mm; }
* { box-sizing: border-box; }
body { font-family: Inter, system-ui, sans-serif; color: #0f1b2a; margin: 0; }
.pagina { height: 273mm; display: flex; flex-direction: column; page-break-after: always; }
.pagina:last-child { page-break-after: auto; }
header { display: flex; justify-content: space-between; font-size: 9pt; border-bottom: 1.5pt solid #0e5a6b; padding-bottom: 2mm; margin-bottom: 3mm; }
header b { color: #0c1a2e; }
.foto { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; }
.foto img { max-width: 100%; max-height: 100%; object-fit: contain; }
footer { font-size: 8pt; color: #5b6b7c; display: flex; justify-content: space-between; margin-top: 2mm; }
.portada { justify-content: center; }
.portada h1 { font-family: Georgia, serif; font-size: 26pt; margin: 0 0 4mm; color: #0c1a2e; }
.portada .barra { width: 40mm; height: 2mm; background: #c9a55c; margin-bottom: 8mm; }
.portada ol { font-size: 9.5pt; line-height: 1.6; columns: 2; }
</style></head><body>
<section class="pagina portada">
  <div class="barra"></div>
  <h1>${esc(opciones.titulo)}</h1>
  <p>${esc(opciones.subtitulo)}</p>
  <p style="font-size:9pt;color:#5b6b7c">Generado: ${esc(generado)} · ${imagenes.length} fotografías${pdfs.length ? ` · ${pdfs.length} PDF se imprimen por separado` : ""}</p>
  <h3 style="margin-top:8mm">Índice</h3>
  <ol>${imagenes.map((d, i) => `<li>${esc(d.nombre)} — pág. ${i + 2}</li>`).join("")}</ol>
  ${pdfs.length ? `<p style="font-size:9pt">PDF no incluidos (imprímalos desde el visor): ${pdfs.map((d) => esc(d.nombre)).join(", ")}</p>` : ""}
  <footer><span>${esc(opciones.subtitulo)}</span><span>Página 1 de ${total}</span></footer>
</section>
${imagenes.map((d, i) => `<section class="pagina">
  <header><span><b>${esc(opciones.titulo)}</b> · ${esc(d.nombre)}</span><span>${esc(d.detalle ?? "")}</span></header>
  <div class="foto"><img src="${d.url}" alt="${esc(d.nombre)}"></div>
  <footer><span>${esc(opciones.subtitulo)} · Generado ${esc(generado)}</span><span>Página ${i + 2} de ${total}</span></footer>
</section>`).join("")}
<script>
Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; }))).then(() => setTimeout(() => print(), 300));
</script></body></html>`);
  v.document.close();
  return true;
}
