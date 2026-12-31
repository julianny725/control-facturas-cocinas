import "server-only";
import { revisarPresupuestos } from "@/lib/presupuesto";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { extensionDe } from "@/lib/archivos";
import { BUCKET_ESPERA } from "@/lib/tipos-subidas";
import { avisarLecturaDetenida, lecturaFunciona } from "@/lib/ocr/detenida";
import { dirigirFactura, type EmpresaCompradora } from "@/lib/ocr/dirigir";
import { ErrorLectura, leerDocumento, type ResultadoLectura } from "@/lib/ocr/extraer";
import { normalizarLectura } from "@/lib/ocr/normalizar";
import { actualizarEnvio, iaConfigurada, procesarDocumento } from "@/lib/ocr/procesar";

type Admin = ReturnType<typeof crearClienteAdmin>;
type Subida = {
  id: string; subido_por: string; ruta_temporal: string; tipo_mime: string; estado: string; intentos: number; creado_en: string;
  cocina_elegida: string | null; lectura: ResultadoLectura | null;
};

const MAX_INTENTOS = 3;
const A_LA_VEZ = 4;
/** Una lectura que lleva más que esto se interrumpió: se puede volver a tomar. */
const COLGADA = 10 * 60000;

const hace = (ms: number) => new Date(Date.now() - ms).toISOString();

async function cambiar(admin: Admin, id: string, cambios: Record<string, unknown>) {
  const { error } = await admin.from("subidas_facturas").update({ ...cambios, ...("estado" in cambios ? { estado_desde: new Date().toISOString() } : {}) }).eq("id", id);
  if (error) throw new Error(error.message);
}

/** Aparta el archivo para que no se procese dos veces a la vez. */
async function tomar(admin: Admin, id: string): Promise<Subida | null> {
  const apartar = () => admin.from("subidas_facturas").update({ estado: "leyendo", estado_desde: new Date().toISOString() }).eq("id", id);
  const columnas = "id, subido_por, ruta_temporal, tipo_mime, estado, intentos, creado_en, cocina_elegida, lectura";
  const nueva = await apartar().eq("estado", "en_cola").select(columnas).maybeSingle();
  if (nueva.error) throw new Error(nueva.error.message);
  if (nueva.data) return nueva.data as Subida;
  const { data, error } = await apartar().eq("estado", "leyendo").lt("estado_desde", hace(COLGADA)).select(columnas).maybeSingle();
  if (error) throw new Error(error.message);
  return data as Subida | null;
}

async function empresasCompradoras(admin: Admin): Promise<(EmpresaCompradora & { esEmpresa: boolean })[]> {
  const [{ data: es, error: e1 }, { data: cs, error: e2 }] = await Promise.all([
    admin.from("empresas").select("id, razon_social, rnc").eq("activa", true),
    admin.from("cocinas").select("*").eq("activa", true), // «*»: la columna tipo llega con betaagro.sql
  ]);
  if (e1 || e2) throw new Error((e1 ?? e2)!.message);
  return (es ?? []).map((e) => {
    const suyas = (cs ?? []).filter((c) => c.empresa_id === e.id);
    return { razonSocial: e.razon_social, rnc: e.rnc, cocinaId: suyas.length === 1 ? suyas[0].id : null, esEmpresa: suyas.length === 1 && suyas[0].tipo === "empresa" };
  });
}

async function leer(admin: Admin, s: Subida): Promise<ResultadoLectura> {
  const { data: blob, error } = await admin.storage.from(BUCKET_ESPERA).download(s.ruta_temporal);
  if (error || !blob) throw new ErrorLectura("No se pudo abrir el archivo guardado; se reintentará.", "reintentar");
  const { data: cats } = await admin.from("categorias_gastos").select("nombre").eq("activa", true).order("orden");
  return leerDocumento(new Uint8Array(await blob.arrayBuffer()), s.tipo_mime, (cats ?? []).map((c) => c.nombre));
}

/** Copia el original a la carpeta de su cocina, lo registra y crea la factura con lo ya leído. paraCocina: la cocina de una compra de Betaagro. */
async function registrar(admin: Admin, s: Subida, cocinaId: string, leido: ResultadoLectura | null, paraCocina: string | null = null) {
  const anio = new Date(Date.parse(s.creado_en) - 4 * 3600000).getUTCFullYear();
  const ruta = `${cocinaId}/${anio}/${s.id}/${s.id}.${extensionDe(s.tipo_mime)}`;
  const { error: eCopia } = await admin.storage.from(BUCKET_ESPERA).copy(s.ruta_temporal, ruta, { destinationBucket: "documentos" });
  // Si un intento anterior ya lo copió, se sigue con esa copia.
  if (eCopia && !/exists|duplicate/i.test(eCopia.message)) throw new Error("No se pudo guardar el archivo en su cocina; se reintentará.");
  const { error } = await admin.rpc("registrar_subida", { p_id: s.id, p_cocina: cocinaId, p_ruta: ruta });
  if (error) throw new Error(error.message);
  if (paraCocina) {
    const { error: eNota } = await admin.from("compras_cocina").upsert({ documento_id: s.id, cocina_id: paraCocina, anotado_por: s.subido_por }, { onConflict: "documento_id", ignoreDuplicates: true });
    if (eNota) console.error("Cocina de la compra", s.id, eNota.message);
  }
  // Desde aquí es un documento normal: si algo falla, lo retoma la tarea programada de lectura.
  const r = await procesarDocumento(s.id, null, leido ?? undefined);
  if (r.resultado === "error") console.error("Factura de la subida", s.id, r.motivo);
  await actualizarEnvio(admin, s.id);
  const { error: eBorrar } = await admin.storage.from(BUCKET_ESPERA).remove([s.ruta_temporal]);
  if (eBorrar) console.error("Archivo de espera", s.id, eBorrar.message);
}

