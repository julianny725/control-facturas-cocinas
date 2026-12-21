import { connection } from "next/server";
import { cargarGastos } from "@/lib/datos-gastos";
import { obtenerSesion } from "@/lib/sesion";
import { excelGastos, pdfGastos } from "@/lib/reportes/gastos";

const fecha = (v: string | null, def: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : def);

/** Reporte de gastos en Excel o PDF con los mismos filtros y cálculos de la pantalla. RLS limita las cocinas. */
export async function GET(req: Request) {
  await connection();
  const sesion = await obtenerSesion();
  if (!sesion) return new Response("Inicie sesión.", { status: 401 });
  if (!sesion.permisos.has("reportes.ver")) return new Response("No tiene permiso para ver reportes.", { status: 403 });
  const u = new URL(req.url).searchParams;
  const d = await cargarGastos();
  const hoy = d.hoy;
  const filtros = {
    desde: fecha(u.get("desde"), `${hoy.slice(0, 7)}-01`), hasta: fecha(u.get("hasta"), hoy),
    cocinas: (u.get("cocinas") ?? "").split(",").filter((id) => d.cocinas.some((c) => c.id === id)),
    categoria: (u.get("categoria") ?? "").slice(0, 80), proveedor: (u.get("proveedor") ?? "").slice(0, 80),
  };
  const datos = { cocinas: d.cocinas, facturas: d.facturas, notas: d.notas, filtros, generado: new Date().toISOString(), usuario: sesion.nombre };
  const nombre = `gastos_${filtros.desde}_a_${filtros.hasta}`;
  if (u.get("formato") === "pdf") {
    return new Response(new Uint8Array(await pdfGastos(datos)), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${nombre}.pdf"`, "Cache-Control": "no-store" } });
  }
  return new Response(new Uint8Array(await excelGastos(datos)), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${nombre}.xlsx"`, "Cache-Control": "no-store" },
  });
}
