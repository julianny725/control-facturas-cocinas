import * as z from "zod/v4";

/**
 * Lo que se pide al modelo leer de cada documento. Todo campo que no se lea con
 * claridad debe venir vacío: nunca se completa ni se deduce.
 *
 * La API admite como máximo 16 campos que acepten null, y este esquema necesita más.
 * Por eso todos son texto obligatorio, "" significa «no se leyó», y convertirLectura()
 * lo pasa a null. No use .nullable() ni .optional() aquí (npm run prueba:fallas-ia lo comprueba).
 */
const VACIO = 'Cadena vacía "" si no aparece o no se lee con claridad.';
const NUMERO = "Número como texto, sin símbolo de moneda ni separadores de miles y con punto decimal, p. ej. 1234.50.";
const texto = (d: string) => z.object({
  valor: z.string().describe(`${d}. ${VACIO}`),
  confianza: z.number().describe("0 a 100: qué tan seguro está de haberlo leído exactamente como aparece."),
});
const numero = (d: string) => z.object({
  valor: z.string().describe(`${d}. ${NUMERO} ${VACIO}`),
  confianza: z.number().describe("0 a 100."),
});

export const EsquemaLectura = z.object({
  legible: z.boolean().describe("false si la imagen está tan borrosa, cortada, oscura o incompleta que no se pueden leer los datos fiscales principales."),
  motivo_ilegible: z.string().describe("Si legible es false: qué impide leerla (borrosa, cortada, reflejo, falta la parte inferior, etc.). Vacío si es legible."),
  tipo_documento: z.enum(["factura_credito_fiscal", "factura_consumo", "factura_sin_comprobante", "nota_credito", "nota_debito", "recibo", "conduce", "cotizacion", "otro"])
    .describe("Tipo de documento según lo que está impreso."),
  proveedor: z.object({
    nombre_comercial: texto("Nombre comercial del suplidor (quien EMITE la factura, normalmente en el encabezado)"),
    razon_social: texto("Razón social del suplidor que emite"),
    rnc: texto("RNC o cédula del suplidor que EMITE la factura, solo dígitos"),
  }),
  comprador: z.object({
    razon_social: texto("Nombre o razón social del CLIENTE/COMPRADOR a quien se le factura (campos como 'Cliente', 'Señores', 'Facturado a')"),
    rnc: texto("RNC o cédula del CLIENTE/COMPRADOR, solo dígitos. Nunca copie aquí el RNC del suplidor"),
  }),
  ncf: texto("Número de Comprobante Fiscal (NCF) o e-NCF, p. ej. B0100001234 o E310000000123"),
  numero_factura: texto("Número interno de la factura del suplidor (distinto del NCF)"),
  tipo_comprobante: texto("Tipo de comprobante impreso, p. ej. 'Crédito fiscal', 'Consumidor final', 'Gubernamental'"),
  fecha_emision: texto("Fecha de emisión en formato AAAA-MM-DD"),
  fecha_vencimiento: texto("Fecha de vencimiento del NCF o de pago en formato AAAA-MM-DD"),
  moneda: texto("Moneda: DOP o USD"),
  lineas: z.array(z.object({
    descripcion: z.string().describe(VACIO),
    cantidad: z.string().describe(`${NUMERO} ${VACIO}`),
    unidad: z.string().describe(`Unidad tal como aparece: lb, kg, und, caja, galón, paquete… ${VACIO}`),
    precio_unitario: z.string().describe(`${NUMERO} ${VACIO}`),
    descuento: z.string().describe(`${NUMERO} ${VACIO}`),
    itbis: z.string().describe(`${NUMERO} ${VACIO}`),
    importe: z.string().describe(`Importe total de la línea. ${NUMERO} ${VACIO}`),
    categoria: z.string().describe("Categoría de gasto de esta línea: exactamente uno de los nombres de la lista de categorías dada. Vacío si no se puede saber."),
    confianza: z.number().describe("0 a 100 para esta línea."),
  })).describe("Una entrada por cada renglón de productos o servicios, en el orden impreso. Vacío si no hay detalle legible."),
  subtotal: numero("Subtotal antes de impuestos"),
  descuentos: numero("Total de descuentos"),
  itbis: numero("Total de ITBIS"),
  otros_cargos: numero("Otros cargos o impuestos (propina legal, ISC, etc.)"),
  total: numero("Total a pagar de la factura"),
  categoria_principal: z.string().describe("Categoría de gasto que mejor describe la factura completa (la de mayor importe), exactamente uno de los nombres de la lista. Vacío si no se puede saber."),
  observaciones: z.array(z.string()).describe("Detalles que la administración debe saber: tachaduras, enmiendas a mano, sellos de pagado, partes cortadas, varias facturas en una foto, etc."),
});

