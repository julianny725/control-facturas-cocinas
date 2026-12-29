import { connection } from "next/server";
import { cargar606 } from "@/lib/datos-606";
import { nombreTxt606, txt606 } from "@/lib/reporte-606";
import { excel606 } from "@/lib/reportes/excel-606";

/** Formato 606 de una empresa y un mes: TXT para la Oficina Virtual o Excel para revisar. */
export async function GET(req: Request) {
  await connection();
  const u = new URL(req.url).searchParams;
  const d = await cargar606(u.get("empresa"), u.get("mes"));
  if (!d) return new Response("Necesita los permisos de reportes y de ver todas las cocinas.", { status: 403 });
  if (!d.empresa?.rnc || d.empresa.id !== u.get("empresa")) return new Response("Elija una empresa que tenga su RNC registrado.", { status: 400 });
  const { rnc, razonSocial } = d.empresa;
  if (u.get("formato") === "txt") {
    let txt: string;
    try { txt = txt606(rnc, d.mes, d.reporte); } catch (e) { return new Response((e as Error).message, { status: 409 }); }
    return new Response(txt, { headers: { "Content-Type": "text/plain; charset=us-ascii", "Content-Disposition": `attachment; filename="${nombreTxt606(rnc, d.mes)}"`, "Cache-Control": "no-store" } });
  }
  return new Response(new Uint8Array(await excel606({ empresa: razonSocial, rnc, mes: d.mes, reporte: d.reporte, sinEmpresa: d.sinEmpresa })), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="606_${rnc}_${d.mes.replace("-", "")}.xlsx"`, "Cache-Control": "no-store" },
  });
}
