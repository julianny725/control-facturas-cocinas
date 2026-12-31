import "server-only";
import { createHash } from "node:crypto";
import type { crearClienteServidor } from "@/lib/supabase/server";
import { excelGastos } from "@/lib/reportes/gastos";
import { cargarDatosExpediente, type Alcance, type DatosExpediente } from "./datos";
import { generarPdf, rangoSemana, TIPOS_EXPEDIENTE, type TipoExpediente } from "./pdf";

type Cliente = Awaited<ReturnType<typeof crearClienteServidor>>;
export type TipoGuardado = Exclude<TipoExpediente, "impresion"> | "excel";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Lector de originales desde el almacenamiento privado, con la sesión del usuario. */
export const lectorOriginales = (supabase: Cliente) => async (ruta: string) => {
  const { data, error } = await supabase.storage.from("documentos").download(ruta);
  if (error || !data) return null;
  return new Uint8Array(await data.arrayBuffer());
};

export const ambitoDe = (d: DatosExpediente, cocinaId: string | null) =>
  cocinaId ? d.cocinas.find((c) => c.id === cocinaId)?.nombre ?? "Cocina" : `Consolidado de las ${d.cocinas.filter((c) => !c.esEmpresa).length === 6 ? "seis " : ""}cocinas${d.cocinas.some((c) => c.esEmpresa) ? " y Betaagro" : ""}`;

/** Construye el archivo (PDF o Excel) sin guardarlo. */
export async function construirArchivo(supabase: Cliente, alcance: Alcance, tipo: TipoGuardado | "impresion", usuario: string, extra: { titulo?: string; soloOriginales?: boolean } = {}) {
  const d = await cargarDatosExpediente(supabase, alcance);
  const cocinaId = "cocinaId" in alcance ? alcance.cocinaId : null;
  const generado = new Date().toISOString();
  const ambito = "facturaId" in alcance ? d.cocinas[0]?.nombre ?? "Factura" : ambitoDe(d, cocinaId);
  if (tipo === "excel") {
    const facturas = d.documentos.flatMap((x) => (x.factura ? [x.factura] : []));
    const bytes = await excelGastos({
      cocinas: d.cocinas, facturas, notas: d.notas, generado, usuario,
      filtros: { desde: "0000-01-01", hasta: "9999-12-31", cocinas: cocinaId ? [cocinaId] : [], categoria: "", proveedor: "" },
    });
    return { bytes: new Uint8Array(bytes), paginas: null, facturas: facturas.length, tipoMime: XLSX, extension: "xlsx", datos: d };
  }
  const r = await generarPdf(d, { tipo, ambito, usuario, generado, leerOriginal: lectorOriginales(supabase), ...extra });
  return { bytes: r.bytes, paginas: r.paginas, facturas: r.facturas, tipoMime: "application/pdf", extension: "pdf", datos: d };
}

/** Genera un expediente de una semana, lo guarda en el almacenamiento privado y lo registra (no se puede borrar ni sustituir). */
export async function generarYGuardar(supabase: Cliente, usuario: string, periodoId: string, cocinaId: string | null, tipo: TipoGuardado, alCierre = false) {
  const a = await construirArchivo(supabase, { periodoId, cocinaId }, tipo, usuario);
  const sello = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "");
  const ruta = `${periodoId}/${cocinaId ?? "consolidado"}/${tipo}-${sello}.${a.extension}`;
  const subida = await supabase.storage.from("expedientes").upload(ruta, a.bytes, { contentType: a.tipoMime, upsert: false });
  if (subida.error) {
    const grande = /exceed|too large|maximum/i.test(subida.error.message);
    throw new Error(grande ? `El archivo pesa ${(a.bytes.length / 1048576).toFixed(1)} MB y supera el límite de subida del plan de Supabase.` : `No se pudo guardar el archivo: ${subida.error.message}`);
  }
  const sha256 = createHash("sha256").update(a.bytes).digest("hex");
  const { data, error } = await supabase.from("expedientes").insert({
    periodo_id: periodoId, cocina_id: cocinaId, tipo, ruta_storage: ruta, sha256, tamano_bytes: a.bytes.length, paginas: a.paginas, facturas: a.facturas, al_cierre: alCierre,
  }).select("id").single();
  if (error || !data) throw new Error(`El archivo se guardó pero no se pudo registrar: ${error?.message}`);
  return { id: data.id, ruta, paginas: a.paginas, tamano: a.bytes.length };
}

export const nombreArchivo = (tipo: string, ambito: string, apertura: string, cierre: string, ext: string) =>
  `${(tipo === "excel" ? "Gastos" : TIPOS_EXPEDIENTE[tipo as keyof typeof TIPOS_EXPEDIENTE] ?? "Expediente")} ${ambito} ${rangoSemana(apertura, cierre).replace(/^\S+ /, "").replace(/ al \S+ /, " al ")}`
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w .-]+/g, "").replace(/\s+/g, "_").slice(0, 120) + `.${ext}`;
