import "server-only";
import { crearClienteServidor } from "@/lib/supabase/server";
import { cargarCocinas } from "@/lib/datos";
import { ahoraServidor } from "@/lib/periodos";
import { obtenerSesion } from "@/lib/sesion";
import { hoyRD, type MovimientoCaja, type SaldoCaja } from "@/lib/tipos-caja";

type Cliente = Awaited<ReturnType<typeof crearClienteServidor>>;
type Fila = {
  id: string; cocina_id: string; tipo: MovimientoCaja["tipo"]; monto: number; fecha: string; detalle: string | null; ruta_foto: string | null;
  motivo_anulacion: string | null; encargados: { nombre_completo: string } | null;
};
const COLUMNAS = "id, cocina_id, tipo, monto, fecha, detalle, ruta_foto, motivo_anulacion, encargados(nombre_completo)";
const convertir = (m: Fila): MovimientoCaja => ({
  id: m.id, cocinaId: m.cocina_id, tipo: m.tipo, monto: Number(m.monto), fecha: m.fecha, detalle: m.detalle, tieneFoto: !!m.ruta_foto,
  persona: m.encargados?.nombre_completo ?? null, motivoAnulacion: m.motivo_anulacion,
});

/** Todas las cajas que el usuario puede ver, con sus movimientos. */
export async function cargarCajas() {
  const supabase = await crearClienteServidor();
  const [cocinas, sesion, saldos] = await Promise.all([cargarCocinas(supabase), obtenerSesion(), supabase.from("saldos_caja").select("cocina_id, fondo, saldo")]);
  if (saldos.error) throw new Error(saldos.error.message);
  const movimientos: MovimientoCaja[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await supabase.from("movimientos_caja").select(COLUMNAS)
      .order("fecha", { ascending: false }).order("creado_en", { ascending: false }).order("id").range(desde, desde + 999);
    if (error) throw new Error(error.message);
    movimientos.push(...(data as unknown as Fila[]).map(convertir));
    if (data.length < 1000) break;
  }
  return {
    cocinas, movimientos, hoy: hoyRD(ahoraServidor()),
    cajas: saldos.data.map((s): SaldoCaja => ({ cocinaId: s.cocina_id, fondo: Number(s.fondo), saldo: Number(s.saldo) })),
    puedeGestionar: !!sesion?.permisos.has("caja_chica.gestionar"),
  };
}

export type CajaPortal = { fondo: number; saldo: number; hoy: string; movimientos: MovimientoCaja[] };

/** Caja de la cocina del encargado. Null si todavía no tiene o si falta instalar la actualización: el portal sigue igual que antes. */
export async function cargarCajaPortal(supabase: Cliente, cocinaId: string): Promise<CajaPortal | null> {
  const [{ data: s, error }, { data: ms, error: eMov }] = await Promise.all([
    supabase.from("saldos_caja").select("fondo, saldo").eq("cocina_id", cocinaId).maybeSingle(),
    supabase.from("movimientos_caja").select(COLUMNAS).eq("cocina_id", cocinaId).order("creado_en", { ascending: false }).limit(100),
  ]);
  if (error || eMov) console.error("Caja chica", (error ?? eMov)?.message);
  if (!s || !ms) return null;
  return { fondo: Number(s.fondo), saldo: Number(s.saldo), hoy: hoyRD(ahoraServidor()), movimientos: (ms as unknown as Fila[]).map(convertir) };
}
