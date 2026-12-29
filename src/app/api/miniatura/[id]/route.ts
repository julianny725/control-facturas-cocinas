import sharp from "sharp";
import { connection } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { obtenerSesion } from "@/lib/sesion";

/** Foto pequeña de un documento, para no gastar los datos del teléfono con el original. RLS decide quién puede verla. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  if (!(await obtenerSesion())) return new Response("Inicie sesión.", { status: 401 });
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("No encontrado.", { status: 404 });
  const supabase = await crearClienteServidor();
  const { data: doc } = await supabase.from("documentos").select("ruta_storage, tipo_mime").eq("id", id).maybeSingle();
  if (!doc || !doc.tipo_mime.startsWith("image/")) return new Response("No encontrado.", { status: 404 });
  const { data, error } = await supabase.storage.from("documentos").download(doc.ruta_storage);
  if (error || !data) return new Response("No se pudo leer la foto.", { status: 502 });
  try {
    const mini = await sharp(Buffer.from(await data.arrayBuffer()), { limitInputPixels: 120_000_000 }).rotate().resize(192, 192, { fit: "cover" }).webp({ quality: 70 }).toBuffer();
    // El original nunca cambia, así que la copia puede quedarse en el teléfono.
    return new Response(new Uint8Array(mini), { headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=604800, immutable" } });
  } catch {
    return new Response("La foto está dañada.", { status: 422 });
  }
}
