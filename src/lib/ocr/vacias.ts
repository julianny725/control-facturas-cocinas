/** Datos que la lectura llena. Si todos están en null, nadie ha leído ni escrito nada en la factura. */
const DATOS = ["nombre_proveedor", "razon_social_proveedor", "rnc_proveedor", "razon_social_comprador", "rnc_comprador", "ncf", "numero_factura",
  "tipo_comprobante", "fecha_emision", "fecha_vencimiento", "subtotal", "descuentos", "itbis", "total_ocr"];

type Filtro = { eq(c: string, v: string): Filtro; is(c: string, v: null): Filtro };

/**
 * Facturas creadas vacías porque la lectura falló: nadie las completó ni decidió. Como las facturas
 * no se borran, se vuelven a leer sobre la misma factura cuando una persona lo pide.
 */
export function soloVacias<Q>(consulta: Q): Q {
  let q = (consulta as unknown as Filtro).eq("estado", "datos_incompletos").is("datos_ocr->>motor", null);
  for (const c of DATOS) q = q.is(c, null);
  return q as unknown as Q;
}
