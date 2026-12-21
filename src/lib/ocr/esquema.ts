import * as z from "zod/v4";

/**
 * Lo que se pide al modelo leer de cada documento. Todo campo que no se lea con
 * claridad debe venir en null: nunca se completa ni se deduce.
 */
const texto = (d: string) => z.object({
  valor: z.string().nullable().describe(`${d}. null si no aparece o no se lee con claridad.`),
  confianza: z.number().describe("0 a 100: qué tan seguro está de haberlo leído exactamente como aparece."),
});
const numero = (d: string) => z.object({
  valor: z.number().nullable().describe(`${d}. Número sin símbolo de moneda ni separadores de miles. null si no aparece o no se lee.`),
  confianza: z.number().describe("0 a 100."),
});

export const EsquemaLectura = z.object({
  legible: z.boolean().describe("false si la imagen está tan borrosa, cortada, oscura o incompleta que no se pueden leer los datos fiscales principales."),
  motivo_ilegible: z.string().nullable().describe("Si legible es false: qué impide leerla (borrosa, cortada, reflejo, falta la parte inferior, etc.)."),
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
    descripcion: z.string().nullable(),
    cantidad: z.number().nullable(),
    unidad: z.string().nullable().describe("Unidad tal como aparece: lb, kg, und, caja, galón, paquete…"),
    precio_unitario: z.number().nullable(),
    descuento: z.number().nullable(),
    itbis: z.number().nullable(),
    importe: z.number().nullable().describe("Importe total de la línea"),
    categoria: z.string().nullable().describe("Categoría de gasto de esta línea: exactamente uno de los nombres de la lista de categorías dada. null si no se puede saber."),
    confianza: z.number().describe("0 a 100 para esta línea."),
  })).describe("Una entrada por cada renglón de productos o servicios, en el orden impreso. Vacío si no hay detalle legible."),
  subtotal: numero("Subtotal antes de impuestos"),
  descuentos: numero("Total de descuentos"),
  itbis: numero("Total de ITBIS"),
  otros_cargos: numero("Otros cargos o impuestos (propina legal, ISC, etc.)"),
  total: numero("Total a pagar de la factura"),
  categoria_principal: z.string().nullable().describe("Categoría de gasto que mejor describe la factura completa (la de mayor importe), exactamente uno de los nombres de la lista. null si no se puede saber."),
  observaciones: z.array(z.string()).describe("Detalles que la administración debe saber: tachaduras, enmiendas a mano, sellos de pagado, partes cortadas, varias facturas en una foto, etc."),
});

export type Lectura = z.infer<typeof EsquemaLectura>;

export const INSTRUCCIONES_LECTURA = `Usted lee facturas de compra de cocinas en República Dominicana para un departamento de auditoría.

Reglas:
- Transcriba solo lo que está impreso o escrito en el documento. Si un dato no aparece o no se lee con claridad, devuelva null. Nunca complete, estime ni calcule un dato que no esté en el documento.
- El SUPLIDOR es quien emite la factura (su nombre y RNC suelen ir en el encabezado). El COMPRADOR es el cliente a quien se factura. No confunda los dos RNC: si solo aparece un RNC y no está claro de quién es, póngalo donde corresponda según su ubicación y baje la confianza.
- El RNC tiene 9 dígitos y la cédula 11. El NCF tiene una letra (B o E) seguida de dígitos: B + 10 dígitos o E + 12 dígitos. Transcríbalos sin guiones ni espacios.
- Las fechas van en formato AAAA-MM-DD. En República Dominicana las fechas se escriben día/mes/año.
- Los montos van como números sin RD$, sin comas de miles y con punto decimal.
- La confianza (0 a 100) indica qué tan seguro está de la lectura exacta de ese dato; use valores bajos ante borrones, reflejos o dígitos dudosos.
- Si el documento no es una factura (por ejemplo, un conduce o una cotización), indíquelo en tipo_documento y lea igualmente lo que tenga.
- Anote en observaciones cualquier enmienda, tachadura, sello o parte faltante.`;
