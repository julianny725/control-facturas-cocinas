type Origen = { message?: string; code?: string } | Error | string | null | undefined;

/** Palabras que solo salen en mensajes escritos por la plataforma. "no" y "se" no sirven: también aparecen en textos técnicos. */
const ESPANOL = /[áéíóúñ¿¡«»]|\b(el|la|los|las|del|una|debe|indique|escriba|tiene|esta|para|con|solo|pudo|encontrada?|permiso|factura|semana)\b/i;
const TECNICO = /decidir_factura\(|corregir_factura\(|supabase_|_key\b|\bnull\b|\bjson\b/i;

const CONOCIDOS: [RegExp, string][] = [
  [/row-level security|permission denied|insufficient.privilege/i, "No tiene permiso para esta operación."],
  [/fetch failed|failed to fetch|network|econn|enotfound|socket|timed? ?out|gateway|unavailable|terminated/i, "No hay conexión con el servidor. Espere un momento e intente de nuevo."],
  [/jwt|not authenticated|session.*(missing|expired|not found)|refresh token/i, "Su sesión se cerró. Entre de nuevo."],
  [/already (been )?registered|already exists/i, "Ese correo ya tiene una cuenta."],
  [/password/i, "La contraseña no cumple los requisitos. Use una más larga y que no haya usado en otro sitio."],
  [/duplicate key/i, "Ya existe un registro igual."],
  [/foreign key|check constraint|not-null|invalid input|out of range|too long/i, "Algún dato no es válido. Revise lo que escribió e intente de nuevo."],
  [/exceeded|too large|payload/i, "El archivo es demasiado grande."],
  [/could not find|does not exist|schema cache/i, "Falta instalar una actualización de la base de datos. Avise a quien administra la plataforma."],
];

/** Texto para la persona: qué pasó y qué hacer. El mensaje técnico queda solo en el registro del servidor. */
export function mensajeError(e: Origen, contexto = "Operación"): string {
  const m = (typeof e === "string" ? e : e?.message ?? "").trim();
  if (m && ESPANOL.test(m) && !TECNICO.test(m)) return m;
  console.error(contexto, typeof e === "object" && e && "code" in e ? e.code : "", m);
  return CONOCIDOS.find(([r]) => r.test(m))?.[1] ?? "No se pudo completar. Intente de nuevo; si sigue igual, espere unos minutos.";
}
