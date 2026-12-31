import { connection } from "next/server";
import { puedeRespaldar } from "@/lib/datos-respaldo";
import { almacenConectado, almacenVercel } from "@/lib/respaldo/almacen";
import { comprimir, contenidoDeCopia } from "@/lib/respaldo/descargar";

export const maxDuration = 300;

/** Descarga una copia de seguridad en .zip. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  if (!(await puedeRespaldar())) return new Response("Solo la administradora general puede descargar copias.", { status: 403 });
  const { id } = await ctx.params;
  if (!almacenConectado() || !/^[\d-]{17}$/.test(id)) return new Response("No encontrada.", { status: 404 });
  const c = await contenidoDeCopia(almacenVercel, id);
  if (!c) return new Response("No encontrada.", { status: 404 });
  if (c.demasiado) return new Response("Esta copia es demasiado grande para bajarla en un solo archivo. Sigue guardada en Vercel → Storage.", { status: 413 });
  return new Response(comprimir(almacenVercel, id, c.fotos), {
    headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="copia-facturas-${id.slice(0, 10)}.zip"`, "Cache-Control": "private, no-store" },
  });
}
