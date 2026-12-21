import type { Metadata } from "next";
import { Suspense } from "react";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { Cargando } from "@/components/sistema/Cargando";
import { ConectarIA } from "@/components/sistema/ConectarIA";
import { ListaFacturas } from "@/components/facturas/ListaFacturas";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { cargarFacturas } from "@/lib/datos-facturas";
import { obtenerSesion } from "@/lib/sesion";
import { iaConfigurada } from "@/lib/ocr/procesar";
import { DATOS_DEMO, SUPLIDORES } from "@/lib/demo-data";
import type { FilaFactura } from "@/lib/tipos-facturas";

export const metadata: Metadata = { title: "Facturas y OCR" };

const ESTADO_BD: Record<string, string> = { "Aprobada": "aprobada", "Pendiente de revisión": "pendiente_revision", "RNC no coincide": "rnc_no_coincide", "Fuera del corte": "fuera_del_corte", "Posible duplicado": "posible_duplicado", "Documento ilegible": "documento_ilegible", "Datos incompletos": "datos_incompletos", "Rechazada": "rechazada" };

const FILAS_DEMO: FilaFactura[] = DATOS_DEMO.facturas.map((f, i) => {
  const s = SUPLIDORES.find((x) => x.id === f.suplidorId);
  return {
    id: f.id, codigo: f.id, cocinaId: f.cocinaId, estado: ESTADO_BD[f.estado], proveedor: s?.nombre ?? null, rnc: s?.rnc ?? null, ncf: f.ncf,
    total: f.totalAprobado ?? f.totalOCR, emision: f.fechaEmision.slice(0, 10), recibido: f.fechaRecepcion, confianza: 70 + ((i * 7) % 30),
    encargado: DATOS_DEMO.encargados.find((e) => e.id === f.encargadoId)?.nombre ?? "", categoria: f.categoria,
  };
});

async function FacturasReales() {
  const [{ cocinas, filas, pendientes }, sesion] = await Promise.all([cargarFacturas(), obtenerSesion()]);
  const puede = !!sesion && (sesion.permisos.has("documentos.recibir") || sesion.permisos.has("facturas.revisar"));
  return (
    <>
      {!iaConfigurada() && <ConectarIA />}
      <ListaFacturas filas={filas} pendientes={pendientes} cocinas={cocinas} demo={false} iaLista={iaConfigurada()} puedeProcesar={puede} />
    </>
  );
}

export default function Facturas() {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Documentos" titulo="Facturas y OCR"
        descripcion="Cada documento recibido se lee automáticamente. Los datos quedan para revisión: se comparan con la foto original y se corrigen dejando constancia." />
      {supabaseConfigurado
        ? <Suspense fallback={<Cargando texto="Cargando facturas…" />}><FacturasReales /></Suspense>
        : <ListaFacturas filas={FILAS_DEMO} pendientes={[]} cocinas={DATOS_DEMO.cocinas} demo iaLista={false} puedeProcesar={false} />}
    </div>
  );
}
