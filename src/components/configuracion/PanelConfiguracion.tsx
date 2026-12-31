"use client";

import { useState, useTransition } from "react";
import clsx from "clsx";
import { Building, CalendarClock, KeyRound, Plus, ShieldCheck, Users } from "lucide-react";
import type { Cocina } from "@/lib/cocinas";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import { DialogoConfirmacion } from "@/components/ui/DialogoConfirmacion";
import { PERMISOS_CONTABLE } from "@/lib/contable";
import { AccesoContable } from "./AccesoContable";
import {
  actualizarEmpresa, actualizarUsuario, autorizarEmpresa, cambiarPermisoRol, cambiarPermisoUsuario, crearEmpresa, crearUsuario, finalizarAutorizacion, guardarCorte,
} from "@/lib/acciones/configuracion";

type Empresa = { id: string; razon_social: string; nombre_comercial: string | null; rnc: string | null };
type Autorizado = { id: string; cocina_id: string; empresa_id: string; es_excepcion: boolean; justificacion: string | null; vigente_desde: string; vigente_hasta: string | null };
type Rol = { id: string; nombre: string; descripcion: string | null };
type Permiso = { id: string; modulo: string; descripcion: string };
type Usuario = { id: string; nombre_completo: string; correo: string | null; rol_id: string; activo: boolean; ultima_actividad: string | null };
type Ajuste = { usuario_id: string; permiso_id: string; concedido: boolean };

const PESTANAS = [
  { id: "fiscal", t: "Empresas y RNC", i: Building },
  { id: "corte", t: "Corte semanal", i: CalendarClock },
  { id: "usuarios", t: "Usuarios", i: Users },
  { id: "permisos", t: "Roles y permisos", i: ShieldCheck },
] as const;

type Pregunta = { titulo: string; mensaje: React.ReactNode; boton: string; peligro?: boolean; accion: () => Promise<{ ok: boolean; error?: string }>; exito?: string };

const DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const hora12 = (h: string) => { const n = Number(h.slice(0, 2)); return `${n % 12 || 12}:${h.slice(3, 5)} ${n < 12 ? "a." : "p."} m.`; };
const campo = "h-10 w-full rounded-xl border border-linea bg-panel px-3 text-sm outline-none focus:border-petroleo-400 disabled:bg-fondo";

