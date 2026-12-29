import type { Metadata } from "next";
import { Suspense } from "react";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { Cargando } from "@/components/sistema/Cargando";
import { ArchivoDigital, type FilaArchivo } from "@/components/archivo/ArchivoDigital";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { cargarArchivo } from "@/lib/datos-archivo";
import { DATOS_DEMO, SUPLIDORES } from "@/lib/demo-data";

export const metadata: Metadata = { title: "Archivo digital" };

const ESTADO_BD: Record<string, string> = { "Aprobada": "aprobada", "Pendiente de revisión": "pendiente_revision", "RNC no coincide": "rnc_no_coincide", "Fuera del corte": "fuera_del_corte", "Posible duplicado": "posible_duplicado", "Documento ilegible": "documento_ilegible", "Datos incompletos": "datos_incompletos", "Rechazada": "rechazada" };

const FILAS_DEMO: FilaArchivo[] = DATOS_DEMO.facturas.map((f, i) => {
  const s = SUPLIDORES.find((x) => x.id === f.suplidorId);
  return {
    id: f.id, nombre: `IMG_${String(i).padStart(5, "0")}.jpg`, tipo: "image/jpeg", tamano: 1500000 + (i % 7) * 210000, cocinaId: f.cocinaId,
    recibido: f.fechaRecepcion, fueraDePlazo: f.estado === "Fuera del corte", encargado: DATOS_DEMO.encargados.find((e) => e.id === f.encargadoId)?.nombre ?? "", esCorreccion: false,
    factura: { codigo: f.id, estado: ESTADO_BD[f.estado], ncf: f.ncf, rnc: s?.rnc ?? null, suplidor: s?.nombre ?? null, total: f.totalAprobado ?? f.totalOCR, emision: f.fechaEmision.slice(0, 10), categoria: f.categoria },
  };
});

async function ArchivoReal() {
  const { cocinas, filas, extras } = await cargarArchivo();
  return <ArchivoDigital filas={filas} extras={extras} cocinas={cocinas} demo={false} />;
}

export default function Archivo() {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Documentos" titulo="Archivo digital"
        descripcion="Organización automática por año, cocina, mes y semana. Los originales se guardan de forma privada y se abren con enlaces temporales." />
      {supabaseConfigurado
        ? <Suspense fallback={<Cargando texto="Cargando archivo…" />}><ArchivoReal /></Suspense>
        : <ArchivoDigital filas={FILAS_DEMO} extras={[]} cocinas={DATOS_DEMO.cocinas} demo />}
    </div>
  );
}
