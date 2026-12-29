import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fmtFecha, fmtRD2 } from "./formato";
import { semanaDe } from "./gastos-calculo";
import { hoyRD } from "./periodos";
import {
  CLAVE_PRESUPUESTO, gastoSemana, leerPresupuesto, nivelDe, sumarDias, type FacturaPresupuesto, type NotaPresupuesto, type Presupuesto,
} from "./presupuesto-calculo";
import { crearClienteAdmin } from "./supabase/admin";

/** Presupuesto guardado. Vive en configuraciones: solo lo cambia quien tiene ese permiso y cada cambio queda en el historial. */
export async function cargarPresupuesto(supabase: SupabaseClient): Promise<Presupuesto> {
  const { data, error } = await supabase.from("configuraciones").select("valor").eq("clave", CLAVE_PRESUPUESTO).maybeSingle();
  if (error) throw new Error(error.message);
  return leerPresupuesto(data?.valor);
}

/** Facturas y notas de crédito aprobadas desde un lunes. */
export async function cargarMovimientos(supabase: SupabaseClient, desde: string): Promise<{ facturas: FacturaPresupuesto[]; notas: NotaPresupuesto[] }> {
  const facturas: FacturaPresupuesto[] = [];
  for (let a = 0; ; a += 1000) {
    const { data, error } = await supabase.from("facturas").select("id, cocina_id, estado, total_ocr, total_aprobado, fecha_emision, creado_en")
      .or(`fecha_emision.gte.${desde},and(fecha_emision.is.null,creado_en.gte.${desde}T04:00:00Z)`).order("id").range(a, a + 999);
    if (error) throw new Error(error.message);
    for (const f of data ?? []) facturas.push({
      cocinaId: f.cocina_id, estado: f.estado, fecha: f.fecha_emision ?? hoyRD(Date.parse(f.creado_en)),
      totalOcr: f.total_ocr === null ? null : Number(f.total_ocr), totalAprobado: f.total_aprobado === null ? null : Number(f.total_aprobado),
    });
    if (!data || data.length < 1000) break;
  }
  const { data: nc, error } = await supabase.from("notas_credito").select("cocina_id, fecha, monto").eq("estado", "aprobada").gte("fecha", desde);
  if (error) throw new Error(error.message);
  return { facturas, notas: (nc ?? []).map((n) => ({ cocinaId: n.cocina_id, fecha: n.fecha, monto: Number(n.monto) })) };
}

/** Identificador fijo por cocina, semana, monto y nivel: aunque dos procesos revisen a la vez, la alerta se crea una sola vez. */
function idAlerta(...partes: (string | number)[]) {
  const h = createHash("sha256").update(["presupuesto", ...partes].join("|")).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/**
 * Compara la semana vigente y la anterior (por las facturas que llegan tarde) con el límite de cada cocina y crea las alertas que falten.
 * Nunca interrumpe a quien la llama: si algo falla, se registra y la próxima revisión (cada hora) lo reintenta.
 */
export async function revisarPresupuestos(): Promise<number> {
  try {
    const admin = crearClienteAdmin();
    const p = await cargarPresupuesto(admin);
    if (!Object.keys(p.limites).length) return 0;
    const actual = semanaDe(hoyRD());
    const semanas = [sumarDias(actual, -7), actual];
    const [{ facturas, notas }, cocinas] = await Promise.all([
      cargarMovimientos(admin, semanas[0]),
      admin.from("cocinas").select("id, nombre").eq("activa", true),
    ]);
    if (cocinas.error) throw new Error(cocinas.error.message);
    const nuevas = [];
    for (const c of cocinas.data ?? []) {
      const l = p.limites[c.id];
      if (!l) continue;
      for (const s of semanas) {
        if (s < l.desde) continue;
        const g = gastoSemana(facturas, notas, c.id, s);
        const nivel = nivelDe(g.total, l.monto, p.avisoPct);
        if (nivel !== "cerca" && nivel !== "superado") continue;
        const semana = `semana del ${fmtFecha(`${s}T12:00:00Z`)} al ${fmtFecha(`${sumarDias(s, 6)}T12:00:00Z`)}`;
        const detalle = `Aprobado ${fmtRD2(g.aprobado)}, por aprobar ${fmtRD2(g.porAprobar)}${g.creditos ? `, notas de crédito -${fmtRD2(g.creditos)}` : ""}.`;
        nuevas.push(nivel === "superado" ? {
          id: idAlerta(c.id, s, l.monto, nivel), tipo: "Presupuesto superado", prioridad: "alta", cocina_id: c.id,
          motivo: `${c.nombre}, ${semana}: lleva ${fmtRD2(g.total)} y su límite es ${fmtRD2(l.monto)}. Se pasó por ${fmtRD2(g.total - l.monto)}. ${detalle}`,
          accion_recomendada: "Revisar las facturas de la semana antes de aprobar más gastos.",
        } : {
          id: idAlerta(c.id, s, l.monto, nivel), tipo: "Presupuesto por agotarse", prioridad: "media", cocina_id: c.id,
          motivo: `${c.nombre}, ${semana}: lleva ${fmtRD2(g.total)} de ${fmtRD2(l.monto)} (${Math.floor((g.total / l.monto) * 100)} %). Le quedan ${fmtRD2(l.monto - g.total)}. ${detalle}`,
          accion_recomendada: "Hablar con la cocina sobre las compras que faltan esta semana.",
        });
      }
    }
    if (!nuevas.length) return 0;
    const { data, error } = await admin.from("alertas").upsert(nuevas, { onConflict: "id", ignoreDuplicates: true }).select("id");
    if (error) throw new Error(error.message);
    return data?.length ?? 0;
  } catch (e) {
    console.error("Revisión de presupuestos", e);
    return 0;
  }
}
