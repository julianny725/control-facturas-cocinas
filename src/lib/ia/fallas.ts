import Anthropic from "@anthropic-ai/sdk";

/** Códigos con los que la API avisa que se llegó a un tope de gasto (responde 429, pero reintentar no ayuda). */
const TOPES = new Set(["enforced_spend_limit_reached", "contract_spend_limit_reached"]);

/** Lo que Claude explicó, para que administración vea la causa real. Nunca incluye la clave. */
const detalle = (e: InstanceType<typeof Anthropic.APIError>) => (e.apiMessage ? ` Respuesta de Claude: «${e.apiMessage.slice(0, 250)}»` : "");

/**
 * Explica las fallas que se arreglan en la cuenta o en la configuración, no en el documento.
 * Devuelve null si la causa es otra (documento, saturación, conexión).
 */
export function fallaDeCuenta(e: unknown, modelo: string): string | null {
  if (!(e instanceof Anthropic.APIError)) return null;
  if (e instanceof Anthropic.AuthenticationError) {
    const clave = (process.env.ANTHROPIC_API_KEY ?? "").trim();
    const pista = /^sk-ant-[\w-]+$/.test(clave) ? "Está mal copiada, vencida o eliminada." : "Lo guardado no parece una clave completa (debe empezar por sk-ant- y no llevar espacios ni puntos).";
    return `Claude no reconoce la clave guardada en ANTHROPIC_API_KEY. ${pista}${detalle(e)}`;
  }
  if (e instanceof Anthropic.PaymentRequiredError) return `La cuenta de Claude no tiene saldo o hay un problema con el pago.${detalle(e)}`;
  if (e instanceof Anthropic.PermissionDeniedError) return `Claude reconoce la clave, pero la cuenta no le da permiso.${detalle(e)}`;
  if (e instanceof Anthropic.NotFoundError) return `La cuenta de Claude no tiene disponible el modelo ${modelo}.${detalle(e)}`;
  if (e instanceof Anthropic.RateLimitError && e.errorCode && TOPES.has(e.errorCode)) return `La cuenta de Claude llegó a su tope de gasto.${detalle(e)}`;
  return null;
}

/**
 * Un error 400 puede ser del documento o de la cuenta (tope de gasto propio, clave sin espacio de trabajo).
 * Se distingue con una solicitud mínima sin documento: si también da 400, el problema es la cuenta.
 */
export async function falla400DeCuenta(cliente: Anthropic, modelo: string): Promise<string | null> {
  try {
    await cliente.messages.create({ model: modelo, max_tokens: 16, messages: [{ role: "user", content: "Responda: ok" }] });
    return null;
  } catch (e) {
    if (e instanceof Anthropic.BadRequestError) return `Claude rechaza las solicitudes de esta cuenta.${detalle(e)}`;
    const cuenta = fallaDeCuenta(e, modelo);
    if (cuenta) return cuenta;
    throw e; // saturación o conexión: no se sabe la causa todavía
  }
}