/** Lee un archivo y lo dirige a su cocina. Devuelve true si no tiene sentido seguir con los demás (clave o saldo de Claude). */
async function procesarSubida(admin: Admin, id: string): Promise<boolean> {
  const s = await tomar(admin, id);
  if (!s) return false;
  try {
    let leido = s.lectura, noLeida: string | null = null;
    if (!leido) {
      try {
        leido = await leer(admin, s);
        await cambiar(admin, s.id, { lectura: leido });
        await lecturaFunciona(admin);
      } catch (e) {
        if (!(e instanceof ErrorLectura) || e.tipo !== "manual") throw e;
        noLeida = e.message;
      }
    }
    if (!leido && s.cocina_elegida) { await registrar(admin, s, s.cocina_elegida, null); return false; }
    if (!leido) { await cambiar(admin, s.id, { estado: "por_asignar", motivo: noLeida, cocina_sugerida: null }); return false; }
    const n = normalizarLectura(leido.lectura);
    const empresas = await empresasCompradoras(admin);
    const d = dirigirFactura({ rnc: n.rnc_comprador, nombre: n.razon_social_comprador }, empresas);
    if (s.cocina_elegida) {
      // Lo que está a nombre de Betaagro va siempre a Betaagro; la cocina elegida queda anotada.
      const deEmpresa = d.cocinaId !== null && d.cocinaId !== s.cocina_elegida && empresas.some((e) => e.esEmpresa && e.cocinaId === d.cocinaId);
      if (deEmpresa) await registrar(admin, s, d.cocinaId!, leido, s.cocina_elegida);
      else await registrar(admin, s, s.cocina_elegida, leido);
      return false;
    }
    if (d.cocinaId !== null) await registrar(admin, s, d.cocinaId, leido);
    else await cambiar(admin, s.id, { estado: "por_asignar", motivo: d.motivo, cocina_sugerida: d.sugerida });
    return false;
  } catch (e) {
    const cuenta = e instanceof ErrorLectura && e.tipo === "configuracion";
    const motivo = e instanceof ErrorLectura ? e.message : "No se pudo guardar la factura en su cocina; se reintentará.";
    if (!(e instanceof ErrorLectura)) console.error("Subida", s.id, e);
    if (cuenta) await avisarLecturaDetenida(admin, motivo);
    const { error } = await admin.from("subidas_facturas")
      .update({ estado: "error", estado_desde: new Date().toISOString(), motivo: motivo.slice(0, 500), intentos: s.intentos + (cuenta ? 0 : 1) }).eq("id", s.id).eq("estado", "leyendo");
    if (error) console.error("Subida", s.id, error.message);
    return cuenta;
  }
}

/** Procesa varias a la vez; deja de empezar nuevas si falla la cuenta de Claude o se acaba el tiempo. */
export async function procesarSubidas(ids: string[], segundos = 200) {
  if (!ids.length || !iaConfigurada()) return;
  const admin = crearClienteAdmin(), cola = [...ids], hasta = Date.now() + segundos * 1000;
  let parar = false;
  await Promise.all(Array.from({ length: Math.min(A_LA_VEZ, ids.length) }, async () => {
    while (!parar && cola.length && Date.now() < hasta) {
      const id = cola.shift()!;
      try { if (await procesarSubida(admin, id)) parar = true; } catch (e) { console.error("Subida", id, e); }
    }
  }));
  await revisarPresupuestos();
}

/** Tarea programada: retoma lo que quedó a medias. */
export async function retomarSubidas(segundos: number) {
  const admin = crearClienteAdmin();
  // Las que fallaron vuelven a la cola, con límite de intentos.
  await admin.from("subidas_facturas").update({ estado: "en_cola", estado_desde: new Date().toISOString() }).eq("estado", "error").lt("intentos", MAX_INTENTOS);
  const { data, error } = await admin.from("subidas_facturas").select("id").or(`estado.eq.en_cola,and(estado.eq.leyendo,estado_desde.lt.${hace(COLGADA)})`).order("creado_en").limit(60);
  // Sin la actualización de la base de datos no hay nada que retomar; no debe detener la lectura de los encargados.
  if (error) { console.error("Subidas pendientes", error.message); return; }
  await procesarSubidas((data ?? []).map((x) => x.id), segundos);
}
