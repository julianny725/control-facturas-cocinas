import { connection } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { obtenerSesion } from "@/lib/sesion";
import { nombreArchivo } from "@/lib/expedientes/generar";

/** Descarga (o abre para imprimir con ?ver=1) un expediente guardado. RLS decide quién puede verlo. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const sesion = await obtenerSesion();
  if (!sesion) return new Response("Inicie sesión.", { status: 401 });
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("No encontrado.", { status: 404 });
  const supabase = await crearClienteServidor();
  const { data: e } = await supabase.from("expedientes").select("ruta_storage, tipo, cocina_id, periodos_semanales(apertura, cierre), cocinas(nombre)").eq("id", id).maybeSingle();
  if (!e) return new Response("No encontrado.", { status: 404 });
  const { data, error } = await supabase.storage.from("expedientes").download(e.ruta_storage);
  if (error || !data) return new Response("No se pudo leer el archivo.", { status: 502 });
  const p = e.periodos_semanales as unknown as { apertura: string; cierre: string };
  const ext = e.tipo === "excel" ? "xlsx" : "pdf";
  const ambito = (e.cocinas as unknown as { nombre: string } | null)?.nombre ?? "Consolidado";
  const ver = new URL(req.url).searchParams.get("ver") === "1" && ext === "pdf";
  return new Response(data, {
    headers: {
      "Content-Type": ext === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `${ver ? "inline" : "attachment"}; filename="${nombreArchivo(e.tipo, ambito, p.apertura, p.cierre, ext)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
