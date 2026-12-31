"use client";

import { useMemo, useState, useTransition } from "react";
import { Copy, Link2, MessageCircle, Pencil, Plus, Search, ShieldOff, UserCheck, UserX, Check } from "lucide-react";
import type { Cocina } from "@/lib/cocinas";
import { fmtFecha, fmtHora } from "@/lib/formato";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import { DialogoConfirmacion } from "@/components/ui/DialogoConfirmacion";
import { cambiarEstadoEncargado, generarEnlace, guardarEncargado, revocarEnlaces } from "@/lib/acciones/encargados";

export type FilaEncargado = {
  id: string; nombre: string; telefono: string | null; whatsapp: string | null; correo: string | null; usuario: string | null;
  cocinaId: string; estado: "pendiente" | "activo" | "inactivo" | "revocado"; registro: string; ultimaActividad: string | null;
  enlaceVigenteHasta: string | null; enlaceSinRevocar: boolean; enviosTotales: number; enviosSemana: number;
};

const ESTADO: Record<FilaEncargado["estado"], string> = {
  activo: "bg-verde-50 text-verde-600", pendiente: "bg-ambar-50 text-ambar-600", inactivo: "bg-fondo text-suave", revocado: "bg-rojo-50 text-rojo-600",
};

type Enlace = { url: string; expira: string; whatsapp: string; nombre: string };
type Confirmacion = { titulo: string; mensaje: string; peligro?: boolean; accion: () => Promise<{ ok: boolean; error?: string }> };

