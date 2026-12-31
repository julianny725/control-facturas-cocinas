import { compararPrecios, type Compra } from "./precios-comparacion";

/**
 * Calificación de suplidores (0 a 100). Se calcula al consultar, sin guardar nada.
 * Solo cuentan facturas que una persona ya decidió: antes de eso, un «error» puede ser una mala lectura de la foto.
 */
export const DIAS_CALIFICACION = 180;
export const MINIMO_REVISADAS = 3;
export const PESOS = { precios: 40, errores: 35, duplicados: 25 } as const;
/** Puntos que se pierden por cada 1 % (de precio más alto, de facturas con error, de facturas duplicadas). */
export const CASTIGO = { precios: 4, errores: 2, duplicados: 3 } as const;

const DECIDIDAS = new Set(["aprobada", "rechazada", "posible_duplicado", "rnc_no_coincide", "fuera_del_corte"]);
const DUPLICADOS = new Set(["ncf_duplicado", "numero_duplicado", "monto_similar"]);
/**
 * Hallazgos que dependen del suplidor. lectura: también puede deberse a la foto, así que solo cuenta en
 * facturas aprobadas, donde ya se revisaron los datos. Quedan fuera los que dependen del encargado o de
 * administración (fuera del corte, enviada tarde, archivo repetido, suplidor sin registrar).
 */
const ERRORES: Record<string, { texto: string; peso: number; lectura?: boolean }> = {
  rnc_comprador_no_autorizado: { texto: "A nombre de una empresa que no corresponde", peso: 1 },
  ncf_vencido: { texto: "Comprobante (NCF) vencido", peso: 1 },
  fecha_futura: { texto: "Fecha posterior a la entrega", peso: 1, lectura: true },
  ncf_consumo: { texto: "Comprobante de consumo, sin crédito fiscal", peso: 0.5 },
  ncf_falta: { texto: "Sin comprobante (NCF)", peso: 0.5, lectura: true },
  ncf_tipo_desconocido: { texto: "Tipo de comprobante no válido", peso: 0.5, lectura: true },
  rnc_comprador_falta: { texto: "Sin el RNC de la empresa", peso: 0.5, lectura: true },
  rnc_proveedor_falta: { texto: "Sin el RNC del suplidor", peso: 0.5, lectura: true },
  rnc_proveedor_digito: { texto: "RNC del suplidor mal escrito", peso: 0.5, lectura: true },
  montos_no_cuadran: { texto: "Los montos no cuadran", peso: 0.5, lectura: true },
  itbis_alto: { texto: "ITBIS por encima del 18 %", peso: 0.5, lectura: true },
};

export type FacturaCalificable = { id: string; codigo: string; clave: string; estado: string; hallazgos: string[] };
type Ref = { id: string; codigo: string };
export type ProductoCaro = { producto: string; unidad: string | null; precio: number; mejor: number; mejorSuplidor: string; diferencia: number };
export type Calificacion = {
  nota: number | null;            // null: todavía no hay facturas suficientes
  revisadas: number;
  precios: { puntos: number; diferencia: number; productos: number; caros: ProductoCaro[] } | null; // null: nadie más vende lo mismo
  errores: { puntos: number; facturas: number; motivos: { texto: string; facturas: Ref[] }[] };
  duplicados: { puntos: number; facturas: Ref[] };
};
export type Nivel = "excelente" | "buena" | "regular" | "baja";
export const nivelDe = (nota: number): Nivel => (nota >= 90 ? "excelente" : nota >= 75 ? "buena" : nota >= 60 ? "regular" : "baja");

const puntos = (porcentaje: number, castigo: number) => Math.round(Math.min(100, Math.max(0, 100 - porcentaje * castigo)));

export function calificarSuplidores(facturas: FacturaCalificable[], compras: Compra[], referencias: Parameters<typeof compararPrecios>[1]): Map<string, Calificacion> {
  const porClave = new Map<string, FacturaCalificable[]>();
  for (const f of facturas) {
    if (!DECIDIDAS.has(f.estado) || f.hallazgos.includes("archivo_identico")) continue;
    const l = porClave.get(f.clave);
    if (l) l.push(f); else porClave.set(f.clave, [f]);
  }

  // Precio de cada suplidor frente al más barato, pesado por lo que se le compró de cada producto.
  const precios = new Map<string, { peso: number; suma: number; productos: number; caros: ProductoCaro[] }>();
  for (const c of compararPrecios(compras, referencias)) {
    if (c.dudosa || c.suplidores.length < 2) continue;
    const mejor = c.suplidores[0];
    for (const s of c.suplidores) {
      let p = precios.get(s.clave);
      if (!p) precios.set(s.clave, (p = { peso: 0, suma: 0, productos: 0, caros: [] }));
      p.peso += s.importe; p.suma += s.importe * s.diferencia; p.productos++;
      if (s.diferencia >= 1) p.caros.push({ producto: c.producto, unidad: c.unidad, precio: s.precio, mejor: mejor.precio, mejorSuplidor: mejor.nombre, diferencia: s.diferencia });
    }
  }

  const salida = new Map<string, Calificacion>();
  for (const [clave, l] of porClave) {
    // Si administración aprobó la factura, ya descartó que fuera un duplicado.
    const duplicadas = l.filter((f) => f.estado !== "aprobada" && (f.estado === "posible_duplicado" || f.hallazgos.some((h) => DUPLICADOS.has(h))));
    const resto = l.filter((f) => !duplicadas.includes(f));
    const motivos = new Map<string, Ref[]>();
    let peso = 0, conError = 0;
    for (const f of resto) {
      const errores = f.hallazgos.map((h) => ERRORES[h]).filter((e) => e && (!e.lectura || f.estado === "aprobada"));
      if (!errores.length) continue;
      conError++;
      peso += Math.max(...errores.map((e) => e.peso)); // cada factura cuenta una vez, por su error más grave
      for (const e of errores) motivos.set(e.texto, [...(motivos.get(e.texto) ?? []), { id: f.id, codigo: f.codigo }]);
    }
    const p = precios.get(clave);
    const diferencia = p && p.peso > 0 ? p.suma / p.peso : 0;
    const c: Calificacion = {
      nota: null, revisadas: l.length,
      precios: p ? { puntos: puntos(diferencia, CASTIGO.precios), diferencia, productos: p.productos, caros: p.caros.sort((a, b) => b.diferencia - a.diferencia) } : null,
      errores: { puntos: puntos(resto.length ? (peso / resto.length) * 100 : 0, CASTIGO.errores), facturas: conError, motivos: [...motivos].map(([texto, fs]) => ({ texto, facturas: fs })).sort((a, b) => b.facturas.length - a.facturas.length) },
      duplicados: { puntos: puntos((duplicadas.length / l.length) * 100, CASTIGO.duplicados), facturas: duplicadas.map((f) => ({ id: f.id, codigo: f.codigo })) },
    };
    if (l.length >= MINIMO_REVISADAS) {
      const partes = [[c.errores.puntos, PESOS.errores], [c.duplicados.puntos, PESOS.duplicados], ...(c.precios ? [[c.precios.puntos, PESOS.precios]] : [])];
      c.nota = Math.round(partes.reduce((s, [v, w]) => s + v * w, 0) / partes.reduce((s, [, w]) => s + w, 0));
    }
    salida.set(clave, c);
  }
  return salida;
}
