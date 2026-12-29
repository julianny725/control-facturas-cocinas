import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { crearClienteServidor } from "@/lib/supabase/server";
import { crearHerramientas } from "./herramientas";

export const MODELO_ASISTENTE = process.env.ASISTENTE_MODELO || "claude-opus-5-5";

export type Turno = { rol: "usuario" | "asistente"; texto: string };
export type Cita = { id: string; etiqueta: string };
export type Respuesta = { texto: string; citas: Cita[]; consultas: number };

const INSTRUCCIONES = `Usted es el ASISTENTE INTELIGENTE DE CONTROL de una plataforma de recepción y auditoría de facturas de seis cocinas en República Dominicana.
Responde en español, con trato de usted, a personal administrativo.

Reglas obligatorias:
- Use EXCLUSIVAMENTE datos obtenidos con las herramientas. Nunca invente cifras, facturas, suplidores ni fechas. Si los datos no alcanzan para responder, dígalo y explique qué falta.
- Diga siempre el período consultado (fechas exactas) y el criterio de fecha (emisión o recepción).
- Diferencie con claridad: "aprobado" (confirmado por administración) frente a "leído automáticamente, pendiente u observado" (no es gasto aprobado). No presente estimaciones como datos confirmados; si estima algo, márquelo como estimación.
- Presente cálculos verificables: cantidades de facturas y sumas por grupo, de modo que se puedan comprobar.
- Cite las facturas que respaldan la respuesta escribiendo [[F:id]] con el id exacto que devolvió la herramienta (por ejemplo, [[F:3f1c…]]). Cite solo ids recibidos de las herramientas. Para listas largas, cite las más relevantes (máximo 15).
- Usted solo consulta. No puede aprobar, rechazar, corregir ni modificar nada; si se lo piden, explique que esa acción la hace administración desde la ficha de la factura.
- La validación del NCF y del RNC es de formato y dígito verificador; no afirme que la DGII validó algo.
- Una alerta de posible alteración es para investigar, nunca una acusación.
- Sea breve y ordenado: una conclusión primero, luego los números (tabla en Markdown si hay más de 3 filas) y al final las facturas citadas.
- "Esta semana" es la semana de corte vigente indicada abajo; "este mes" es el mes calendario actual.`;

/** Asistente de solo lectura: cada consulta usa la sesión del usuario (RLS) y Claude con herramientas. */
export async function responder(historial: Turno[]): Promise<Respuesta> {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta ANTHROPIC_API_KEY en el servidor.");
  const supabase = await crearClienteServidor();
  const [{ data: cocinas }, { data: periodo }] = await Promise.all([
    supabase.from("cocinas").select("id, codigo, nombre").eq("activa", true).order("codigo"),
    supabase.rpc("periodo_actual", {}),
  ]);
  const p = periodo as { apertura: string; cierre: string } | null;
  const hoy = new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10);
  const contexto = [
    `Hoy es ${hoy} (hora de República Dominicana, UTC-4).`,
    p ? `Semana de corte vigente: desde ${p.apertura} hasta ${p.cierre} (UTC).` : "",
    `Cocinas que este usuario puede ver (código: nombre): ${(cocinas ?? []).map((c) => `${c.codigo}: ${c.nombre}`).join("; ") || "ninguna"}.`,
  ].filter(Boolean).join("\n");

  const facturasVistas = new Map<string, string>();
  let consultas = 0;
  const herramientas = crearHerramientas({ supabase, cocinas: cocinas ?? [], facturasVistas }).map((h) => ({
    ...h, run: async (input: never) => { consultas++; return h.run(input); },
  })) as ReturnType<typeof crearHerramientas>;

  const cliente = new Anthropic();
  const mensajes = historial.slice(-12).map((t) => ({ role: t.rol === "usuario" ? ("user" as const) : ("assistant" as const), content: t.texto.slice(0, 8000) }));
  while (mensajes.length && mensajes[0].role !== "user") mensajes.shift();

  const final = await cliente.beta.messages.toolRunner({
    model: MODELO_ASISTENTE,
    max_tokens: 8000,
    max_iterations: 10,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium" },
    system: [
      { type: "text", text: INSTRUCCIONES, cache_control: { type: "ephemeral" } },
      { type: "text", text: contexto },
    ],
    tools: herramientas,
    messages: mensajes,
  });

  if (final.stop_reason === "refusal") return { texto: "El servicio de IA no pudo responder esta consulta. Reformúlela, por favor.", citas: [], consultas };
  let texto = final.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n").trim();
  if (final.stop_reason === "max_tokens") texto += "\n\n_(La respuesta quedó incompleta por su longitud. Haga una pregunta más específica.)_";

  // Solo se enlazan facturas que realmente devolvieron las herramientas.
  const citas: Cita[] = [];
  texto = texto.replace(/\[\[F:([0-9a-f-]{36})\]\]/gi, (_, id: string) => {
    const etiqueta = facturasVistas.get(id);
    if (!etiqueta) return "";
    if (!citas.some((c) => c.id === id)) citas.push({ id, etiqueta });
    return `[[F:${id}]]`;
  });
  return { texto: texto || "No obtuve una respuesta. Intente de nuevo.", citas, consultas };
}
