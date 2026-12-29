/**
 * Resumen semanal para administración: cálculo y textos. Son funciones puras (sin base de datos) para que
 * la vista previa, el correo y WhatsApp digan exactamente lo mismo.
 * Los importes siguen las reglas de gastos-calculo.ts: rechazadas y posibles duplicados no se suman.
 */
import { construirMovimientos, sumar, type FacturaGasto, type NotaGasto } from "@/lib/gastos-calculo";
import { fmtFecha, fmtRD } from "@/lib/formato";
import { htmlCorreo } from "./plantilla-correo";

export type PeriodoResumen = { id: string; apertura: string; cierre: string };
export type EntradaResumen = {
  periodo: PeriodoResumen;
  enCurso: boolean;
  cocinas: { id: string; nombre: string }[];
  facturas: FacturaGasto[];
  notas: NotaGasto[];
  /** Encargados con acceso activo registrados antes del cierre. */
  encargados: { cocinaId: string; nombre: string }[];
  envios: { cocinaId: string; fueraDePlazo: boolean }[];
  /** Fotos recibidas en la semana que todavía no se han podido leer. */
  sinLeer: number;
  alertas: { cocinaId: string | null; prioridad: string; tipo: string; motivo: string; estado: string }[];
};

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const PESO: Record<string, number> = { alta: 0, media: 1, baja: 2 };
/** Meta no acepta saltos de línea, tabulaciones ni varios espacios seguidos dentro de una variable de plantilla. */
const unaLinea = (s: string) => s.replace(/\s+/g, " ").trim();

export function calcularResumen(e: EntradaResumen) {
  const { movs, excluidas } = construirMovimientos(e.facturas, e.notas);
  const cocinas = e.cocinas.map((c) => {
    const s = sumar(movs.filter((m) => m.cocinaId === c.id));
    const envios = e.envios.filter((x) => x.cocinaId === c.id);
    const encargados = e.encargados.filter((x) => x.cocinaId === c.id).map((x) => x.nombre);
    return {
      ...c, aprobado: s.neto, porRevisar: s.pendiente + s.observado, total: s.neto + s.pendiente + s.observado,
      facturas: s.facturas, envios: envios.length, encargados,
      envio: envios.length ? (envios.some((x) => !x.fueraDePlazo) ? "si" as const : "tarde" as const) : encargados.length ? "no" as const : "sin_encargado" as const,
    };
  });
  const suma = (f: (c: (typeof cocinas)[number]) => number) => cocinas.reduce((a, c) => a + f(c), 0);
  const abiertas = e.alertas.filter((a) => a.estado === "nueva" || a.estado === "escalada");
  return {
    periodo: e.periodo, enCurso: e.enCurso, cocinas, sinLeer: e.sinLeer, excluidas: excluidas.length,
    total: suma((c) => c.total), aprobado: suma((c) => c.aprobado), porRevisar: suma((c) => c.porRevisar), facturas: suma((c) => c.facturas),
    noEnviaron: cocinas.filter((c) => c.envio === "no"), tarde: cocinas.filter((c) => c.envio === "tarde"), sinEncargado: cocinas.filter((c) => c.envio === "sin_encargado"),
    alertas: { total: e.alertas.length, abiertas: abiertas.length, altas: abiertas.filter((a) => a.prioridad === "alta").length, lista: [...abiertas].sort((a, b) => (PESO[a.prioridad] ?? 3) - (PESO[b.prioridad] ?? 3)) },
  };
}
export type Resumen = ReturnType<typeof calcularResumen>;

export type MensajeResumen = { asunto: string; html: string; texto: string; whatsapp: string; parametros: string[] };