type Respuesta = z.infer<typeof EsquemaLectura>;
type Campo<T> = { valor: T | null; confianza: number };
type Linea = Respuesta["lineas"][number];
type CampoNumero = "subtotal" | "descuentos" | "itbis" | "otros_cargos" | "total";
type CampoTexto = "ncf" | "numero_factura" | "tipo_comprobante" | "fecha_emision" | "fecha_vencimiento" | "moneda";

/** Lectura ya convertida: null = no se leyó. */
export type Lectura = Omit<Respuesta, "motivo_ilegible" | "categoria_principal" | "proveedor" | "comprador" | "lineas" | CampoNumero | CampoTexto>
  & { motivo_ilegible: string | null; categoria_principal: string | null }
  & { proveedor: Record<"nombre_comercial" | "razon_social" | "rnc", Campo<string>>; comprador: Record<"razon_social" | "rnc", Campo<string>> }
  & Record<CampoTexto, Campo<string>> & Record<CampoNumero, Campo<number>>
  & { lineas: (Record<"descripcion" | "unidad" | "categoria", string | null> & Record<"cantidad" | "precio_unitario" | "descuento" | "itbis" | "importe", number | null> & Pick<Linea, "confianza">)[] };

export const aTexto = (v: string) => {
  const t = v.trim();
  return t === "" || /^(null|n\/a)$/i.test(t) ? null : t;
};
/** Acepta 1234.50, 1,234.50 o RD$1,234.50. Si el formato es dudoso (12,5) devuelve null: no se adivina. */
export const aNumero = (v: string) => {
  const t = v.replace(/RD\$|\$|\s/gi, "").replace(/,(?=\d{3}(?:[,.]|$))/g, "");
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};

export function convertirLectura(r: Respuesta): Lectura {
  const t = (c: { valor: string; confianza: number }) => ({ ...c, valor: aTexto(c.valor) });
  const n = (c: { valor: string; confianza: number }) => ({ ...c, valor: aNumero(c.valor) });
  return {
    ...r, motivo_ilegible: aTexto(r.motivo_ilegible), categoria_principal: aTexto(r.categoria_principal),
    proveedor: { nombre_comercial: t(r.proveedor.nombre_comercial), razon_social: t(r.proveedor.razon_social), rnc: t(r.proveedor.rnc) },
    comprador: { razon_social: t(r.comprador.razon_social), rnc: t(r.comprador.rnc) },
    ncf: t(r.ncf), numero_factura: t(r.numero_factura), tipo_comprobante: t(r.tipo_comprobante), fecha_emision: t(r.fecha_emision),
    fecha_vencimiento: t(r.fecha_vencimiento), moneda: t(r.moneda),
    subtotal: n(r.subtotal), descuentos: n(r.descuentos), itbis: n(r.itbis), otros_cargos: n(r.otros_cargos), total: n(r.total),
    lineas: r.lineas.map((x) => ({
      descripcion: aTexto(x.descripcion), unidad: aTexto(x.unidad), categoria: aTexto(x.categoria), confianza: x.confianza,
      cantidad: aNumero(x.cantidad), precio_unitario: aNumero(x.precio_unitario), descuento: aNumero(x.descuento), itbis: aNumero(x.itbis), importe: aNumero(x.importe),
    })),
  };
}

export const INSTRUCCIONES_LECTURA = `Usted lee facturas de compra de cocinas en República Dominicana para un departamento de auditoría.

Reglas:
- Transcriba solo lo que está impreso o escrito en el documento. Si un dato no aparece o no se lee con claridad, devuelva una cadena vacía "". Nunca complete, estime ni calcule un dato que no esté en el documento.
- El SUPLIDOR es quien emite la factura (su nombre y RNC suelen ir en el encabezado). El COMPRADOR es el cliente a quien se factura. No confunda los dos RNC: si solo aparece un RNC y no está claro de quién es, póngalo donde corresponda según su ubicación y baje la confianza.
- El RNC tiene 9 dígitos y la cédula 11. El NCF tiene una letra (B o E) seguida de dígitos: B + 10 dígitos o E + 12 dígitos. Transcríbalos sin guiones ni espacios.
- Las fechas van en formato AAAA-MM-DD. En República Dominicana las fechas se escriben día/mes/año.
- Los montos van como texto, sin RD$, sin comas de miles y con punto decimal.
- La confianza (0 a 100) indica qué tan seguro está de la lectura exacta de ese dato; use valores bajos ante borrones, reflejos o dígitos dudosos.
- Si el documento no es una factura (por ejemplo, un conduce o una cotización), indíquelo en tipo_documento y lea igualmente lo que tenga.
- Anote en observaciones cualquier enmienda, tachadura, sello o parte faltante.`;
