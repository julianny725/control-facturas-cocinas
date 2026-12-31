import "server-only";
import { createHash } from "node:crypto";
import { fmtFecha, fmtRD2 } from "./formato";
import { crearClienteAdmin } from "./supabase/admin";
import { COLUMNAS_CIERRE, cuadra, deCierre, diferencia, porReponer, quedaPoco, type FilaCierre } from "./tipos-caja";

const REPONER = "Caja chica por reponer", NO_CUADRA = "Caja chica no cuadra";

/** Identificador fijo: aunque dos procesos revisen a la vez, cada aviso se crea una sola vez. */
function idAlerta(...partes: (string | number)[]) {
  const h = createHash("sha256").update(["caja", ...partes].join("|")).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/**
 * Avisa de las cajas que hay que reponer (una vez por cada entrega de dinero) y de los conteos que no cuadran,
 * y resuelve sola las alertas de las que ya se arreglaron. Nunca interrumpe a quien la llama: la próxima revisión (cada hora) lo reintenta.
 */
export async function revisarCajas(): Promise<number> {
  try {
    const admin = crearClienteAdmin();
    const [saldos, entregas, cierres, cocinas] = await Promise.all([
      admin.from("saldos_caja").select("cocina_id, fondo, saldo, aviso"),
      admin.from("movimientos_caja").select("id, cocina_id").eq("tipo", "entrega").is("anulado_en", null).order("creado_en", { ascending: false }).limit(500),
      admin.from("cierres_caja_resultado").select(COLUMNAS_CIERRE).order("creado_en", { ascending: false }).limit(100),
      admin.from("cocinas").select("id, nombre").eq("activa", true),
    ]);
    const falla = saldos.error ?? entregas.error ?? cierres.error ?? cocinas.error;
    if (falla) throw new Error(falla.message);
    const vigentes = [];
    for (const k of cocinas.data ?? []) {
      const s = saldos.data!.find((x) => x.cocina_id === k.id);
      if (!s) continue;
      const caja = { fondo: Number(s.fondo), saldo: Number(s.saldo), aviso: Number(s.aviso) };
      if (quedaPoco(caja)) vigentes.push({
        id: idAlerta(k.id, entregas.data!.find((e) => e.cocina_id === k.id)?.id ?? "sin entrega", caja.aviso), tipo: REPONER, prioridad: "alta", cocina_id: k.id,
        motivo: `${k.nombre}: ${caja.saldo < 0 ? `gastó ${fmtRD2(-caja.saldo)} de más` : `le quedan ${fmtRD2(caja.saldo)}`}. Para completar el fondo de ${fmtRD2(caja.fondo)} faltan ${fmtRD2(porReponer(caja))}.`,
        accion_recomendada: "Entregar el efectivo y anotarlo en Caja chica con el botón «Reponer».",
      });
      // Solo cuenta el último conteo: uno nuevo sustituye al anterior.
      const fila = (cierres.data as FilaCierre[]).find((c) => c.cocina_id === k.id);
      const c = fila && deCierre(fila);
      if (c && !c.revisado && c.pendientes === 0 && !cuadra(c)) vigentes.push({
        id: idAlerta("cierre", c.id), tipo: NO_CUADRA, prioridad: "alta", cocina_id: k.id,
        motivo: `${k.nombre}, conteo del ${fmtFecha(c.creado)}: ${diferencia(c) < 0 ? "faltan" : "sobran"} ${fmtRD2(Math.abs(diferencia(c)))}. Contó ${fmtRD2(c.contado)} y debía haber ${fmtRD2(c.esperado)}.`,
        accion_recomendada: "Ver la foto del efectivo en Caja chica y preguntar al encargado.",
      });
    }
    const { data: abiertas, error: eAb } = await admin.from("alertas").select("id").in("tipo", [REPONER, NO_CUADRA]).in("estado", ["nueva", "revisada"]);
    if (eAb) throw new Error(eAb.message);
    const siguen = new Set(vigentes.map((v) => v.id));
    const cerrar = (abiertas ?? []).map((a) => a.id as string).filter((id) => !siguen.has(id));
    if (cerrar.length) {
      const { error } = await admin.from("alertas").update({ estado: "resuelta" }).in("id", cerrar);
      if (error) throw new Error(error.message);
    }
    if (!vigentes.length) return 0;
    const { data, error } = await admin.from("alertas").upsert(vigentes, { onConflict: "id", ignoreDuplicates: true }).select("id");
    if (error) throw new Error(error.message);
    return data?.length ?? 0;
  } catch (e) {
    console.error("Revisión de cajas chicas", e);
    return 0;
  }
}
