/**
 * Comparación de precios entre cocinas y suplidores. Se calcula al consultar, con los renglones
 * de las facturas aprobadas, así que también cubre facturas anteriores al catálogo de productos.
 */
export type Compra = {
  descripcion: string; unidad: string | null; cantidad: number | null; precio: number; descuento: number | null;
  fecha: string; cocinaId: string; suplidorClave: string | null; suplidor: string | null; facturaId: string;
};
type Referencia = { nombre: string; unidad: string; alias: string[]; activo: boolean };

export type Resumen = { precio: number; ultimo: number; fecha: string; facturaId: string; compras: number; importe: number };
export type PorCocina = Resumen & { cocinaId: string; diferencia: number };
export type PorSuplidor = Resumen & { clave: string; nombre: string; cocinas: string[]; diferencia: number };
export type Comparacion = {
  clave: string; producto: string; unidad: string | null; enCatalogo: boolean; compras: number;
  cocinas: PorCocina[];         // de la que paga menos a la que paga más
  suplidores: PorSuplidor[];    // del más barato al más caro
  diferencia: number | null;    // % entre la cocina que más paga y la que menos; null si solo compra una
  dePorMas: number;             // RD$ pagados por encima del precio de la cocina que menos paga
  dudosa: boolean;              // precios tan distintos que quizá no sea la misma presentación
};

/** Igual que app.normalizar en la base de datos. */
export const normalizar = (t: string | null) =>
  (t ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

const UNIDADES: Record<string, string[]> = {
  lb: ["lb", "lbs", "libra", "libras"], kg: ["kg", "kgs", "kilo", "kilos", "kilogramo", "kilogramos"], "galón": ["gl", "gal", "galon", "galones"],
  unidad: ["u", "un", "und", "unid", "unidad", "unidades", "ud", "pza", "pieza", "piezas", "ea"], caja: ["cj", "caja", "cajas", "cja"],
  paquete: ["paq", "paquete", "paquetes", "pqt", "pq"], saco: ["saco", "sacos", "sc"], docena: ["docena", "docenas", "dz", "doc"],
  litro: ["lt", "l", "litro", "litros"], fardo: ["fardo", "fardos"], botella: ["botella", "botellas", "bot"], lata: ["lata", "latas"],
};
const UNIDAD = new Map(Object.entries(UNIDADES).flatMap(([u, formas]) => formas.map((f) => [f, u] as const)));

/** Igual que app.unidad en la base de datos. */
export const unidadDe = (t: string | null) => { const u = normalizar(t); return u ? UNIDAD.get(u) ?? u : null; };

/** Precio por unidad después del descuento del renglón. */
export function precioNeto(c: Pick<Compra, "precio" | "cantidad" | "descuento">) {
  if (!c.descuento || c.descuento <= 0 || !c.cantidad || c.cantidad <= 0) return c.precio;
  const neto = c.precio - c.descuento / c.cantidad;
  return neto > 0 ? neto : c.precio;
}

/** Resta días a una fecha AAAA-MM-DD. */
export const restarDias = (fecha: string, dias: number) => new Date(Date.parse(`${fecha}T00:00:00Z`) - dias * 86400000).toISOString().slice(0, 10);

type Fila = Compra & { neto: number };
const pct = (alto: number, bajo: number) => (alto / bajo - 1) * 100;

function resumir(l: Fila[]): Resumen {
  // Promedio según la cantidad comprada; si falta alguna cantidad, promedio simple.
  const pesa = l.every((x) => x.cantidad !== null && x.cantidad > 0);
  const peso = (x: Fila) => (pesa ? x.cantidad! : 1);
  const ultimo = l.reduce((a, x) => (x.fecha >= a.fecha ? x : a));
  return {
    precio: l.reduce((s, x) => s + x.neto * peso(x), 0) / l.reduce((s, x) => s + peso(x), 0),
    ultimo: ultimo.neto, fecha: ultimo.fecha, facturaId: ultimo.facturaId, compras: l.length,
    importe: l.reduce((s, x) => s + x.neto * (x.cantidad !== null && x.cantidad > 0 ? x.cantidad : 1), 0),
  };
}

function agrupar<T>(l: T[], clave: (x: T) => string | null) {
  const m = new Map<string, T[]>();
  for (const x of l) { const k = clave(x); if (k) { const g = m.get(k); if (g) g.push(x); else m.set(k, [x]); } }
  return m;
}

export function compararPrecios(compras: Compra[], referencias: Referencia[], desde = ""): Comparacion[] {
  // El alias más largo gana, y solo cuenta si la unidad es la del catálogo (no se convierten unidades).
  const alias = referencias.filter((r) => r.activo)
    .flatMap((r) => [r.nombre, ...r.alias].map((a) => ({ r, a: normalizar(a) }))).filter((x) => x.a)
    .sort((x, y) => y.a.length - x.a.length);
  const grupos = new Map<string, { producto: string; unidad: string | null; enCatalogo: boolean; filas: Fila[] }>();
  for (const c of compras) {
    const texto = normalizar(c.descripcion);
    if (!texto || !(c.precio > 0) || c.fecha < desde) continue;
    const unidad = unidadDe(c.unidad);
    const ref = alias.find((x) => ` ${texto} `.includes(` ${x.a} `))?.r;
    const cat = ref && ref.unidad === unidad ? ref : null;
    const clave = cat ? `catalogo|${cat.nombre}|${unidad}` : `texto|${texto}|${unidad ?? ""}`;
    let g = grupos.get(clave);
    if (!g) grupos.set(clave, (g = { producto: cat?.nombre ?? c.descripcion.trim().replace(/[\s.,;:]+$/, ""), unidad, enCatalogo: !!cat, filas: [] }));
    g.filas.push({ ...c, neto: precioNeto(c) });
  }

  return [...grupos].map(([clave, g]): Comparacion => {
    const cocinas = [...agrupar(g.filas, (x) => x.cocinaId)].map(([cocinaId, l]) => ({ cocinaId, ...resumir(l), diferencia: 0 })).sort((a, b) => a.precio - b.precio);
    const suplidores = [...agrupar(g.filas, (x) => x.suplidorClave)].map(([k, l]) => ({
      clave: k, nombre: l.find((x) => x.suplidor)?.suplidor ?? "Suplidor sin nombre", cocinas: [...new Set(l.map((x) => x.cocinaId))], ...resumir(l), diferencia: 0,
    })).sort((a, b) => a.precio - b.precio);
    for (const x of cocinas) x.diferencia = pct(x.precio, cocinas[0].precio);
    for (const x of suplidores) x.diferencia = pct(x.precio, suplidores[0].precio);
    const netos = g.filas.map((x) => x.neto);
    const minimo = cocinas[0].precio;
    return {
      clave, producto: g.producto, unidad: g.unidad, enCatalogo: g.enCatalogo, compras: g.filas.length, cocinas, suplidores,
      diferencia: cocinas.length > 1 ? cocinas.at(-1)!.diferencia : null,
      dePorMas: cocinas.slice(1).reduce((s, c) => {
        const cantidad = g.filas.filter((x) => x.cocinaId === c.cocinaId).reduce((n, x) => n + Math.max(x.cantidad ?? 0, 0), 0);
        return s + (c.precio - minimo) * cantidad;
      }, 0),
      dudosa: Math.max(...netos) > Math.min(...netos) * 2.5,
    };
  }).sort((a, b) => Number(a.dudosa) - Number(b.dudosa) || b.dePorMas - a.dePorMas || (b.diferencia ?? -1) - (a.diferencia ?? -1) || a.producto.localeCompare(b.producto));
}
