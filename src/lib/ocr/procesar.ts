import "server-only";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { ErrorLectura, MODELO_LECTURA, leerDocumento } from "./extraer";
import { estadoInicial, normalizarLectura, type FacturaNormalizada } from "./normalizar";
import type { Lectura } from "./esquema";

type Admin = ReturnType<typeof crearClienteAdmin>;
export type ResultadoProceso =
  | { documentoId: string; resultado: "factura"; facturaId: string; estado: string }
  | { documentoId: string; resultado: "omitido"; motivo: string }
  | { documentoId: string; resultado: "error"; motivo: string; configuracion: boolean };

const MAX_INTENTOS = 3;

export const iaConfigurada = () => Boolean(process.env.ANTHROPIC_API_KEY) && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);

function camposOcr(l: Lectura, n: FacturaNormalizada) {
  return {
    nombre_proveedor: { valor: n.nombre_proveedor, confianza: l.proveedor.nombre_comercial.confianza },
    razon_social_proveedor: { valor: n.razon_social_proveedor, confianza: l.proveedor.razon_social.confianza },
    rnc_proveedor: { valor: n.rnc_proveedor, confianza: l.proveedor.rnc.confianza },
    razon_social_comprador: { valor: n.razon_social_comprador, confianza: l.comprador.razon_social.confianza },
    rnc_comprador: { valor: n.rnc_comprador, confianza: l.comprador.rnc.confianza },
    ncf: { valor: n.ncf, confianza: l.ncf.confianza },
    numero_factura: { valor: n.numero_factura, confianza: l.numero_factura.confianza },
    tipo_comprobante: { valor: n.tipo_comprobante, confianza: l.tipo_comprobante.confianza },
    fecha_emision: { valor: n.fecha_emision, confianza: l.fecha_emision.confianza },
    fecha_vencimiento: { valor: n.fecha_vencimiento, confianza: l.fecha_vencimiento.confianza },
    subtotal: { valor: n.subtotal, confianza: l.subtotal.confianza },
    descuentos: { valor: n.descuentos, confianza: l.descuentos.confianza },
    itbis: { valor: n.itbis, confianza: l.itbis.confianza },
    total_ocr: { valor: n.total_ocr, confianza: l.total.confianza },
  };
}

