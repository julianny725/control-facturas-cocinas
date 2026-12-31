"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import clsx from "clsx";
import { ChevronDown, ChevronLeft, ChevronRight, Loader2, ShieldCheck, ShieldX } from "lucide-react";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import type { Cocina } from "@/lib/cocinas";
import { fmtFecha, fmtHora, fmtN } from "@/lib/formato";
import { verificarHistorial } from "@/lib/acciones/actividad";
import type { FilaActividad } from "@/lib/datos-actividad";

export const ENTIDADES: Record<string, string> = {
  facturas: "Factura", detalle_facturas: "Línea de factura", aprobaciones: "Decisión sobre factura", envios: "Envío", documentos: "Documento original",
  alertas: "Alerta", encargados: "Encargado", enlaces_acceso: "Enlace de acceso", usuarios: "Usuario", usuario_permisos: "Permiso individual",
  usuario_cocinas: "Cocinas de un usuario", rol_permisos: "Permiso de rol", configuraciones: "Configuración", empresas: "Empresa", rnc_autorizados: "RNC autorizado",
  proveedores: "Suplidor", periodos_semanales: "Período semanal", categorias_gastos: "Categoría de gasto", notas_credito: "Nota de crédito", pagos_factura: "Pago", plazos_pago: "Plazo de suplidor", vencimientos_pago: "Fecha límite de pago", caja_chica: "Fondo de caja chica", movimientos_caja: "Movimiento de caja chica", cocinas: "Cocina",
  observaciones: "Observación",
  datos_606: "Datos del 606",
};
const VERBO: Record<string, string> = { insert: "Creó", update: "Modificó", delete: "Intentó borrar" };
const ROL: Record<string, string> = { administrador_general: "Administrador", auditor: "Auditor", asistente_administrativo: "Asistente", encargado_cocina: "Encargado" };
const RUIDO = new Set(["actualizado_en", "hash", "token_hash"]);
const ESTADOS: Record<string, string> = { pendiente_revision: "pendiente de revisión", rnc_no_coincide: "RNC no coincide", fuera_del_corte: "fuera del corte", posible_duplicado: "posible duplicado", documento_ilegible: "documento ilegible", datos_incompletos: "datos incompletos" };

const valor = (v: unknown): string => {
  if (v === null || v === undefined || v === "") return "vacío";
  if (typeof v === "string") return ESTADOS[v] ?? (v.length > 80 ? v.slice(0, 80) + "…" : v);
  if (typeof v === "boolean") return v ? "sí" : "no";
  const s = JSON.stringify(v);
  return s.length > 80 ? s.slice(0, 80) + "…" : s;
};

function cambios(f: FilaActividad) {
  if (!f.anterior || !f.nuevo) return [];
  return Object.keys(f.nuevo).filter((k) => !RUIDO.has(k) && JSON.stringify(f.anterior![k]) !== JSON.stringify(f.nuevo![k])).map((k) => ({ campo: k, antes: f.anterior![k], despues: f.nuevo![k] }));
}

function identificar(f: FilaActividad) {
  const d = (f.nuevo ?? f.anterior ?? {}) as Record<string, unknown>;
  const v = d.ncf ?? d.nombre_completo ?? d.razon_social ?? d.nombre ?? d.tipo ?? d.descripcion ?? d.clave ?? d.nombre_original;
  return typeof v === "string" ? v : f.entidadId ? `#${f.entidadId.slice(0, 8)}` : "";
}

function resumen(f: FilaActividad) {
  const ent = ENTIDADES[f.entidad] ?? f.entidad;
  const d = (f.nuevo ?? {}) as Record<string, unknown>;
  if (f.entidad === "aprobaciones" && f.accion === "insert") {
    const n = String(d.estado_nuevo);
    return `${n === "aprobada" ? "Aprobó" : n === "rechazada" ? "Rechazó" : `Cambió a “${ESTADOS[n] ?? n}”`} una factura${d.total_aprobado ? ` por RD$${Number(d.total_aprobado).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}` : ""}`;
  }
  if (f.entidad === "envios" && f.accion === "insert") return `Abrió un envío${d.canal === "whatsapp" ? " por WhatsApp" : ""}`;
  if (f.entidad === "documentos" && f.accion === "insert") return `Subió el documento original “${valor(d.nombre_original)}”`;
  const c = cambios(f);
  const estado = c.find((x) => x.campo === "estado" || x.campo === "estado_acceso");
  if (estado) return `${ent} ${identificar(f)}: ${valor(estado.antes)} → ${valor(estado.despues)}`;
  return `${VERBO[f.accion] ?? f.accion} ${ent.toLowerCase()} ${identificar(f)}`.trim();
}

