"use server";

import { obtenerSesion } from "@/lib/sesion";
import { crearClienteServidor } from "@/lib/supabase/server";
import { ESTADO_DESDE_BD } from "@/lib/cocinas";

export type Encontrado = { id: string; grupo: "Facturas" | "Suplidores"; titulo: string; detalle: string; href: string };
export type AvisoCampana = { id: string; tipo: string; motivo: string; prioridad: "Alta" | "Media" | "Baja"; fecha: string; facturaId: string | null };

async function personal() {
  const s = await obtenerSesion();
  if (!s || s.rol === "encargado_cocina") return null;
  return { supabase: await crearClienteServidor(), contable: s.rol === "contable" };
}

/** Busca facturas (código, NCF, RNC, número o suplidor) y suplidores registrados. Cada quien encuentra solo lo que puede ver. */
export async function buscarTodo(texto: string): Promise<Encontrado[] | null> {
  // Fuera los signos que tienen significado en el filtro de la base.
  const t = String(texto).replace(/[%_*,()"\\:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  if (t.length < 2) return [];
  const quien = await personal();
  if (!quien) return null;
  const { supabase, contable } = quien;
  const digitos = t.replace(/[\s-]/g, "");
  const rnc = /^\d{3,11}$/.test(digitos) ? digitos : t;
  const [f, p] = await Promise.all([
    supabase.from("facturas").select("id, codigo, ncf, nombre_proveedor, estado, total_ocr, total_aprobado, cocinas(nombre)")
      .or(["codigo", "ncf", "numero_factura", "nombre_proveedor", "razon_social_proveedor"].map((c) => `${c}.ilike."%${t}%"`).concat(`rnc_proveedor.ilike."%${rnc}%"`).join(","))
      .order("creado_en", { ascending: false }).limit(8),
    supabase.from("proveedores").select("id, nombre_comercial, rnc").or(`nombre_comercial.ilike."%${t}%",razon_social.ilike."%${t}%",rnc.ilike."%${rnc}%"`).order("nombre_comercial").limit(4),
  ]);
  if (f.error || p.error) { console.error("Búsqueda", f.error?.message ?? p.error?.message); return null; }
  return [
    ...(f.data ?? []).map((x): Encontrado => {
      const total = x.total_aprobado ?? x.total_ocr;
      return {
        id: x.id, grupo: "Facturas", titulo: [x.codigo, x.nombre_proveedor].filter(Boolean).join(" · "),
        detalle: [(x.cocinas as unknown as { nombre: string } | null)?.nombre, x.ncf, total !== null && `RD$${Number(total).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`, ESTADO_DESDE_BD[x.estado]].filter(Boolean).join(" · "),
        href: `/facturas/${x.id}`,
      };
    }),
    // El contable no tiene la pantalla de suplidores; encuentra sus facturas por nombre o RNC.
    ...(contable ? [] : p.data ?? []).map((x): Encontrado => ({ id: x.id, grupo: "Suplidores", titulo: x.nombre_comercial, detalle: x.rnc ? `RNC ${x.rnc}` : "Sin RNC", href: `/suplidores?buscar=${encodeURIComponent(x.rnc ?? x.nombre_comercial)}` })),
  ];
}

/** Alertas nuevas para la campana. Null si no se pudieron consultar. */
export async function alertasNuevas(): Promise<{ total: number; lista: AvisoCampana[] } | null> {
  const quien = await personal();
  if (!quien || quien.contable) return null;
  const { supabase } = quien;
  const { data, count, error } = await supabase.from("alertas").select("id, tipo, motivo, prioridad, creado_en, factura_id, documentos(facturas(id))", { count: "exact" })
    .eq("estado", "nueva").order("creado_en", { ascending: false }).limit(20);
  if (error) { console.error("Campana", error.message); return null; }
  return {
    total: count ?? 0,
    lista: (data ?? []).map((a) => ({
      id: a.id, tipo: a.tipo, motivo: a.motivo, prioridad: a.prioridad === "alta" ? "Alta" : a.prioridad === "baja" ? "Baja" : "Media", fecha: a.creado_en,
      facturaId: a.factura_id ?? facturaDe(a.documentos),
    })),
  };
}

function facturaDe(d: unknown): string | null {
  const f = (d as { facturas: { id: string } | { id: string }[] | null } | null)?.facturas;
  return (Array.isArray(f) ? f[0]?.id : f?.id) ?? null;
}