export function PanelConfiguracion(p: {
  cocinas: Cocina[]; empresas: Empresa[]; autorizados: Autorizado[]; corte: Record<string, string>;
  roles: Rol[]; permisos: Permiso[]; rolPermisos: { rol_id: string; permiso_id: string }[]; usuarios: Usuario[]; ajustes: Ajuste[];
  puede: { config: boolean; usuarios: boolean; permisos: boolean }; usuarioActual: string; hoy: string;
}) {
  const [pestana, setPestana] = useState<(typeof PESTANAS)[number]["id"]>("fiscal");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pendiente, iniciar] = useTransition();
  const correr = (fn: () => Promise<{ ok: boolean; error?: string }>, exito = "Cambio guardado.", luego?: () => void) =>
    iniciar(async () => { const r = await fn(); setMsg(r.ok ? { ok: true, t: exito } : { ok: false, t: r.error ?? "Error" }); if (r.ok) luego?.(); });

  // Todo cambio que afecta permisos, empresas o el cierre se confirma antes de guardarse.
  const [confirmar, setConfirmar] = useState<Pregunta | null>(null);
  const hoy = p.hoy;
  const vigentes = p.autorizados.filter((a) => !a.vigente_hasta || a.vigente_hasta >= hoy);
  const empresa = (id: string) => p.empresas.find((e) => e.id === id);

  // Formularios locales
  const [nuevaAut, setNuevaAut] = useState({ cocina: "", empresa: "", excepcion: false, justificacion: "" });
  const [nuevaEmp, setNuevaEmp] = useState({ razon: "", rnc: "" });
  const [corte, setCorte] = useState({ dia_inicio: p.corte.dia_inicio ?? "lunes", hora_inicio: p.corte.hora_inicio ?? "00:00", dia_cierre: p.corte.dia_cierre ?? "domingo", hora_limite: p.corte.hora_limite ?? "23:59" });
  const [nuevoUsuario, setNuevoUsuario] = useState<null | { nombre: string; correo: string; rol: string; clave: string }>(null);
  const [usuarioPermisos, setUsuarioPermisos] = useState<string>("");

  return (
    <div className="space-y-4">
      <div className="scroll-fino flex gap-1 overflow-x-auto rounded-2xl border border-linea bg-panel p-1.5">
        {PESTANAS.map(({ id, t, i: I }) => (
          <button key={id} onClick={() => setPestana(id)} className={clsx("flex items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-medium", pestana === id ? "bg-petroleo-600 text-white" : "text-suave hover:bg-fondo")}>
            <I className={clsx("size-4", pestana === id && "text-dorado-400")} /> {t}
          </button>
        ))}
      </div>

      {msg && (
        <div role="status" className={clsx("flex justify-between gap-3 rounded-xl px-4 py-2.5 text-sm", msg.ok ? "bg-verde-50 text-verde-600" : "bg-rojo-50 text-rojo-600")}>
          {msg.t}<button className="text-xs font-semibold underline" onClick={() => setMsg(null)}>Cerrar</button>
        </div>
      )}

      {pestana === "fiscal" && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Tarjeta titulo="Empresas compradoras" subtitulo="Razón social y RNC de las empresas a las que se emiten las facturas. El RNC del comprador se compara con estas empresas, nunca con el del proveedor.">
            <ul className="space-y-3">
              {p.empresas.map((e) => <FilaEmpresa key={e.id} e={e} habilitado={p.puede.config && !pendiente} onGuardar={(r, n, rnc) => setConfirmar({
                titulo: "Cambiar datos de la empresa", boton: "Guardar cambio",
                mensaje: <>Quedará como <strong>{r}</strong>, RNC <strong>{rnc || "sin registrar"}</strong>. Las facturas nuevas se compararán con estos datos.</>,
                accion: () => actualizarEmpresa(e.id, r, n, rnc),
              })} />)}
            </ul>
            {p.puede.config && (
              <div className="mt-4 grid gap-2 rounded-xl border border-dashed border-linea p-3 sm:grid-cols-[1fr_140px_auto]">
                <input className={campo} placeholder="Razón social de otra empresa del grupo" value={nuevaEmp.razon} onChange={(e) => setNuevaEmp({ ...nuevaEmp, razon: e.target.value })} />
                <input className={campo} placeholder="RNC" inputMode="numeric" value={nuevaEmp.rnc} onChange={(e) => setNuevaEmp({ ...nuevaEmp, rnc: e.target.value })} />
                <Boton disabled={pendiente} onClick={() => correr(() => crearEmpresa(nuevaEmp.razon, nuevaEmp.rnc), "Empresa agregada.", () => setNuevaEmp({ razon: "", rnc: "" }))}><Plus className="size-4" /> Agregar</Boton>
              </div>
            )}
            {p.empresas.some((e) => !e.rnc) && <p className="mt-3 rounded-lg bg-ambar-50 px-3 py-2 text-xs text-ambar-600">Hay empresas sin RNC. Mientras falte, la auditoría no podrá confirmar el RNC del comprador de esa cocina.</p>}
          </Tarjeta>

          <Tarjeta titulo="Entidades autorizadas por cocina" subtitulo="Qué empresas compradoras puede usar cada cocina. Las excepciones requieren justificación.">
            <ul className="divide-y divide-linea">
              {p.cocinas.map((c) => (
                <li key={c.id} className="py-3">
                  <p className="text-sm font-semibold text-noche-800">{c.nombre}</p>
                  <ul className="mt-1.5 space-y-1">
                    {vigentes.filter((a) => a.cocina_id === c.id).map((a) => (
                      <li key={a.id} className="flex items-center justify-between gap-2 text-xs">
                        <span>
                          {empresa(a.empresa_id)?.razon_social} <span className="text-suave">· RNC {empresa(a.empresa_id)?.rnc ?? "sin registrar"}</span>
                          {a.es_excepcion && <span className="ml-1.5 rounded bg-dorado-100 px-1.5 py-0.5 font-medium text-dorado-600" title={a.justificacion ?? ""}>Excepción</span>}
                        </span>
                        {p.puede.config && <button disabled={pendiente} className="text-coral-600 hover:underline" onClick={() => setConfirmar({
                          titulo: "Quitar empresa autorizada", boton: "Quitar", peligro: true, exito: "Autorización finalizada.",
                          mensaje: <><strong>{c.nombreCorto}</strong> ya no podrá recibir facturas a nombre de <strong>{empresa(a.empresa_id)?.razon_social}</strong>. Las nuevas saldrán como «RNC no coincide».</>,
                          accion: () => finalizarAutorizacion(a.id),
                        })}>Quitar</button>}
                      </li>
                    ))}
                    {vigentes.filter((a) => a.cocina_id === c.id).length === 0 && <li className="text-xs text-coral-600">Sin empresas autorizadas.</li>}
                  </ul>
                </li>
              ))}
            </ul>
            {p.puede.config && (
              <div className="mt-3 grid gap-2 rounded-xl border border-dashed border-linea p-3 sm:grid-cols-2">
                <select className={campo} value={nuevaAut.cocina} onChange={(e) => setNuevaAut({ ...nuevaAut, cocina: e.target.value })}><option value="">Cocina…</option>{p.cocinas.map((c) => <option key={c.id} value={c.id}>{c.nombreCorto}</option>)}</select>
                <select className={campo} value={nuevaAut.empresa} onChange={(e) => setNuevaAut({ ...nuevaAut, empresa: e.target.value })}><option value="">Empresa…</option>{p.empresas.map((e) => <option key={e.id} value={e.id}>{e.razon_social}</option>)}</select>
                <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={nuevaAut.excepcion} onChange={(e) => setNuevaAut({ ...nuevaAut, excepcion: e.target.checked })} /> Es una excepción justificada</label>
                {nuevaAut.excepcion && <input className={clsx(campo, "sm:col-span-2")} placeholder="Justificación (obligatoria)" value={nuevaAut.justificacion} onChange={(e) => setNuevaAut({ ...nuevaAut, justificacion: e.target.value })} />}
                <Boton className="sm:col-span-2" disabled={pendiente || !nuevaAut.cocina || !nuevaAut.empresa}
                  onClick={() => setConfirmar({
                    titulo: "Autorizar empresa", boton: "Autorizar", exito: "Autorización registrada.",
                    mensaje: <><strong>{p.cocinas.find((c) => c.id === nuevaAut.cocina)?.nombreCorto}</strong> podrá recibir facturas a nombre de <strong>{empresa(nuevaAut.empresa)?.razon_social}</strong>.</>,
                    accion: async () => {
                      const r = await autorizarEmpresa(nuevaAut.cocina, nuevaAut.empresa, nuevaAut.excepcion, nuevaAut.justificacion);
                      if (r.ok) setNuevaAut({ cocina: "", empresa: "", excepcion: false, justificacion: "" });
                      return r;
                    },
                  })}>
                  <KeyRound className="size-4" /> Autorizar
                </Boton>
              </div>
            )}
          </Tarjeta>
        </div>
      )}

      {pestana === "corte" && (
        <Tarjeta titulo="Calendario administrativo" subtitulo="Período de recepción semanal por defecto (hora de República Dominicana). Los períodos ya cerrados no cambian.">
          <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
            <label className="text-xs font-semibold text-noche-700">Día de inicio<select disabled={!p.puede.config} className={clsx(campo, "mt-1")} value={corte.dia_inicio} onChange={(e) => setCorte({ ...corte, dia_inicio: e.target.value })}>{DIAS.map((d) => <option key={d}>{d}</option>)}</select></label>
            <label className="text-xs font-semibold text-noche-700">Hora de apertura<input disabled={!p.puede.config} type="time" className={clsx(campo, "mt-1")} value={corte.hora_inicio} onChange={(e) => setCorte({ ...corte, hora_inicio: e.target.value })} /></label>
            <label className="text-xs font-semibold text-noche-700">Día de cierre<select disabled={!p.puede.config} className={clsx(campo, "mt-1")} value={corte.dia_cierre} onChange={(e) => setCorte({ ...corte, dia_cierre: e.target.value })}>{DIAS.map((d) => <option key={d}>{d}</option>)}</select></label>
            <label className="text-xs font-semibold text-noche-700">Hora límite<input disabled={!p.puede.config} type="time" className={clsx(campo, "mt-1")} value={corte.hora_limite} onChange={(e) => setCorte({ ...corte, hora_limite: e.target.value })} /></label>
          </div>
          {p.puede.config && <Boton className="mt-5" disabled={pendiente} onClick={() => setConfirmar({
            titulo: "Cambiar el cierre semanal", boton: "Cambiar", exito: "Calendario guardado.",
            mensaje: <>La semana irá del <strong>{corte.dia_inicio}</strong> a las {hora12(corte.hora_inicio)} al <strong>{corte.dia_cierre}</strong> a las {hora12(corte.hora_limite)}. Lo que llegue después quedará fuera de plazo.</>,
            accion: () => guardarCorte(corte),
          })}>Guardar calendario</Boton>}
        </Tarjeta>
      )}

      {pestana === "usuarios" && p.puede.usuarios && <AccesoContable instalado={p.roles.some((r) => r.id === "contable")} />}
      {pestana === "usuarios" && (
        <Tarjeta titulo="Usuarios administrativos" subtitulo="Administradores, auditores, asistentes y contables. Los encargados se gestionan en su propio módulo."
          accion={p.puede.usuarios && <Boton onClick={() => setNuevoUsuario({ nombre: "", correo: "", rol: "auditor", clave: "" })}><Plus className="size-4" /> Nuevo usuario</Boton>} cuerpoClassName="p-0 pt-3">
          <div className="scroll-fino overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-fondo text-[11px] uppercase tracking-[0.12em] text-suave"><tr>{["Nombre", "Correo", "Rol", "Estado", ""].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-linea">
                {p.usuarios.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-medium">{u.nombre_completo}{u.id === p.usuarioActual && <span className="ml-1.5 text-xs text-suave">(usted)</span>}</td>
                    <td className="px-4 py-3 text-suave">{u.correo}</td>
                    <td className="px-4 py-3">
                      <select disabled={!p.puede.permisos || pendiente || u.id === p.usuarioActual} className="h-9 rounded-lg border border-linea px-2 text-sm disabled:bg-fondo" value={u.rol_id}
                        onChange={(e) => {
                          const rol = p.roles.find((r) => r.id === e.target.value)!;
                          setConfirmar({ titulo: "Cambiar el rol", boton: "Cambiar rol", exito: "Rol actualizado.", peligro: rol.id === "administrador_general",
                            mensaje: <><strong>{u.nombre_completo}</strong> pasará a ser <strong>{rol.nombre}</strong>{rol.id === "administrador_general" ? " y podrá hacer todo en la plataforma, incluso cambiar permisos." : " y tendrá los permisos de ese rol."}</>,
                            accion: () => actualizarUsuario(u.id, { rol_id: rol.id }) });
                        }}>
                        {p.roles.filter((r) => r.id !== "encargado_cocina").map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}
                      </select>
                    </td>
                    <td className="px-4 py-3"><span className={clsx("rounded-full px-2 py-0.5 text-xs font-medium", u.activo ? "bg-verde-50 text-verde-600" : "bg-fondo text-suave")}>{u.activo ? "Activo" : "Inactivo"}</span></td>
                    <td className="px-4 py-3 text-right">
                      {p.puede.usuarios && u.id !== p.usuarioActual && (
                        <button disabled={pendiente} className="text-xs font-semibold text-petroleo-700 hover:underline" onClick={() => setConfirmar({
                          titulo: u.activo ? "Desactivar usuario" : "Activar usuario", boton: u.activo ? "Desactivar" : "Activar", peligro: u.activo, exito: u.activo ? "Usuario desactivado." : "Usuario activado.",
                          mensaje: <><strong>{u.nombre_completo}</strong> {u.activo ? "ya no podrá entrar a la plataforma. Lo que hizo se conserva." : "podrá entrar otra vez con su correo y contraseña."}</>,
                          accion: () => actualizarUsuario(u.id, { activo: !u.activo }),
                        })}>
                          {u.activo ? "Desactivar" : "Activar"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Tarjeta>
      )}

      {pestana === "permisos" && (
        <div className="space-y-4">
          <Tarjeta titulo="Permisos por rol" subtitulo="Marque qué puede hacer cada perfil. El administrador general conserva todos los permisos." cuerpoClassName="p-0 pt-3">
            <div className="scroll-fino overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-fondo text-[11px] uppercase tracking-[0.1em] text-suave">
                  <tr><th className="px-4 py-3 font-semibold">Permiso</th>{p.roles.map((r) => <th key={r.id} className="px-3 py-3 text-center font-semibold">{r.nombre}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-linea">
                  {p.permisos.map((pm) => (
                    <tr key={pm.id}>
                      <td className="px-4 py-2.5"><p className="font-medium">{pm.descripcion}</p><p className="text-[11px] text-suave">{pm.modulo}</p></td>
                      {p.roles.map((r) => {
                        const tiene = p.rolPermisos.some((x) => x.rol_id === r.id && x.permiso_id === pm.id);
                        return (
                          <td key={r.id} className="px-3 py-2.5 text-center">
                            <input type="checkbox" aria-label={`${pm.descripcion} para ${r.nombre}`} checked={tiene} disabled={!p.puede.permisos || pendiente || r.id === "administrador_general" || (r.id === "contable" && !tiene && !PERMISOS_CONTABLE.includes(pm.id))}
                              onChange={() => setConfirmar({
                                titulo: tiene ? "Quitar permiso" : "Dar permiso", boton: tiene ? "Quitar" : "Dar permiso", peligro: tiene,
                                mensaje: <>Todas las personas con el rol <strong>{r.nombre}</strong> {tiene ? "dejarán de poder" : "podrán"}: <strong>{pm.descripcion}</strong>.</>,
                                accion: () => cambiarPermisoRol(r.id, pm.id, !tiene),
                              })} className="size-4 accent-petroleo-600" />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Tarjeta>

          <Tarjeta titulo="Ajustes individuales" subtitulo="Conceda o retire un permiso a una persona concreta, sin cambiar su rol.">
            <select className={clsx(campo, "max-w-sm")} value={usuarioPermisos} onChange={(e) => setUsuarioPermisos(e.target.value)}>
              <option value="">Seleccione un usuario…</option>
              {p.usuarios.map((u) => <option key={u.id} value={u.id}>{u.nombre_completo}</option>)}
            </select>
            {usuarioPermisos && (
              <ul className="mt-4 grid gap-2 md:grid-cols-2">
                {p.permisos.filter((pm) => p.usuarios.find((u) => u.id === usuarioPermisos)?.rol_id !== "contable" || PERMISOS_CONTABLE.includes(pm.id)).map((pm) => {
                  const a = p.ajustes.find((x) => x.usuario_id === usuarioPermisos && x.permiso_id === pm.id);
                  const v = a ? (a.concedido ? "conceder" : "retirar") : "rol";
                  return (
                    <li key={pm.id} className="flex items-center justify-between gap-3 rounded-xl border border-linea px-3 py-2 text-sm">
                      <span>{pm.descripcion}</span>
                      <select disabled={!p.puede.permisos || pendiente} value={v} className="h-8 rounded-lg border border-linea px-2 text-xs"
                        onChange={(e) => {
                          const nuevo = e.target.value as "rol" | "conceder" | "retirar";
                          setConfirmar({ titulo: "Cambiar permiso de una persona", boton: "Cambiar", peligro: nuevo === "retirar",
                            mensaje: <><strong>{p.usuarios.find((u) => u.id === usuarioPermisos)?.nombre_completo}</strong> · {pm.descripcion}: <strong>{nuevo === "rol" ? "según su rol" : nuevo === "conceder" ? "permitido" : "no permitido"}</strong>.</>,
                            accion: () => cambiarPermisoUsuario(usuarioPermisos, pm.id, nuevo) });
                        }}>
                        <option value="rol">Según su rol</option><option value="conceder">Conceder</option><option value="retirar">Retirar</option>
                      </select>
                    </li>
                  );
                })}
              </ul>
            )}
          </Tarjeta>
        </div>
      )}

      <DialogoConfirmacion
        abierto={confirmar !== null} titulo={confirmar?.titulo ?? ""} mensaje={confirmar?.mensaje} textoConfirmar={confirmar?.boton} peligro={confirmar?.peligro}
        onCancelar={() => setConfirmar(null)}
        onConfirmar={() => { const c = confirmar!; setConfirmar(null); correr(c.accion, c.exito); }}
      />

      <DialogoConfirmacion
        abierto={nuevoUsuario !== null}
        titulo="Nuevo usuario administrativo"
        mensaje="Comparta la contraseña temporal por un medio seguro y pida a la persona que la cambie al entrar."
        textoConfirmar={pendiente ? "Creando…" : "Crear usuario"}
        onCancelar={() => setNuevoUsuario(null)}
        onConfirmar={() => nuevoUsuario && correr(() => crearUsuario(nuevoUsuario.nombre, nuevoUsuario.correo, nuevoUsuario.rol, nuevoUsuario.clave), "Usuario creado.", () => setNuevoUsuario(null))}
      >
        {nuevoUsuario && (
          <div className="grid gap-3">
            <input className={campo} placeholder="Nombre completo" value={nuevoUsuario.nombre} onChange={(e) => setNuevoUsuario({ ...nuevoUsuario, nombre: e.target.value })} />
            <input className={campo} type="email" placeholder="Correo electrónico" value={nuevoUsuario.correo} onChange={(e) => setNuevoUsuario({ ...nuevoUsuario, correo: e.target.value })} />
            <select className={campo} value={nuevoUsuario.rol} onChange={(e) => setNuevoUsuario({ ...nuevoUsuario, rol: e.target.value })}>
              {p.roles.filter((r) => r.id !== "encargado_cocina").map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}
            </select>
            <input className={campo} type="text" autoComplete="new-password" placeholder="Contraseña temporal (mín. 10 caracteres)" value={nuevoUsuario.clave} onChange={(e) => setNuevoUsuario({ ...nuevoUsuario, clave: e.target.value })} />
          </div>
        )}
      </DialogoConfirmacion>
    </div>
  );
}

function FilaEmpresa({ e, habilitado, onGuardar }: { e: Empresa; habilitado: boolean; onGuardar: (razon: string, nombre: string, rnc: string) => void }) {
  const [razon, setRazon] = useState(e.razon_social);
  const [rnc, setRnc] = useState(e.rnc ?? "");
  const cambiado = razon !== e.razon_social || rnc !== (e.rnc ?? "");
  return (
    <li className="grid gap-2 sm:grid-cols-[1fr_140px_auto]">
      <input className={campo} disabled={!habilitado} value={razon} onChange={(x) => setRazon(x.target.value)} aria-label="Razón social" />
      <input className={clsx(campo, !rnc && "border-ambar-500")} disabled={!habilitado} value={rnc} placeholder="RNC" inputMode="numeric" onChange={(x) => setRnc(x.target.value)} aria-label="RNC" />
      <Boton variante="secundario" disabled={!habilitado || !cambiado} onClick={() => onGuardar(razon, e.nombre_comercial ?? "", rnc)}>Guardar</Boton>
    </li>
  );
}
