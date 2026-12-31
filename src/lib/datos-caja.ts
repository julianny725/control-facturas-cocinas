import "server-only";
import { crearClienteServidor } from "@/lib/supabase/server";
import { faltaMigracion } from "@/components/sistema/FaltaActualizacion";
import { cargarCocinas } from "@/lib/datos";
import { ahoraServidor } from "@/lib/periodos";
import { obtenerSesion } from "@/lib/sesion";
import { COLUMNAS_CIERRE, deCierre, deFactura, hoyRD, ordenar, type CierreCaja, type FilaCierre, type FilaFacturaCaja, type MovimientoCaja, type SaldoCaja } from "@/lib/tipos-caja";

type Cliente = Awaited<ReturnType<typeof crearClienteServidor>>;
type Fila = { id: string; cocina_id: string; tipo: Exclude<MovimientoCaja["tipo"], "factura">; monto: number; fecha: string; detalle: string | null; motivo_anulacion: string | null; creado_en: string };
const COLUMNAS = "id, cocina_id, tipo, monto, fecha, detalle, motivo_anulacion, creado_en";
const COLUMNAS_FACTURA = "documento_id, cocina_id, factura_id, codigo, proveedor, estado, recibido_en, fecha, total, reemplazada, monto";
const aMano = (m: Fila): MovimientoCaja => ({
  id: m.id, cocinaId: m.cocina_id, tipo: m.tipo, monto: m.motivo_anulacion ? 0 : Number(m.monto), total: Number(m.monto), fecha: m.fecha, orden: m.creado_en, detalle: m.detalle,
  motivoAnulacion: m.motivo_anulacion, facturaId: null, documentoId: null, situacion: null,
});

async function todas<T>(consulta: (desde: number, hasta: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>) {
  const filas: T[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await consulta(desde, desde + 999);
    if (error) throw new Error(error.message);
    filas.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return filas;
  }
}

/** Todas las cajas que el usuario puede ver, con el dinero entregado y las facturas de los encargados. */
export async function cargarCajas() {
  const supabase = await crearClienteServidor();
  const [cocinas, sesion, saldos, cierres, periodo, manuales, facturas] = await Promise.all([
    cargarCocinas(supabase, { soloCocinas: true }), obtenerSesion(), supabase.from("saldos_caja").select("cocina_id, fondo, saldo, aviso"),
    supabase.from("cierres_caja_resultado").select(COLUMNAS_CIERRE).order("creado_en", { ascending: false }).limit(300),
    supabase.rpc("periodo_actual"),
    todas<Fila>((a, b) => supabase.from("movimientos_caja").select(COLUMNAS).order("id").range(a, b)),
    todas<FilaFacturaCaja>((a, b) => supabase.from("facturas_caja").select(COLUMNAS_FACTURA).order("documento_id").range(a, b)),
  ]);
  if (saldos.error) throw new Error(saldos.error.message);
  if (cierres.error) throw new Error(cierres.error.message);
  return {
    cocinas, movimientos: ordenar([...manuales.map(aMano), ...facturas.map(deFactura)]), hoy: hoyRD(ahoraServidor()),
    cajas: saldos.data.map((s): SaldoCaja => ({ cocinaId: s.cocina_id, fondo: Number(s.fondo), saldo: Number(s.saldo), aviso: Number(s.aviso) })),
    cierres: (cierres.data as FilaCierre[]).map(deCierre), inicioSemana: (periodo.data as { apertura: string } | null)?.apertura ?? null,
    puedeGestionar: !!sesion?.permisos.has("caja_chica.gestionar"),
  };
}

export type CajaPortal = { cocinaId: string; fondo: number; saldo: number; aviso: number; movimientos: MovimientoCaja[]; cierres: CierreCaja[] };

/** Caja de la cocina del encargado. Null si todavía no tiene o si falta instalar la actualización: el portal sigue igual que antes. */
export async function cargarCajaPortal(supabase: Cliente, cocinaId: string): Promise<CajaPortal | null> {
  const [{ data: s, error }, { data: ms, error: eMov }, { data: fs, error: eFac }, { data: cs, error: eCie }] = await Promise.all([
    supabase.from("saldos_caja").select("fondo, saldo, aviso").eq("cocina_id", cocinaId).maybeSingle(),
    supabase.from("movimientos_caja").select(COLUMNAS).eq("cocina_id", cocinaId).order("creado_en", { ascending: false }).limit(100),
    supabase.from("facturas_caja").select(COLUMNAS_FACTURA).eq("cocina_id", cocinaId).order("recibido_en", { ascending: false }).limit(100),
    supabase.from("cierres_caja_resultado").select(COLUMNAS_CIERRE).eq("cocina_id", cocinaId).order("creado_en", { ascending: false }).limit(5),
  ]);
  if (error || eMov || eFac || eCie) console.error("Caja chica", (error ?? eMov ?? eFac ?? eCie)?.message);
  if (!s || !ms || !fs || !cs) return null;
  return { cocinaId, fondo: Number(s.fondo), saldo: Number(s.saldo), aviso: Number(s.aviso), cierres: (cs as FilaCierre[]).map(deCierre), movimientos: ordenar([...(ms as Fila[]).map(aMano), ...(fs as FilaFacturaCaja[]).map(deFactura)]).slice(0, 100) };
}

/** Facturas que van a caja chica: ya se pagaron en efectivo, no se le deben a nadie. Vacío si falta la actualización. */
export async function facturasDeCaja(supabase: Cliente): Promise<Set<string>> {
  try {
    const filas = await todas<{ id: string }>((a, b) => supabase.from("facturas").select("id, documentos!inner(destino)").eq("documentos.destino", "caja_chica").order("id").range(a, b));
    return new Set(filas.map((f) => f.id));
  } catch (e) { if (faltaMigracion(e)) return new Set(); throw e; }
}
