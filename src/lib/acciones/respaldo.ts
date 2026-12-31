"use server";

import { revalidatePath } from "next/cache";
import { puedeRespaldar } from "@/lib/datos-respaldo";
import { almacenConectado } from "@/lib/respaldo/almacen";
import { copiaManual } from "@/lib/respaldo/hacer";

export async function hacerCopiaAhora(): Promise<{ ok: boolean; texto: string }> {
  if (!(await puedeRespaldar())) return { ok: false, texto: "Solo la administradora general puede hacer copias." };
  if (!almacenConectado()) return { ok: false, texto: "Primero conecte el lugar donde se guardan las copias." };
  try {
    const r = await copiaManual();
    revalidatePath("/respaldo");
    if (r.estado === "a_medias") return { ok: true, texto: `Se copiaron ${r.copiados} de ${r.total} fotos. Pulse otra vez para seguir, o espere: continúa sola cada hora.` };
    return { ok: true, texto: "Copia terminada y comprobada." };
  } catch (e) {
    console.error("Copia de seguridad a mano", e);
    return { ok: false, texto: "No se pudo terminar la copia. Las anteriores siguen guardadas. Inténtelo en unos minutos." };
  }
}
