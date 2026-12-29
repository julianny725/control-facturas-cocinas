import "server-only";
import { crearClienteAdmin } from "./supabase/admin";

type Claims = { iat?: number; amr?: unknown } | null | undefined;

/** Momento (ms) en que se abrió la sesión. "amr" lo conserva aunque el permiso se renueve; "iat" cambia en cada renovación. */
export function inicioDeSesion(c: Claims): number {
  const marcas = (Array.isArray(c?.amr) ? c.amr : []).map((x) => Number((x as { timestamp?: number } | null)?.timestamp)).filter((n) => n > 0);
  return (marcas.length ? Math.min(...marcas) : Number(c?.iat ?? 0)) * 1000;
}

/**
 * ¿Se revocaron los enlaces de este encargado después de que abrió su sesión?
 * Si es así, el teléfono que estaba dentro queda fuera y necesita un enlace nuevo.
 */
export async function sesionRevocada(encargadoId: string, claims: Claims): Promise<boolean> {
  const { data, error } = await crearClienteAdmin().from("enlaces_acceso").select("revocado_en").eq("encargado_id", encargadoId)
    .not("revocado_en", "is", null).order("revocado_en", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data?.revocado_en) return false;
  // La sesión solo guarda segundos enteros: se redondea para no expulsar a quien entró justo después con un enlace nuevo.
  return inicioDeSesion(claims) < Math.floor(Date.parse(data.revocado_en) / 1000) * 1000;
}
