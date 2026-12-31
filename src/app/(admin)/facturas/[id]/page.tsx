import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Cargando } from "@/components/sistema/Cargando";
import { RevisionFactura } from "@/components/facturas/RevisionFactura";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { cargarFactura } from "@/lib/datos-facturas";
import { COCINAS } from "@/lib/cocinas";
import { DATOS_DEMO, SUPLIDORES } from "@/lib/demo-data";
import type { DetalleFactura } from "@/lib/tipos-facturas";

export const metadata: Metadata = { title: "Revisión de factura" };

const ESTADO_BD: Record<string, string> = { "Aprobada": "aprobada", "Pendiente de revisión": "pendiente_revision", "RNC no coincide": "rnc_no_coincide", "Fuera del corte": "fuera_del_corte", "Posible duplicado": "posible_duplicado", "Documento ilegible": "documento_ilegible", "Datos incompletos": "datos_incompletos", "Rechazada": "rechazada" };

/** Ficha de demostración armada con los datos ficticios del dashboard (sin imagen ni líneas inventadas). */
function fichaDemo(id: string): DetalleFactura | null {
  const f = DATOS_DEMO.facturas.find((x) => x.id === id);
  if (!f) return null;
  const s = SUPLIDORES.find((x) => x.id === f.suplidorId);
  const c = COCINAS.find((x) => x.id === f.cocinaId);
  const campo = (valor: string | number | null, confianza: number) => ({ valor, confianza });
  return {
    id: f.id, codigo: f.id, estado: ESTADO_BD[f.estado], cocinaId: f.cocinaId, cocinaNombre: c?.nombre ?? "", compra: null,
    encargado: DATOS_DEMO.encargados.find((e) => e.id === f.encargadoId)?.nombre ?? "", deEncargado: true, recibido: f.fechaRecepcion, fueraDePlazo: f.estado === "Fuera del corte",
    documento: { id: "demo", nombre: "Factura de demostración", tipo: "image/jpeg", url: null },
    valores: {
      nombre_proveedor: s?.nombre ?? null, razon_social_proveedor: null, rnc_proveedor: s?.rnc ?? null, razon_social_comprador: c?.nombre ?? null, rnc_comprador: null,
      ncf: f.ncf, numero_factura: null, tipo_comprobante: "Crédito fiscal", fecha_emision: f.fechaEmision.slice(0, 10), fecha_vencimiento: null,
      subtotal: null, descuentos: null, itbis: null, total_ocr: f.totalOCR, categoria_id: null,
    },
    totalAprobado: f.totalAprobado, confianza: 88,
    ocr: {
      motor: "demostración", respaldo: false, leidoEn: null, tipoDocumento: "factura_credito_fiscal", legible: true, motivoIlegible: null, moneda: "DOP", otrosCargos: null,
      campos: { nombre_proveedor: campo(s?.nombre ?? null, 95), rnc_proveedor: campo(s?.rnc ?? null, 92), ncf: campo(f.ncf, 90), total_ocr: campo(f.totalOCR, 94) },
      verificaciones: [{ regla: "Subtotal − descuentos + ITBIS (+ otros) = total", resultado: "sin_datos", detalle: "Faltan subtotal, ITBIS o total." }],
      avisos: [], faltantes: [], observaciones: [], duplicadoDe: null,
    },
    lineas: [], correcciones: [], decisiones: [], lecturas: [], observaciones: [], reemplazaA: null, reemplazadaPor: null, categorias: [], auditoria: null,
    permisos: { corregir: false, revisar: false, aprobar: false, procesar: false, excepcion: false, destino: false }, destino: null, semanaCerrada: false, siguiente: null, porRevisar: 0,
  };
}

async function FichaReal({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const f = await cargarFactura(id);
  if (!f) notFound();
  return <RevisionFactura key={f.id} f={f} demo={false} />;
}

async function FichaDemo({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const f = fichaDemo(id);
  if (!f) notFound();
  return <RevisionFactura f={f} demo />;
}

export default function Factura({ params }: PageProps<"/facturas/[id]">) {
  return (
    <Suspense fallback={<Cargando texto="Abriendo factura…" />}>
      {supabaseConfigurado ? <FichaReal params={params} /> : <FichaDemo params={params} />}
    </Suspense>
  );
}