export function redactarResumen(r: Resumen, urlBase: string): MensajeResumen {
  const semana = `del ${fmtFecha(r.periodo.apertura)} al ${fmtFecha(r.periodo.cierre)}`;
  const asunto = r.enCurso ? `Resumen de esta semana hasta ahora (${semana})` : `Resumen de la semana ${semana}`;
  const nombre = new Map(r.cocinas.map((c) => [c.id, c.nombre]));

  const gasto = `${fmtRD(r.total)} en ${plural(r.facturas, "factura", "facturas")}: ${fmtRD(r.aprobado)} aprobado y ${fmtRD(r.porRevisar)} por revisar`;
  const deCocina = (c: Resumen["cocinas"][number]) => (c.facturas ? `${fmtRD(c.total)}${!c.porRevisar ? "" : c.aprobado ? ` (${fmtRD(c.porRevisar)} por revisar)` : " por revisar"}` : c.envios ? "envió, sin importe leído" : "sin facturas");

  const faltan = r.enCurso ? "Todavía no han enviado" : "No enviaron";
  const sinEnvio = r.noEnviaron.length ? r.noEnviaron.map((c) => c.nombre).join(", ") : r.enCurso ? "ninguna: todas enviaron ya" : "ninguna: todas enviaron";
  const sinEnvioLargo: [string, string][] = [
    ...r.noEnviaron.map((c): [string, string] => [c.nombre, `${r.enCurso ? "Todavía no ha enviado" : "No envió"} · ${c.encargados.join(", ")}`]),
    ...r.tarde.map((c): [string, string] => [c.nombre, "Envió después del cierre"]),
    ...r.sinEncargado.map((c): [string, string] => [c.nombre, "No tiene encargado activo"]),
  ];

  const a = r.alertas;
  const alertas = a.abiertas ? `${plural(a.abiertas, "alerta", "alertas")} sin atender, ${a.altas} de prioridad alta` : "ninguna alerta sin atender";
  const MAX = 8;
  const filasAlertas = a.lista.slice(0, MAX).map((x): [string, string] => [`${(x.cocinaId && nombre.get(x.cocinaId)) || "General"} · ${x.tipo}`, x.motivo]);
  if (a.lista.length > MAX) filasAlertas.push(["Y más", `${plural(a.lista.length - MAX, "alerta", "alertas")} en el centro de alertas`]);

  const notas = [
    ...(r.sinLeer ? [`${plural(r.sinLeer, "foto recibida todavía no se ha leído", "fotos recibidas todavía no se han leído")}: el gasto real puede ser mayor.`] : []),
    ...(r.excluidas ? [`${plural(r.excluidas, "factura rechazada o posible duplicado no se sumó", "facturas rechazadas o posibles duplicados no se sumaron")} al gasto.`] : []),
  ];
  const filasCocinas = r.cocinas.map((c): [string, string] => [c.nombre, deCocina(c)]);
  const url = `${urlBase}/cortes?semana=${r.periodo.id}`;

  const html = htmlCorreo(asunto, [`Gasto: ${gasto}.`, ...notas], [], { texto: "Abrir la semana en la plataforma", url }, [
    { titulo: "Gasto por cocina", filas: filasCocinas },
    { titulo: "Quién no envió", filas: sinEnvioLargo, vacio: "Todas las cocinas enviaron sus facturas." },
    { titulo: `Alertas de la semana: ${alertas}`, filas: filasAlertas },
  ]);
  const lista = (f: [string, string][]) => f.map(([x, y]) => `- ${x}: ${y}`);
  const cuerpo = (negrita: (s: string) => string) => [
    negrita(asunto), "", `${negrita("Gasto:")} ${gasto}`, ...lista(filasCocinas), ...notas, "",
    `${negrita(`${faltan}:`)} ${sinEnvio}`, ...(r.tarde.length ? [`Enviaron tarde: ${r.tarde.map((c) => c.nombre).join(", ")}`] : []), ...(r.sinEncargado.length ? [`Sin encargado activo: ${r.sinEncargado.map((c) => c.nombre).join(", ")}`] : []), "",
    `${negrita("Alertas:")} ${alertas}`,
  ];
  return {
    asunto, html,
    texto: [...cuerpo((s) => s), ...lista(filasAlertas), "", url].join("\n"),
    whatsapp: [...cuerpo((s) => `*${s}*`), "", url].join("\n"),
    // Plantilla de Meta con 5 variables: semana, gasto, detalle por cocina, quién no envió y alertas.
    parametros: [semana, gasto, filasCocinas.map(([x, y]) => `${x} ${y}`).join("; "), sinEnvio, alertas].map(unaLinea),
  };
}

const HORA_RD = 3600000, DIA = 24 * HORA_RD, DESFASE = -4 * HORA_RD;
/** El resumen sale a las 8:00 a. m. (hora RD) siguientes al cierre, no de madrugada. */
export function horaDeEnvio(cierre: string) {
  const local = new Date(cierre).getTime() + DESFASE;
  const ocho = Math.floor(local / DIA) * DIA + 8 * HORA_RD;
  return (ocho > local ? ocho : ocho + DIA) - DESFASE;
}
