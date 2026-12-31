import "server-only";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { cargarCocinas } from "@/lib/datos";
import { urlBase } from "@/lib/enlaces";
import type { FacturaGasto, NotaGasto } from "@/lib/gastos-calculo";
import { correoConfigurado } from "./correo";
import { whatsappConfigurado } from "./whatsapp";
import { PLANTILLAS, huella, leerAjustes, notificar, porCorreo, porWhatsApp, type AjustesNotificaciones, type EstadoAviso } from "./enviar";
import { calcularResumen, horaDeEnvio, redactarResumen, type MensajeResumen, type PeriodoResumen } from "./resumen-texto";

type Admin = ReturnType<typeof crearClienteAdmin>;
export type CualSemana = "terminada" | "vigente";

const PAGINA = 1000;
async function todas<T>(consulta: (a: number, b: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await consulta(desde, desde + PAGINA - 1);
    if (error) throw new Error(error.message);
    const l = (data ?? []) as T[];
    filas.push(...l);
    if (l.length < PAGINA) return filas;
  }
}

async function buscarPeriodo(admin: Admin, cual: CualSemana): Promise<PeriodoResumen | null> {
  if (cual === "vigente") {
    const { data, error } = await admin.rpc("periodo_actual", {});
    if (error) throw new Error(error.message);
    return data as PeriodoResumen;
  }
  const { data, error } = await admin.from("periodos_semanales").select("id, apertura, cierre").is("cocina_id", null)
    .lte("cierre", new Date().toISOString()).order("cierre", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

type Uno<T> = T | T[] | null;
const vacio = (v: Uno<unknown>) => !v || (Array.isArray(v) && !v.length);

/** Reúne los datos de la semana y redacta el resumen. No envía ni registra nada. */
export async function prepararResumen(admin: Admin, cual: CualSemana): Promise<{ periodo: PeriodoResumen; mensaje: MensajeResumen } | null> {
  const p = await buscarPeriodo(admin, cual);
  if (!p) return null;
  const [cocinas, filas, envios, encargados, documentos, alertas] = await Promise.all([
    cargarCocinas(admin as never),
    todas<{ id: string; codigo: string; cocina_id: string; estado: string; total_ocr: number | null; total_aprobado: number | null }>((a, b) =>
      admin.from("facturas").select("id, codigo, cocina_id, estado, total_ocr, total_aprobado").eq("periodo_id", p.id).order("id").range(a, b)),
    todas<{ cocina_id: string; fuera_de_plazo: boolean }>((a, b) =>
      admin.from("envios").select("cocina_id, fuera_de_plazo").eq("periodo_id", p.id).not("encargado_id", "is", null).gt("cantidad_archivos", 0).order("id").range(a, b)),
    todas<{ cocina_id: string; nombre_completo: string }>((a, b) =>
      admin.from("encargados").select("cocina_id, nombre_completo").eq("estado_acceso", "activo").lte("fecha_registro", p.cierre).order("nombre_completo").order("id").range(a, b)),
    todas<{ id: string; facturas: Uno<{ id: string }> }>((a, b) =>
      admin.from("documentos").select("id, envios!inner(periodo_id), facturas(id)").eq("envios.periodo_id", p.id).order("id").range(a, b)),
    todas<{ cocina_id: string | null; prioridad: string; tipo: string; motivo: string; estado: string }>((a, b) =>
      admin.from("alertas").select("cocina_id, prioridad, tipo, motivo, estado").gte("creado_en", p.apertura).lte("creado_en", p.cierre).order("creado_en").order("id").range(a, b)),
  ]);
  // Notas de crédito aprobadas sobre facturas de esta semana.
  const deLaSemana = new Set(filas.map((f) => f.id));
  const notas = (await todas<{ id: string; factura_original_id: string; cocina_id: string; fecha: string; monto: number; tipo: string; ncf: string | null }>((a, b) =>
    admin.from("notas_credito").select("id, factura_original_id, cocina_id, fecha, monto, tipo, ncf, facturas!inner(periodo_id)").eq("estado", "aprobada").eq("facturas.periodo_id", p.id).order("id").range(a, b)))
    .filter((n) => deLaSemana.has(n.factura_original_id))
    .map((n): NotaGasto => ({ id: n.id, facturaId: n.factura_original_id, cocinaId: n.cocina_id, fecha: n.fecha, monto: Number(n.monto), tipo: n.tipo, ncf: n.ncf }));

  const resumen = calcularResumen({
    periodo: p, enCurso: new Date(p.cierre).getTime() > Date.now(),
    cocinas: cocinas.map((c) => ({ id: c.id, nombre: c.nombreCorto })),
    facturas: filas.map((f): FacturaGasto => ({
      id: f.id, codigo: f.codigo, cocinaId: f.cocina_id, estado: f.estado, proveedor: "", rnc: null, ncf: null, fecha: "", fechaEstimada: false, categoria: null, lineas: [],
      totalOcr: f.total_ocr === null ? null : Number(f.total_ocr), totalAprobado: f.total_aprobado === null ? null : Number(f.total_aprobado),
    })),
    notas,
    encargados: encargados.map((e) => ({ cocinaId: e.cocina_id, nombre: e.nombre_completo })),
    envios: envios.map((e) => ({ cocinaId: e.cocina_id, fueraDePlazo: e.fuera_de_plazo })),
    sinLeer: documentos.filter((d) => vacio(d.facturas)).length,
    alertas: alertas.map((a) => ({ cocinaId: a.cocina_id, prioridad: a.prioridad, tipo: a.tipo, motivo: a.motivo, estado: a.estado })),
  });
  return { periodo: p, mensaje: redactarResumen(resumen, urlBase()) };
}

/** Destinos que pueden recibir ahora. Si falta conectar un canal no se registra nada: se intenta cuando esté listo. */
function destinos(a: AjustesNotificaciones) {
  return {
    correos: correoConfigurado() && a.correo_activo ? a.correo_destinatarios : [],
    telefonos: whatsappConfigurado() && a.whatsapp_activo ? a.whatsapp_administracion : [],
  };
}

/** Un aviso por persona, uno detrás de otro, para no pasar el límite por segundo del servicio de correo. */
async function repartir(admin: Admin, ajustes: AjustesNotificaciones, periodo: PeriodoResumen, m: MensajeResumen, automatico: boolean) {
  const { correos, telefonos } = destinos(ajustes);
  const comun = { plantilla: "resumen_semanal", contenido: { asunto: m.asunto, texto: m.texto }, ...(automatico ? { entidad: "periodo", entidadId: periodo.id } : {}) };
  const estados: EstadoAviso[] = [];
  for (const c of correos) {
    const clave = `resumen-${periodo.id}-${huella(`${c}|${m.html}|${automatico ? "" : Date.now()}`)}`;
    estados.push(await notificar(admin, { ...comun, canal: "correo", destinatario: c, enviar: porCorreo(ajustes, [c], m.asunto, m.html, m.texto, clave) }));
  }
  for (const t of telefonos) {
    estados.push(await notificar(admin, { ...comun, canal: "whatsapp", destinatario: t, enviar: porWhatsApp(admin, ajustes, t, PLANTILLAS.resumen(), m.parametros, m.whatsapp) }));
  }
  return estados;
}

/** Tarea programada: resumen de la última semana terminada, una sola vez por persona, desde las 8:00 a. m. siguientes al cierre. */
export async function enviarResumenSemanal(ahora = Date.now()): Promise<EstadoAviso[]> {
  const admin = crearClienteAdmin();
  const ajustes = await leerAjustes(admin);
  const d = destinos(ajustes);
  if (!ajustes.resumen_semanal || !(d.correos.length + d.telefonos.length)) return [];
  const p = await buscarPeriodo(admin, "terminada");
  if (!p || ahora < horaDeEnvio(p.cierre) || ahora - new Date(p.cierre).getTime() > 7 * 86400000) return [];
  const { data: previos, error } = await admin.from("notificaciones").select("destinatario, estado").eq("plantilla", "resumen_semanal").eq("entidad", "periodo").eq("entidad_id", p.id);
  if (error) throw new Error(error.message);
  const listos = new Set((previos ?? []).filter((n) => ["enviada", "entregada"].includes(n.estado)).map((n) => n.destinatario));
  const faltan = { ...ajustes, correo_destinatarios: d.correos.filter((x) => !listos.has(x)), whatsapp_administracion: d.telefonos.filter((x) => !listos.has(x)) };
  if (!(faltan.correo_destinatarios.length + faltan.whatsapp_administracion.length)) return [];
  const r = await prepararResumen(admin, "terminada");
  return r ? repartir(admin, faltan, r.periodo, r.mensaje, true) : [];
}

/** Envío a mano desde la pantalla. No cuenta como el envío automático de la semana. Devuelve el motivo si no se puede. */
export async function enviarResumenManual(cual: CualSemana): Promise<EstadoAviso[] | string> {
  const admin = crearClienteAdmin();
  const ajustes = await leerAjustes(admin);
  const { correos, telefonos } = destinos(ajustes);
  if (!correos.length && !telefonos.length) return "Todavía no hay a dónde enviarlo: conecte el correo o WhatsApp, actívelo y agregue su dirección o número.";
  const r = await prepararResumen(admin, cual);
  if (!r) return "Todavía no hay ninguna semana terminada.";
  return repartir(admin, ajustes, r.periodo, r.mensaje, false);
}
