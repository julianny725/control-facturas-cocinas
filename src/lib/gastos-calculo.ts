/**
 * Cálculo de gastos compartido por la pantalla y los reportes (Excel y PDF), para que den lo mismo.
 * Reglas:
 * - Aprobado: total aprobado por administración (solo facturas aprobadas). Las notas de crédito aprobadas lo reducen.
 * - Pendiente y observado: lo leído por OCR; no es gasto aprobado y se muestra aparte.
 * - Rechazadas y posibles duplicados no se suman (se cuentan aparte), así un duplicado nunca se suma dos veces.
 * - Si las líneas tienen categoría, el importe se reparte por categoría según el importe de cada línea.
 */

export type EstadoGasto = "aprobado" | "pendiente" | "observado" | "credito";

export type FacturaGasto = {
  id: string; codigo: string; cocinaId: string; proveedor: string; rnc: string | null; ncf: string | null; fecha: string; fechaEstimada: boolean;
  estado: string; totalOcr: number | null; totalAprobado: number | null; categoria: string | null;
  lineas: { categoria: string | null; subtotal: number | null; producto: string | null; unidad: string | null; cantidad: number | null }[];
};
export type NotaGasto = { id: string; facturaId: string; cocinaId: string; fecha: string; monto: number; tipo: string; ncf: string | null };

export type Movimiento = {
  facturaId: string; codigo: string; cocinaId: string; fecha: string; proveedor: string; categoria: string; estado: EstadoGasto; monto: number;
};

export type Filtros = { desde: string; hasta: string; cocinas: string[]; categoria: string; proveedor: string };

const OBSERVADOS = new Set(["rnc_no_coincide", "fuera_del_corte", "documento_ilegible", "datos_incompletos"]);
const SIN = "Sin clasificar";
const r2 = (n: number) => Math.round(n * 100) / 100;

function reparto(f: FacturaGasto, monto: number): [string, number][] {
  const lineas = f.lineas.filter((l) => (l.subtotal ?? 0) > 0);
  const totalL = lineas.reduce((s, l) => s + (l.subtotal ?? 0), 0);
  if (!lineas.some((l) => l.categoria) || totalL <= 0) return [[f.categoria ?? SIN, monto]];
  const m = new Map<string, number>();
  for (const l of lineas) m.set(l.categoria ?? f.categoria ?? SIN, (m.get(l.categoria ?? f.categoria ?? SIN) ?? 0) + (l.subtotal ?? 0));
  return [...m.entries()].map(([c, v]) => [c, (monto * v) / totalL]);
}

export function construirMovimientos(facturas: FacturaGasto[], notas: NotaGasto[]) {
  const movs: Movimiento[] = [];
  const excluidas: { facturaId: string; codigo: string; cocinaId: string; fecha: string; motivo: "rechazada" | "posible_duplicado"; monto: number | null }[] = [];
  const porId = new Map(facturas.map((f) => [f.id, f]));
  for (const f of facturas) {
    if (f.estado === "rechazada" || f.estado === "posible_duplicado") {
      excluidas.push({ facturaId: f.id, codigo: f.codigo, cocinaId: f.cocinaId, fecha: f.fecha, motivo: f.estado, monto: f.totalOcr });
      continue;
    }
    const estado: EstadoGasto = f.estado === "aprobada" ? "aprobado" : OBSERVADOS.has(f.estado) ? "observado" : "pendiente";
    const monto = estado === "aprobado" ? f.totalAprobado ?? 0 : f.totalOcr ?? 0;
    for (const [categoria, v] of reparto(f, monto)) movs.push({ facturaId: f.id, codigo: f.codigo, cocinaId: f.cocinaId, fecha: f.fecha, proveedor: f.proveedor, categoria, estado, monto: v });
  }
  for (const n of notas) {
    const f = porId.get(n.facturaId);
    if (!f) continue;
    for (const [categoria, v] of reparto(f, n.monto)) movs.push({ facturaId: f.id, codigo: f.codigo, cocinaId: n.cocinaId, fecha: n.fecha, proveedor: f.proveedor, categoria, estado: "credito", monto: -v });
  }
  return { movs, excluidas };
}

export function filtrar<T extends { fecha: string; cocinaId: string; categoria?: string; proveedor?: string }>(lista: T[], f: Filtros) {
  const prov = f.proveedor.trim().toLowerCase();
  return lista.filter((m) => m.fecha >= f.desde && m.fecha <= f.hasta && (!f.cocinas.length || f.cocinas.includes(m.cocinaId))
    && (!f.categoria || m.categoria === undefined || m.categoria === f.categoria) && (!prov || m.proveedor === undefined || m.proveedor.toLowerCase().includes(prov)));
}

export type Suma = { aprobado: number; creditos: number; neto: number; pendiente: number; observado: number; facturas: number };
export const sumaVacia = (): Suma => ({ aprobado: 0, creditos: 0, neto: 0, pendiente: 0, observado: 0, facturas: 0 });

export function sumar(movs: Movimiento[]): Suma {
  const s = sumaVacia();
  const ids = new Set<string>();
  for (const m of movs) {
    if (m.estado === "aprobado") s.aprobado += m.monto;
    else if (m.estado === "credito") s.creditos += -m.monto;
    else if (m.estado === "pendiente") s.pendiente += m.monto;
    else s.observado += m.monto;
    if (m.estado !== "credito") ids.add(m.facturaId);
  }
  s.facturas = ids.size;
  s.neto = s.aprobado - s.creditos;
  return { aprobado: r2(s.aprobado), creditos: r2(s.creditos), neto: r2(s.neto), pendiente: r2(s.pendiente), observado: r2(s.observado), facturas: s.facturas };
}

export function agrupar(movs: Movimiento[], clave: (m: Movimiento) => string) {
  const g = new Map<string, Movimiento[]>();
  for (const m of movs) { const k = clave(m); g.set(k, [...(g.get(k) ?? []), m]); }
  return [...g.entries()].map(([k, l]) => ({ clave: k, ...sumar(l) }));
}

/** Lunes de la semana (AAAA-MM-DD). */
export function semanaDe(fecha: string) {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** Productos de facturas aprobadas (importe de línea, sin repartir). */
export function productos(facturas: FacturaGasto[], f: Filtros) {
  const m = new Map<string, { producto: string; unidad: string; cantidad: number; monto: number; facturas: Set<string> }>();
  for (const x of facturas) {
    if (x.estado !== "aprobada") continue;
    if (x.fecha < f.desde || x.fecha > f.hasta || (f.cocinas.length && !f.cocinas.includes(x.cocinaId))) continue;
    if (f.proveedor && !x.proveedor.toLowerCase().includes(f.proveedor.toLowerCase())) continue;
    for (const l of x.lineas) {
      if (!l.producto || !(l.subtotal && l.subtotal > 0)) continue;
      if (f.categoria && (l.categoria ?? x.categoria ?? SIN) !== f.categoria) continue;
      const k = `${l.producto}|${l.unidad ?? ""}`;
      const e = m.get(k) ?? { producto: l.producto, unidad: l.unidad ?? "", cantidad: 0, monto: 0, facturas: new Set<string>() };
      e.cantidad += l.cantidad ?? 0; e.monto += l.subtotal; e.facturas.add(x.id);
      m.set(k, e);
    }
  }
  return [...m.values()].map((e) => ({ producto: e.producto, unidad: e.unidad, cantidad: r2(e.cantidad), monto: r2(e.monto), facturas: e.facturas.size })).sort((a, b) => b.monto - a.monto);
}
