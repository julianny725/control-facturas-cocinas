/** Reglas de archivos compartidas entre navegador y servidor. */
export const TIPOS_PERMITIDOS = ["image/jpeg", "image/png", "application/pdf"] as const;
export const EXTENSIONES = ".jpg,.jpeg,.png,.pdf";
/** Límite por archivo configurado en el bucket (50 MB es también el máximo del plan gratuito de Supabase). */
export const TAMANO_MAXIMO = 50 * 1024 * 1024;

export function tipoPorFirma(bytes: Uint8Array): (typeof TIPOS_PERMITIDOS)[number] | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return "application/pdf";
  return null;
}

export const extensionDe = (tipo: string) => (tipo === "application/pdf" ? "pdf" : tipo === "image/png" ? "png" : "jpg");

export function tipoPorNombre(nombre: string, tipoNavegador: string) {
  if ((TIPOS_PERMITIDOS as readonly string[]).includes(tipoNavegador)) return tipoNavegador;
  const ext = nombre.toLowerCase().split(".").pop();
  return ext === "pdf" ? "application/pdf" : ext === "png" ? "image/png" : ext === "jpg" || ext === "jpeg" ? "image/jpeg" : "";
}

export const fmtTamano = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