/** Categoría con mayor importe entre las líneas clasificadas. */
function categoriaMayor(lineas: { subtotal: number | null; categoria_id?: string | null }[]) {
  const suma = new Map<string, number>();
  for (const l of lineas) if (l.categoria_id) suma.set(l.categoria_id, (suma.get(l.categoria_id) ?? 0) + (l.subtotal ?? 0));
  return [...suma.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

async function terminarLectura(admin: Admin, lecturaId: string, cambios: Record<string, unknown>) {
  await admin.from("lecturas_ocr").update({ ...cambios, terminado_en: new Date().toISOString() }).eq("id", lecturaId);
}

/** Crea la factura (con o sin datos) y deja alertas para lo que necesite revisión. */
async function crearFactura(admin: Admin, doc: DocumentoProceso, valores: Record<string, unknown>, lineas: FacturaNormalizada["lineas"]) {
  let reemplaza: string | null = null;
  if (doc.documento_original_id) {
    const { data } = await admin.from("facturas").select("id").eq("documento_id", doc.documento_original_id).maybeSingle();
    reemplaza = data?.id ?? null;
  }
  const { data: f, error } = await admin.from("facturas").insert({
    documento_id: doc.id, cocina_id: doc.cocina_id, periodo_id: doc.envios?.periodo_id ?? null, reemplaza_factura_id: reemplaza, ...valores,
  }).select("id, codigo, estado").single();
  if (error || !f) throw new Error(error?.message ?? "No se pudo crear la factura.");
  if (lineas.length) {
    const { error: e2 } = await admin.from("detalle_facturas").insert(lineas.map((x) => ({ factura_id: f.id, ...x })));
    if (e2) throw new Error(e2.message);
  }
  // Fase 7: reglas de RNC, fechas, NCF y duplicados. Es una recomendación; no cambia el estado.
  const { error: e3 } = await admin.rpc("auditar_factura_servidor", { p_factura: f.id });
  if (e3) console.error("Auditoría de", f.codigo, e3.message);
  return f;
}

type DocumentoProceso = {
  id: string; cocina_id: string; ruta_storage: string; tipo_mime: string; sha256: string; subido_en: string; nombre_original: string;
  documento_original_id: string | null; envios: { periodo_id: string | null; encargado_id: string } | null;
};

async function alerta(admin: Admin, doc: DocumentoProceso, facturaId: string, tipo: string, prioridad: "alta" | "media" | "baja", motivo: string, accion: string) {
  await admin.from("alertas").insert({
    tipo, prioridad, cocina_id: doc.cocina_id, encargado_id: doc.envios?.encargado_id ?? null, factura_id: facturaId, documento_id: doc.id,
    motivo, accion_recomendada: accion,
  });
}

/**
 * Lee un documento y crea su factura. El original nunca se modifica.
 * usuarioId: quien pidió la lectura manualmente (null = automático, con límite de intentos).
 */
export async function procesarDocumento(documentoId: string, usuarioId: string | null = null): Promise<ResultadoProceso> {
  const admin = crearClienteAdmin();
  const { data: lecturaId, error: eRes } = await admin.rpc("reservar_lectura", { p_documento: documentoId, p_motor: MODELO_LECTURA, p_usuario: usuarioId, p_max_intentos: MAX_INTENTOS });
  if (eRes) return { documentoId, resultado: "error", motivo: eRes.message, configuracion: false };
  if (!lecturaId) return { documentoId, resultado: "omitido", motivo: "Ya tiene factura, está en lectura o agotó los intentos automáticos." };

  const { data: doc } = await admin.from("documentos")
    .select("id, cocina_id, ruta_storage, tipo_mime, sha256, subido_en, nombre_original, documento_original_id, envios(periodo_id, encargado_id)")
    .eq("id", documentoId).single<DocumentoProceso>();
  if (!doc) {
    await terminarLectura(admin, lecturaId, { estado: "con_errores", error: "Documento no encontrado" });
    return { documentoId, resultado: "error", motivo: "Documento no encontrado", configuracion: false };
  }

  try {
    // Archivo idéntico a uno anterior: no se gasta una lectura y no se duplica el gasto.
    const { data: previo } = await admin.from("documentos").select("id, nombre_original, subido_en").eq("sha256", doc.sha256).eq("cocina_id", doc.cocina_id)
      .lt("subido_en", doc.subido_en).order("subido_en").limit(1).maybeSingle();
    if (previo) {
      const f = await crearFactura(admin, doc, {
        estado: "posible_duplicado", semaforo: "rojo",
        datos_ocr: { motor: null, duplicado_de: previo.id, avisos: [`Archivo idéntico a “${previo.nombre_original}”; no se leyó para no duplicar el gasto.`] },
      }, []);
      await terminarLectura(admin, lecturaId, { estado: "omitido", error: "Archivo idéntico a otro ya recibido" });
      return { documentoId, resultado: "factura", facturaId: f.id, estado: f.estado };
    }

    const { data: blob, error: eDesc } = await admin.storage.from("documentos").download(doc.ruta_storage);
    if (eDesc || !blob) throw new ErrorLectura("No se pudo descargar el archivo del almacenamiento; se reintentará.", "reintentar");
    const { data: cats } = await admin.from("categorias_gastos").select("id, nombre").eq("activa", true).order("orden");
    const r = await leerDocumento(new Uint8Array(await blob.arrayBuffer()), doc.tipo_mime, (cats ?? []).map((c) => c.nombre));

    const n = normalizarLectura(r.lectura);
    // Clasificación por IA: solo se aceptan nombres de categorías existentes; lo demás queda sin clasificar.
    const clave = (t: string | null | undefined) => (t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
    const idCategoria = (t: string | null | undefined) => (cats ?? []).find((c) => clave(c.nombre) === clave(t))?.id ?? null;
    n.lineas = n.lineas.map((x, i) => ({ ...x, categoria_id: idCategoria(r.lectura.lineas[i]?.categoria) }));
    const categoriaFactura = idCategoria(r.lectura.categoria_principal) ?? categoriaMayor(n.lineas);
    const estado = estadoInicial(r.lectura, n);
    const { lineas, verificaciones, avisos, faltantes, confianza_ocr, ...valores } = n;
    const f = await crearFactura(admin, doc, {
      ...valores, confianza_ocr, estado, semaforo: "amarillo", categoria_id: categoriaFactura,
      datos_ocr: {
        motor: r.modelo, respaldo: r.respaldo, leido_en: new Date().toISOString(), tipo_documento: r.lectura.tipo_documento,
        legible: r.lectura.legible, motivo_ilegible: r.lectura.motivo_ilegible, moneda: r.lectura.moneda.valor,
        otros_cargos: r.lectura.otros_cargos.valor, campos: camposOcr(r.lectura, n), lineas, verificaciones, avisos, faltantes,
        observaciones: r.lectura.observaciones, categoria_ia: r.lectura.categoria_principal,
      },
    }, lineas);

    if (estado === "documento_ilegible") {
      await alerta(admin, doc, f.id, "Documento ilegible", "media", `${f.codigo}: ${r.lectura.motivo_ilegible ?? "No se pudieron leer los datos principales."}`, "Pedir al encargado una foto nueva y completa.");
    } else if (estado === "datos_incompletos") {
      await alerta(admin, doc, f.id, "Datos incompletos", "media", `${f.codigo}: no se leyó ${faltantes.join(", ")}.`, "Completar los datos mirando la foto o pedir una foto nueva.");
    }
    const descuadres = verificaciones.filter((v) => v.resultado === "no_coincide");
    if (descuadres.length) {
      await alerta(admin, doc, f.id, "Montos no cuadran", "media", `${f.codigo}: ${descuadres.map((v) => `${v.regla} (${v.detalle})`).join(" ")}`, "Comparar los montos con la foto antes de aprobar.");
    }
    if (r.lectura.tipo_documento !== "factura_credito_fiscal" && r.lectura.tipo_documento !== "factura_consumo") {
      await alerta(admin, doc, f.id, "Tipo de documento", "baja", `${f.codigo}: el documento parece ser «${r.lectura.tipo_documento.replaceAll("_", " ")}», no una factura con comprobante fiscal.`, "Confirmar si corresponde registrarlo como gasto.");
    }

    await terminarLectura(admin, lecturaId, { estado: estado === "documento_ilegible" ? "ilegible" : "procesado", motor: r.modelo, tokens_entrada: r.tokensEntrada, tokens_salida: r.tokensSalida });
    return { documentoId, resultado: "factura", facturaId: f.id, estado };
  } catch (e) {
    const err = e instanceof ErrorLectura ? e : new ErrorLectura(e instanceof Error ? e.message : String(e), "reintentar");
    await terminarLectura(admin, lecturaId, { estado: "con_errores", error: err.message.slice(0, 500) });
    const { count } = await admin.from("lecturas_ocr").select("id", { count: "exact", head: true }).eq("documento_id", documentoId);
    const agotado = err.tipo === "reintentar" && !usuarioId && (count ?? 0) >= MAX_INTENTOS;
    if (err.tipo === "manual" || agotado) {
      // Pasa a revisión humana con la factura vacía: ningún dato se inventa.
      const { data: existe } = await admin.from("facturas").select("id").eq("documento_id", documentoId).maybeSingle();
      if (!existe) {
        const f = await crearFactura(admin, doc, { estado: "datos_incompletos", semaforo: "amarillo", datos_ocr: { motor: null, avisos: [`Lectura automática no disponible: ${err.message}`] } }, []);
        await alerta(admin, doc, f.id, "Lectura manual requerida", "media", `${f.codigo}: ${err.message}`, "Capturar los datos a mano mirando el documento original.");
      }
    }
    return { documentoId, resultado: "error", motivo: err.message, configuracion: err.tipo === "configuracion" };
  }
}

/** Procesa todos los documentos de un envío y actualiza su estado. */
export async function procesarEnvio(envioId: string) {
  const admin = crearClienteAdmin();
  await admin.from("envios").update({ estado_procesamiento: "procesando" }).eq("id", envioId);
  const { data: docs } = await admin.from("documentos").select("id").eq("envio_id", envioId).order("subido_en");
  const resultados: ResultadoProceso[] = [];
  for (const d of docs ?? []) resultados.push(await procesarDocumento(d.id));
  await actualizarEnvio(admin, envioId);
  return resultados;
}

async function actualizarEnvio(admin: Admin, envioId: string) {
  const { data: docs } = await admin.from("documentos").select("id, facturas(id)").eq("envio_id", envioId);
  const sinFactura = (docs ?? []).filter((d) => !(d.facturas as unknown as { id: string }[] | null)?.length).length;
  await admin.from("envios").update({ estado_procesamiento: sinFactura === 0 && (docs?.length ?? 0) > 0 ? "procesado" : "con_errores" }).eq("id", envioId);
}

/** Lee los documentos que todavía no tienen factura (para el botón manual y la tarea programada). */
export async function procesarPendientes(limite = 10, usuarioId: string | null = null) {
  const admin = crearClienteAdmin();
  const { data, error } = await admin.from("documentos").select("id, envio_id, facturas!left(id)").is("facturas", null).order("subido_en").limit(limite * 3);
  if (error) throw new Error(error.message);
  const resultados: ResultadoProceso[] = [];
  const envios = new Set<string>();
  for (const d of data ?? []) {
    if (resultados.filter((r) => r.resultado !== "omitido").length >= limite) break;
    const r = await procesarDocumento(d.id, usuarioId);
    resultados.push(r);
    envios.add(d.envio_id);
    if (r.resultado === "error" && r.configuracion) break; // sin clave válida no tiene sentido seguir
  }
  for (const e of envios) await actualizarEnvio(admin, e);
  return resultados;
}