export function TablaEncargados({ filas, cocinas, puedeGestionar }: { filas: FilaEncargado[]; cocinas: Cocina[]; puedeGestionar: boolean }) {
  const [q, setQ] = useState("");
  const [cocina, setCocina] = useState("todas");
  const [editando, setEditando] = useState<FilaEncargado | "nuevo" | null>(null);
  const [enlace, setEnlace] = useState<Enlace | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [confirmar, setConfirmar] = useState<Confirmacion | null>(null);
  const [mensaje, setMensaje] = useState<{ tipo: "error" | "aviso" | "ok"; texto: string } | null>(null);
  const [pendiente, iniciar] = useTransition();
  const nombreCocina = (id: string) => cocinas.find((c) => c.id === id)?.nombreCorto ?? "—";

  const visibles = useMemo(() => filas.filter((f) =>
    (cocina === "todas" || f.cocinaId === cocina) &&
    (!q || `${f.nombre} ${f.telefono ?? ""} ${f.whatsapp ?? ""} ${f.correo ?? ""} ${f.usuario ?? ""}`.toLowerCase().includes(q.toLowerCase()))), [filas, q, cocina]);

  const ejecutar = (fn: () => Promise<{ ok: boolean; error?: string; aviso?: string }>, exito: string) =>
    iniciar(async () => {
      const r = await fn();
      if (!r.ok) setMensaje({ tipo: "error", texto: r.error ?? "No se pudo completar." });
      else setMensaje({ tipo: r.aviso ? "aviso" : "ok", texto: r.aviso ?? exito });
    });

  const pedirEnlace = (f: FilaEncargado) => iniciar(async () => {
    const r = await generarEnlace(f.id);
    if (!r.ok) setMensaje({ tipo: "error", texto: r.error });
    else { setEnlace(r.datos!); setCopiado(false); }
  });

  const textoWhatsApp = (e: Enlace) =>
    `Hola ${e.nombre.split(" ")[0]}, este es su enlace personal para enviar las facturas de su cocina: ${e.url}\nEs personal e intransferible. Vence el ${new Date(e.expira).toLocaleDateString("es-DO")}.`;

  const campo = "mt-1 h-10 w-full rounded-xl border border-linea bg-panel px-3 text-sm outline-none focus:border-petroleo-400";

  return (
    <div className="space-y-4">
      {mensaje && (
        <div role="status" className={`flex items-start justify-between gap-3 rounded-xl px-4 py-3 text-sm ${mensaje.tipo === "error" ? "bg-rojo-50 text-rojo-600" : mensaje.tipo === "aviso" ? "bg-ambar-50 text-ambar-600" : "bg-verde-50 text-verde-600"}`}>
          <span>{mensaje.texto}</span>
          <button onClick={() => setMensaje(null)} className="text-xs font-semibold underline">Cerrar</button>
        </div>
      )}

      <Tarjeta cuerpoClassName="p-0">
        <div className="flex flex-wrap items-center gap-3 border-b border-linea p-4">
          <label className="flex h-10 min-w-0 flex-1 basis-full items-center sm:basis-0 gap-2 rounded-xl border border-linea bg-fondo px-3 sm:min-w-64">
            <Search className="size-4 text-suave" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, teléfono, correo o usuario" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
          </label>
          <select className="h-10 rounded-xl border border-linea bg-panel px-3 text-sm" value={cocina} onChange={(e) => setCocina(e.target.value)} aria-label="Cocina">
            <option value="todas">Todas las cocinas</option>
            {cocinas.map((c) => <option key={c.id} value={c.id}>{c.nombreCorto}</option>)}
          </select>
          {puedeGestionar && <Boton onClick={() => setEditando("nuevo")}><Plus className="size-4" /> Agregar encargado</Boton>}
        </div>
        <div className="scroll-fino fichas overflow-x-auto">
          <table className="w-full min-w-[1000px] text-left text-sm">
            <thead className="bg-fondo text-[11px] uppercase tracking-[0.12em] text-suave">
              <tr>{["Encargado", "Cocina", "Contacto", "Estado", "Enlace", "Envíos (semana / total)", "Última actividad", ""].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-linea">
              {visibles.map((f) => (
                <tr key={f.id} className="align-top hover:bg-petroleo-50/40">
                  <td data-f="titulo" className="px-4 py-3.5"><p className="font-medium text-tinta">{f.nombre}</p><p className="text-xs text-suave">{f.usuario ? `@${f.usuario}` : "sin usuario"} · registrado {fmtFecha(f.registro)}</p></td>
                  <td data-l="Cocina" className="px-4 py-3.5">{nombreCocina(f.cocinaId)}</td>
                  <td data-l="Contacto" className="px-4 py-3.5 text-xs text-suave"><p>{f.whatsapp ? `WhatsApp ${f.whatsapp}` : "Sin WhatsApp"}</p><p>{f.correo ?? "Sin correo"}</p></td>
                  <td data-l="Estado" className="px-4 py-3.5"><span className={`rounded-full px-2 py-0.5 text-[11.5px] font-medium capitalize ${ESTADO[f.estado]}`}>{f.estado}</span></td>
                  <td data-l="Enlace" className="px-4 py-3.5 text-xs">{f.enlaceVigenteHasta ? <span className="text-verde-600">Vigente hasta {fmtFecha(f.enlaceVigenteHasta)}</span> : <span className="text-suave">Sin enlace vigente</span>}</td>
                  <td data-l="Envíos (semana / total)" className="num px-4 py-3.5"><span className={f.enviosSemana === 0 && f.estado === "activo" ? "font-semibold text-coral-600" : ""}>{f.enviosSemana}</span> / {f.enviosTotales}</td>
                  <td data-l="Última actividad" className="num px-4 py-3.5 text-xs text-suave">{f.ultimaActividad ? `${fmtFecha(f.ultimaActividad)} · ${fmtHora(f.ultimaActividad)}` : "—"}</td>
                  <td data-f="acciones" className="px-4 py-3.5">
                    {puedeGestionar && (
                      <div className="flex justify-end gap-1">
                        <Icono titulo="Generar enlace y enviar por WhatsApp" corto="Enviar enlace" onClick={() => pedirEnlace(f)} disabled={pendiente || f.estado !== "activo"}><Link2 className="size-4" /></Icono>
                        <Icono titulo="Editar" onClick={() => setEditando(f)}><Pencil className="size-4" /></Icono>
                        {f.enlaceSinRevocar && <Icono titulo="Revocar enlaces y cerrar sesión" corto="Revocar" onClick={() => setConfirmar({ titulo: "Revocar enlaces y cerrar sesión", mensaje: `Los enlaces de ${f.nombre} dejarán de funcionar y su teléfono saldrá del portal de inmediato. Para volver a entrar necesitará un enlace nuevo.`, peligro: true, accion: () => revocarEnlaces(f.id) })}><ShieldOff className="size-4" /></Icono>}
                        {f.estado === "activo"
                          ? <Icono titulo="Desactivar" onClick={() => setConfirmar({ titulo: "Desactivar encargado", mensaje: `${f.nombre} no podrá entrar ni enviar documentos. Sus envíos anteriores se conservan.`, peligro: true, accion: () => cambiarEstadoEncargado(f.id, "inactivo") })}><UserX className="size-4" /></Icono>
                          : f.estado !== "pendiente" && <Icono titulo="Activar" onClick={() => setConfirmar({ titulo: "Activar encargado", mensaje: `${f.nombre} podrá volver a entrar con un enlace nuevo.`, accion: () => cambiarEstadoEncargado(f.id, "activo") })}><UserCheck className="size-4" /></Icono>}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {visibles.length === 0 && <tr><td colSpan={8} className="px-4 py-14 text-center text-suave">{filas.length === 0 ? "Aún no hay encargados registrados." : "Ningún encargado coincide con la búsqueda."}</td></tr>}
            </tbody>
          </table>
        </div>
      </Tarjeta>

      {/* Alta / edición */}
      <DialogoConfirmacion
        abierto={editando !== null}
        titulo={editando === "nuevo" ? "Agregar encargado" : "Editar encargado"}
        mensaje="Los campos con * son obligatorios. Los cambios quedan en el registro de actividad."
        textoConfirmar={pendiente ? "Guardando…" : "Guardar"}
        onCancelar={() => setEditando(null)}
        onConfirmar={() => {
          const form = document.getElementById("form-encargado") as HTMLFormElement;
          if (!form.reportValidity()) return;
          const datos = new FormData(form);
          ejecutar(async () => { const r = await guardarEncargado(datos); if (r.ok) setEditando(null); return r; }, "Encargado guardado.");
        }}
      >
        {editando !== null && (
          <form id="form-encargado" key={editando === "nuevo" ? "nuevo" : editando.id} className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => e.preventDefault()}>
            {editando !== "nuevo" && <input type="hidden" name="id" value={editando.id} />}
            <label className="text-xs font-semibold text-noche-700 sm:col-span-2">Nombre completo *<input name="nombre_completo" required defaultValue={editando === "nuevo" ? "" : editando.nombre} className={campo} /></label>
            <label className="text-xs font-semibold text-noche-700 sm:col-span-2">Cocina asignada *
              <select name="cocina_id" required defaultValue={editando === "nuevo" ? "" : editando.cocinaId} className={campo}>
                <option value="" disabled>Seleccione…</option>
                {cocinas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold text-noche-700">WhatsApp<input name="whatsapp" inputMode="tel" placeholder="809 000 0000" defaultValue={editando === "nuevo" ? "" : editando.whatsapp ?? ""} className={campo} /></label>
            <label className="text-xs font-semibold text-noche-700">Teléfono<input name="telefono" inputMode="tel" defaultValue={editando === "nuevo" ? "" : editando.telefono ?? ""} className={campo} /></label>
            <label className="text-xs font-semibold text-noche-700">Correo electrónico<input name="correo" type="email" defaultValue={editando === "nuevo" ? "" : editando.correo ?? ""} className={campo} /></label>
            <label className="text-xs font-semibold text-noche-700">Usuario<input name="usuario" pattern="[a-zA-Z0-9._-]{3,30}" title="3 a 30 letras, números, punto o guion" defaultValue={editando === "nuevo" ? "" : editando.usuario ?? ""} className={campo} /></label>
          </form>
        )}
      </DialogoConfirmacion>

      {/* Enlace generado */}
      <DialogoConfirmacion
        abierto={enlace !== null}
        titulo="Enlace personal generado"
        mensaje={<>Este enlace solo se muestra ahora. Vence el <strong>{enlace && new Date(enlace.expira).toLocaleDateString("es-DO")}</strong>. Si se pierde, genere uno nuevo y revoque el anterior.</>}
        textoConfirmar="Listo"
        onCancelar={() => setEnlace(null)}
        onConfirmar={() => setEnlace(null)}
      >
        {enlace && (
          <div className="space-y-3">
            <code className="block break-all rounded-xl bg-fondo p-3 text-xs text-noche-800">{enlace.url}</code>
            <div className="flex flex-wrap gap-2">
              <Boton variante="secundario" onClick={async () => { await navigator.clipboard.writeText(enlace.url); setCopiado(true); }}>
                {copiado ? <Check className="size-4 text-verde-600" /> : <Copy className="size-4" />} {copiado ? "Copiado" : "Copiar enlace"}
              </Boton>
              {enlace.whatsapp
                ? <a href={`https://wa.me/${enlace.whatsapp}?text=${encodeURIComponent(textoWhatsApp(enlace))}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-[#1f8f4e] px-4 py-2 text-sm font-medium text-white hover:bg-[#18733e]"><MessageCircle className="size-4" /> Enviar por WhatsApp</a>
                : <span className="self-center text-xs text-coral-600">Registre un número de WhatsApp para enviarlo directamente.</span>}
              {"share" in navigator && <Boton variante="fantasma" onClick={() => navigator.share({ title: "Enlace de acceso", text: textoWhatsApp(enlace) }).catch(() => {})}>Compartir</Boton>}
            </div>
            <p className="text-[11px] text-suave">“Enviar por WhatsApp” abre WhatsApp Web o la aplicación con el mensaje listo; usted lo envía.</p>
          </div>
        )}
      </DialogoConfirmacion>

      <DialogoConfirmacion
        abierto={confirmar !== null}
        titulo={confirmar?.titulo ?? ""}
        mensaje={confirmar?.mensaje ?? ""}
        peligro={confirmar?.peligro}
        onCancelar={() => setConfirmar(null)}
        onConfirmar={() => { const c = confirmar!; setConfirmar(null); ejecutar(c.accion, "Cambio guardado."); }}
      />
    </div>
  );
}

function Icono({ titulo, corto, onClick, disabled, children }: { titulo: string; corto?: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button title={titulo} aria-label={titulo} onClick={onClick} disabled={disabled} className="inline-flex items-center justify-center gap-2 rounded-xl px-2.5 text-[13px] font-medium text-noche-700 transition hover:bg-petroleo-50 hover:text-petroleo-700 active:scale-[0.97] disabled:opacity-40">
      {children}<span className="solo-ficha">{corto ?? titulo}</span>
    </button>
  );
}
