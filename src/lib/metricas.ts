/**
 * Cálculos del dashboard. Son funciones puras: reciben facturas y
 * devuelven indicadores, para poder reutilizarlas con los datos reales
 * de Supabase a partir de la Fase 2.
 *
 * Reglas de negocio aplicadas (sección 19 de la instrucción maestra):
 *  - Los importes detectados por OCR se separan de los aprobados.
 *  - Los posibles duplicados y las rechazadas NO se suman al gasto registrado.
 *  - Una factura pendiente nunca se cuenta como gasto aprobado.
 */
import type { Cocina, EstadoDocumento } from "./cocinas";
import type { Encargado, Entrega, Factura } from "./demo-data";
import { inicioSemana, inicioMes, SEMANA_MS } from "./periodos";

export const ESTADOS_PENDIENTES: EstadoDocumento[] = ["Pendiente de revisión", "Datos incompletos", "Documento ilegible"];
export const ESTADOS_OBSERVADOS: EstadoDocumento[] = ["RNC no coincide", "Fuera del corte"];
const EXCLUIDOS_DEL_GASTO: EstadoDocumento[] = ["Posible duplicado", "Rechazada"];

const t = (iso: string) => new Date(iso).getTime();
const suma = (fs: Factura[], f: (x: Factura) => number) => fs.reduce((a, x) => a + f(x), 0);

export function enRango(fs: Factura[], [a, b]: [number, number]) {
  return fs.filter((f) => { const x = t(f.fechaEmision); return x >= a && x < b; });
}

export function indicadores(fs: Factura[]) {
  const validas = fs.filter((f) => !EXCLUIDOS_DEL_GASTO.includes(f.estado));
  return {
    facturas: fs.length,
    documentos: suma(fs, (f) => f.archivos),
    registrado: suma(validas, (f) => f.totalOCR),
    aprobado: suma(fs, (f) => f.totalAprobado ?? 0),
    pendiente: suma(fs.filter((f) => ESTADOS_PENDIENTES.includes(f.estado)), (f) => f.totalOCR),
    observado: suma(fs.filter((f) => ESTADOS_OBSERVADOS.includes(f.estado)), (f) => f.totalOCR),
    duplicados: fs.filter((f) => f.estado === "Posible duplicado").length,
    fueraCorte: fs.filter((f) => f.estado === "Fuera del corte").length,
  };
}

export function gastosPorCocina(fs: Factura[], cocinas: Cocina[]) {
  return cocinas.map((c) => {
    const k = indicadores(fs.filter((f) => f.cocinaId === c.id));
    return { cocina: c.nombreCorto, id: c.id, Aprobado: k.aprobado, Pendiente: k.pendiente, Observado: k.observado };
  });
}

export function gastosPorCategoria(fs: Factura[], max = 8) {
  const m = new Map<string, number>();
  for (const f of fs) if (!EXCLUIDOS_DEL_GASTO.includes(f.estado)) m.set(f.categoria, (m.get(f.categoria) ?? 0) + f.totalOCR);
  const orden = [...m.entries()].sort((a, b) => b[1] - a[1]);
  const top = orden.slice(0, max).map(([categoria, total]) => ({ categoria, total }));
  const resto = orden.slice(max).reduce((a, [, v]) => a + v, 0);
  if (resto > 0) top.push({ categoria: "Otras", total: resto });
  return top;
}

export function serieSemanal(fs: Factura[], ahora: number, semanas = 12) {
  const fin = inicioSemana(ahora);
  return Array.from({ length: semanas }, (_, i) => {
    const a = fin - (semanas - 1 - i) * SEMANA_MS;
    const k = indicadores(enRango(fs, [a, a + SEMANA_MS]));
    const d = new Date(a + 4 * 3600000);
    return {
      semana: `${d.getUTCDate()}/${d.getUTCMonth() + 1}`,
      Registrado: k.registrado,
      Aprobado: k.aprobado,
    };
  });
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export function serieMensual(fs: Factura[], ahora: number, meses = 12) {
  return Array.from({ length: meses }, (_, i) => {
    const a = inicioMes(ahora, -(meses - 1 - i));
    const b = inicioMes(ahora, -(meses - 2 - i));
    const k = indicadores(enRango(fs, [a, Math.min(b, ahora + 1)]));
    const d = new Date(a + 4 * 3600000);
    return { mes: `${MESES[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`, Registrado: k.registrado, Aprobado: k.aprobado };
  });
}

/** Encargados activos que no han enviado nada en la semana vigente. Cuenta el envío, aunque aún no se haya leído. */
export function encargadosPendientes(entregas: Entrega[], encargados: Encargado[], ahora: number) {
  const a = inicioSemana(ahora);
  const enviaron = new Set(entregas.filter((x) => t(x.recibido) >= a && t(x.recibido) <= ahora).map((x) => x.encargadoId));
  return encargados.filter((e) => e.activo && !enviaron.has(e.id));
}

/**
 * Cumplimiento por cocina: % de (encargado activo × semana) con al menos
 * un envío recibido antes del cierre, en las últimas N semanas cerradas.
 * Las semanas anteriores al registro del encargado no cuentan. Null: todavía no hay ninguna semana que evaluar.
 */
export function cumplimientoPorCocina(entregas: Entrega[], encargados: Encargado[], cocinas: Cocina[], ahora: number, semanas = 8) {
  const fin = inicioSemana(ahora);
  return cocinas.map((c) => {
    const encs = encargados.filter((e) => e.cocinaId === c.id && e.activo);
    let ok = 0, total = 0;
    for (let i = 1; i <= semanas; i++) {
      const a = fin - i * SEMANA_MS, b = a + SEMANA_MS;
      for (const e of encs) {
        if (e.registro && t(e.registro) >= b) continue;
        total++;
        if (entregas.some((x) => x.encargadoId === e.id && !x.tarde && t(x.recibido) >= a && t(x.recibido) < b)) ok++;
      }
    }
    return { id: c.id, cocina: c.nombreCorto, pct: total ? Math.round((ok / total) * 100) : null, color: c.color };
  });
}
