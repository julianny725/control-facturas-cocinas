/** Igual que app.normalizar_telefono en la base de datos: solo dígitos y código de país (RD → 1). */
export function normalizarTelefono(t: string | null | undefined): string | null {
  const d = (t ?? "").replace(/\D/g, "");
  if (/^(809|829|849)\d{7}$/.test(d)) return "1" + d;
  if (d.length >= 8 && d.length <= 15) return d;
  return null;
}

export const fmtTelefono = (t: string) => (/^1\d{10}$/.test(t) ? `+1 (${t.slice(1, 4)}) ${t.slice(4, 7)}-${t.slice(7)}` : `+${t}`);
