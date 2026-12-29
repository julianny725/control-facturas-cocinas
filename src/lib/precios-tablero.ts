import { inicioSemana, SEMANA_MS } from "./periodos";

export type PuntoPrecio = { producto: string; fecha: string; precio: number };

/**
 * Precio promedio por semana de los productos más comprados (máximo 4), para la gráfica del tablero.
 * Una semana sin compras repite el último precio conocido; antes de la primera compra no hay dato.
 */
export function preciosPorSemana(puntos: PuntoPrecio[], ahora: number, semanas = 15) {
  const fin = inicioSemana(ahora), inicio = fin - (semanas - 1) * SEMANA_MS;
  const conSemana = puntos.map((p) => ({ ...p, semana: inicioSemana(Date.parse(`${p.fecha}T12:00:00-04:00`)) })).filter((p) => p.semana >= inicio && p.semana <= fin && p.precio > 0);
  const cuenta = new Map<string, number>();
  for (const p of conSemana) cuenta.set(p.producto, (cuenta.get(p.producto) ?? 0) + 1);
  const nombres = [...cuenta.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 4).map(([n]) => n);
  const productos = nombres.map((nombre, i) => ({ id: `p${i}`, nombre }));
  const primera = Math.min(...conSemana.map((p) => p.semana));
  const filas: Record<string, number | string>[] = [];
  const ultimo: Record<string, number> = {};
  if (productos.length) for (let s = primera; s <= fin; s += SEMANA_MS) {
    const d = new Date(s + 4 * 3600000 * 2);
    const fila: Record<string, number | string> = { semana: `${d.getUTCDate()}/${d.getUTCMonth() + 1}` };
    for (const p of productos) {
      const v = conSemana.filter((x) => x.semana === s && x.producto === p.nombre).map((x) => x.precio);
      if (v.length) ultimo[p.id] = v.reduce((a, b) => a + b, 0) / v.length;
      if (ultimo[p.id]) fila[p.id] = ultimo[p.id];
    }
    filas.push(fila);
  }
  return { productos, filas };
}