function enlace(f: FilaActividad) {
  const d = (f.nuevo ?? f.anterior ?? {}) as Record<string, unknown>;
  if (f.entidad === "facturas" && f.entidadId) return `/facturas/${f.entidadId}`;
  if ((f.entidad === "aprobaciones" || f.entidad === "detalle_facturas") && typeof d.factura_id === "string") return `/facturas/${d.factura_id}`;
  if (f.entidad === "alertas") return "/alertas";
  if (f.entidad === "encargados") return "/encargados";
  return null;
}

export function PanelActividad({ cocinas, filas, total, usuarios, pagina, porPagina }: {
  cocinas: Cocina[]; filas: FilaActividad[]; total: number; usuarios: { id: string; nombre_completo: string }[]; pagina: number; porPagina: number;
}) {
  const router = useRouter();
  const ruta = usePathname();
  const sp = useSearchParams();
  const [abierta, setAbierta] = useState<number | null>(null);
  const [verif, setVerif] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, iniciar] = useTransition();
  const [navegando, navegar] = useTransition();
  const cocina = (id: string | null) => cocinas.find((c) => c.id === id);
  const paginas = Math.max(1, Math.ceil(total / porPagina));

  const filtrar = (k: string, v: string) => {
    const p = new URLSearchParams(sp.toString());
    if (v) p.set(k, v); else p.delete(k);
    if (k !== "pagina") p.delete("pagina");
    navegar(() => router.push(`${ruta}?${p.toString()}`));
  };
  const verificar = () => iniciar(async () => {
    const r = await verificarHistorial();
    if (!r.ok) return setVerif({ ok: false, texto: r.error });
    setVerif(r.datos.rotaEn === null
      ? { ok: true, texto: `Historial íntegro: se verificaron ${fmtN(r.datos.filas)} operaciones y ninguna fue alterada ni borrada.` }
      : { ok: false, texto: `La cadena se rompe en la operación #${r.datos.rotaEn}: ${r.datos.detalle}` });
  });
  const sel = "rounded-xl border border-linea bg-panel px-3 py-2 text-sm text-noche-800 outline-none focus:border-petroleo-400";

  return (
    <div className="space-y-6">
      <Tarjeta titulo="Integridad del historial" subtitulo="Cada operación guarda una huella encadenada con la anterior: si alguien alterara o borrara una fila, la cadena se rompe.">
        <div className="flex flex-wrap items-center gap-3">
          <Boton type="button" variante="secundario" onClick={verificar} disabled={ocupado}>{ocupado ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}Verificar historial completo</Boton>
          {verif && (
            <p className={clsx("flex items-center gap-2 text-sm", verif.ok ? "text-verde-600" : "text-rojo-600")}>
              {verif.ok ? <ShieldCheck className="size-4" /> : <ShieldX className="size-4" />}{verif.texto}
            </p>
          )}
        </div>
      </Tarjeta>

      <Tarjeta titulo="Operaciones" subtitulo={`${fmtN(total)} registradas con estos filtros · nadie puede borrarlas ni modificarlas`} cuerpoClassName="p-0 pt-3">
        <div className="flex flex-wrap gap-2 px-5 pb-4">
          <select aria-label="Cocina" className={sel} value={sp.get("cocina") ?? ""} onChange={(e) => filtrar("cocina", e.target.value)}>
            <option value="">Todas las cocinas</option>
            {cocinas.map((c) => <option key={c.id} value={c.id}>{c.nombreCorto}</option>)}
          </select>
          <select aria-label="Tipo de registro" className={sel} value={sp.get("entidad") ?? ""} onChange={(e) => filtrar("entidad", e.target.value)}>
            <option value="">Todo tipo de registro</option>
            {Object.entries(ENTIDADES).sort((a, b) => a[1].localeCompare(b[1])).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select aria-label="Quién" className={sel} value={sp.get("actor") ?? ""} onChange={(e) => filtrar("actor", e.target.value)}>
            <option value="">Cualquier persona</option>
            <option value="sistema">Sistema (automático)</option>
            {usuarios.map((u) => <option key={u.id} value={u.id}>{u.nombre_completo}</option>)}
          </select>
          <label className="flex items-center gap-1.5 text-xs text-suave">Desde<input type="date" className={sel} value={sp.get("desde") ?? ""} onChange={(e) => filtrar("desde", e.target.value)} /></label>
          <label className="flex items-center gap-1.5 text-xs text-suave">Hasta<input type="date" className={sel} value={sp.get("hasta") ?? ""} onChange={(e) => filtrar("hasta", e.target.value)} /></label>
          {navegando && <Loader2 className="size-4 animate-spin self-center text-petroleo-600" />}
        </div>
        <div className="fichas overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-wider text-suave">
              <tr className="border-b border-t border-linea">
                <th className="px-5 py-2 font-medium">Fecha y hora</th><th className="px-3 py-2 font-medium">Quién</th><th className="px-3 py-2 font-medium">Qué hizo</th>
                <th className="px-3 py-2 font-medium">Cocina</th><th className="px-5 py-2 font-medium" />
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => {
                const c = cambios(f);
                const abiertaEsta = abierta === f.id;
                const url = enlace(f);
                return (
                  <FilaFragment key={f.id}>
                    <tr className={clsx("border-b border-linea/70 align-top", abiertaEsta && "bg-fondo")}>
                      <td data-l="Fecha y hora" className="whitespace-nowrap px-5 py-2.5 text-xs text-suave">{fmtFecha(f.momento)} · {fmtHora(f.momento)}<span className="block font-mono text-[10px]">#{f.id}</span></td>
                      <td data-l="Quién" className="px-3 py-2.5"><span className="font-medium text-noche-800">{f.actor}</span>{f.actorRol && <span className="block text-[11px] text-suave">{ROL[f.actorRol] ?? f.actorRol}</span>}</td>
                      <td data-l="Qué hizo" data-f="titulo" className="px-3 py-2.5">
                        <p className="text-noche-800">{url ? <Link className="hover:underline" href={url}>{resumen(f)}</Link> : resumen(f)}</p>
                        <p className="text-[11px] text-suave">{ENTIDADES[f.entidad] ?? f.entidad}{f.accion === "update" && c.length ? ` · ${c.length} campo${c.length === 1 ? "" : "s"}` : ""}{f.motivo && <> · Motivo: <span className="text-noche-700">{f.motivo}</span></>}</p>
                      </td>
                      <td data-l="Cocina" className="whitespace-nowrap px-3 py-2.5 text-xs">{cocina(f.cocinaId)?.nombreCorto ?? "General"}</td>
                      <td data-f="acciones" className="px-5 py-2.5 text-right">
                        <button type="button" onClick={() => setAbierta(abiertaEsta ? null : f.id)} aria-expanded={abiertaEsta}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-petroleo-700 hover:bg-petroleo-50">
                          Detalle<ChevronDown className={clsx("size-3.5 transition", abiertaEsta && "rotate-180")} />
                        </button>
                      </td>
                    </tr>
                    {abiertaEsta && (
                      <tr className="border-b border-linea/70 bg-fondo">
                        <td colSpan={5} className="px-5 pb-4">
                          {c.length ? (
                            <table className="w-full max-w-3xl text-xs">
                              <thead className="text-left text-suave"><tr><th className="py-1 pr-3 font-medium">Campo</th><th className="py-1 pr-3 font-medium">Estado anterior</th><th className="py-1 font-medium">Estado nuevo</th></tr></thead>
                              <tbody>{c.map((x) => <tr key={x.campo} className="border-t border-linea"><td className="py-1 pr-3 font-mono">{x.campo}</td><td className="py-1 pr-3 text-rojo-600">{valor(x.antes)}</td><td className="py-1 text-verde-600">{valor(x.despues)}</td></tr>)}</tbody>
                            </table>
                          ) : (
                            <pre className="max-h-64 max-w-3xl overflow-auto rounded-lg bg-panel p-3 font-mono text-[11px] text-noche-700">{JSON.stringify(f.nuevo ?? f.anterior, null, 1)}</pre>
                          )}
                          <p className="mt-2 break-all font-mono text-[10px] text-suave">Huella: {f.hash}</p>
                        </td>
                      </tr>
                    )}
                  </FilaFragment>
                );
              })}
              {!filas.length && <tr><td colSpan={5} className="px-5 py-12 text-center text-suave">No hay operaciones con estos filtros.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between px-5 py-3 text-xs text-suave">
          <span>Página {pagina} de {paginas}</span>
          <div className="flex gap-1">
            <Boton type="button" variante="secundario" className="px-2 py-1" disabled={pagina <= 1 || navegando} onClick={() => filtrar("pagina", String(pagina - 1))} aria-label="Página anterior"><ChevronLeft className="size-4" /></Boton>
            <Boton type="button" variante="secundario" className="px-2 py-1" disabled={pagina >= paginas || navegando} onClick={() => filtrar("pagina", String(pagina + 1))} aria-label="Página siguiente"><ChevronRight className="size-4" /></Boton>
          </div>
        </div>
      </Tarjeta>
    </div>
  );
}

function FilaFragment({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
