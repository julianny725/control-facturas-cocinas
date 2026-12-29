import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import sharp from "sharp";
import { falla400DeCuenta, fallaDeCuenta } from "@/lib/ia/fallas";
import { EsquemaLectura, INSTRUCCIONES_LECTURA, type Lectura } from "./esquema";

export const MODELO_LECTURA = process.env.OCR_MODELO || "claude-opus-5-5";
const ESFUERZO = (process.env.OCR_ESFUERZO as "low" | "medium" | "high" | undefined) || "medium";

/** La API acepta hasta 32 MB por solicitud; el PDF viaja en base64 (+33 %). */
const PDF_MAXIMO = 20 * 1024 * 1024;

/**
 * reintentar: falla pasajera del servicio.
 * manual: el documento no se puede leer automáticamente; pasa a revisión humana.
 * configuracion: problema de la clave o de la cuenta de Claude; no se toca el documento.
 */
export type TipoFalla = "reintentar" | "manual" | "configuracion";
export class ErrorLectura extends Error {
  constructor(mensaje: string, readonly tipo: TipoFalla) { super(mensaje); }
}

export type ResultadoLectura = { lectura: Lectura; modelo: string; tokensEntrada: number; tokensSalida: number; respaldo: boolean };

/** Ajusta la foto: respeta la orientación del teléfono y limita el lado mayor a 2400 px. */
async function prepararImagen(bytes: Uint8Array) {
  const salida = await sharp(bytes).rotate().resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
  return salida.toString("base64");
}

export async function leerDocumento(bytes: Uint8Array, tipo: string, categorias: string[] = []): Promise<ResultadoLectura> {
  if (!process.env.ANTHROPIC_API_KEY) throw new ErrorLectura("Falta ANTHROPIC_API_KEY en el servidor.", "configuracion");
  const cliente = new Anthropic();

  let bloque: Anthropic.Beta.BetaContentBlockParam;
  if (tipo === "application/pdf") {
    if (bytes.length > PDF_MAXIMO) throw new ErrorLectura("El PDF supera 20 MB y no se puede leer automáticamente. Revíselo a mano.", "manual");
    bloque = { type: "document", source: { type: "base64", media_type: "application/pdf", data: Buffer.from(bytes).toString("base64") } };
  } else {
    let datos: string;
    try { datos = await prepararImagen(bytes); } catch { throw new ErrorLectura("La imagen está dañada y no se pudo abrir.", "manual"); }
    bloque = { type: "image", source: { type: "base64", media_type: "image/jpeg", data: datos } };
  }

  let r;
  try {
    r = await cliente.beta.messages.parse({
      model: MODELO_LECTURA,
      max_tokens: 16000,
      // Si el modelo declina por política, la API reintenta con un modelo de respaldo.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: ESFUERZO, format: betaZodOutputFormat(EsquemaLectura) },
      system: INSTRUCCIONES_LECTURA,
      messages: [{ role: "user", content: [bloque, { type: "text", text: categorias.length
        ? `Lea este documento y devuelva sus datos. Clasifique cada línea y la factura en una de estas categorías de gasto (use el nombre exacto): ${categorias.join("; ")}.`
        : "Lea este documento y devuelva sus datos." }] }],
    });
  } catch (e) {
    // Fallas de la cuenta: no se toca el documento, para no crear facturas vacías que no se pueden borrar.
    const cuenta = fallaDeCuenta(e, MODELO_LECTURA) ?? (e instanceof Anthropic.BadRequestError
      ? await falla400DeCuenta(cliente, MODELO_LECTURA).catch(() => { throw new ErrorLectura("El servicio de IA rechazó la lectura y no se pudo confirmar la causa; se reintentará.", "reintentar"); })
      : null);
    if (cuenta) throw new ErrorLectura(cuenta, "configuracion");
    if (e instanceof Anthropic.BadRequestError) throw new ErrorLectura(`El servicio rechazó el documento: ${e.message}`, "manual");
    if (e instanceof Anthropic.RateLimitError) throw new ErrorLectura("Límite de uso del servicio de IA alcanzado; se reintentará.", "reintentar");
    if (e instanceof Anthropic.APIError) throw new ErrorLectura(`Error del servicio de IA (${e.status ?? "sin conexión"}); se reintentará.`, "reintentar");
    if (e instanceof Anthropic.AnthropicError) throw new ErrorLectura(`La respuesta no tuvo el formato esperado: ${e.message}`, "reintentar");
    throw e;
  }

  if (r.stop_reason === "refusal") throw new ErrorLectura("El servicio de IA declinó leer este documento. Revíselo a mano.", "manual");
  if (r.stop_reason === "max_tokens") throw new ErrorLectura("La lectura quedó incompleta (documento demasiado largo). Revíselo a mano.", "manual");
  if (!r.parsed_output) throw new ErrorLectura("La respuesta no tuvo el formato esperado; se reintentará.", "reintentar");

  const respaldo = (r.usage.iterations ?? []).some((x) => x.type === "fallback_message");
  return { lectura: r.parsed_output, modelo: r.model, tokensEntrada: r.usage.input_tokens, tokensSalida: r.usage.output_tokens, respaldo };
}
