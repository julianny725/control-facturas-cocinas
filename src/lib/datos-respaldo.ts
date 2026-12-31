import "server-only";
import { obtenerSesion } from "./sesion";
import { hoyRD, inicioSemana } from "./periodos";
import { almacenConectado, almacenVercel } from "./respaldo/almacen";
import { idsDeCopias, leerCopia, type Copia } from "./respaldo/hacer";

/** La copia trae todo, de todas las cocinas: solo la administradora general la ve o la descarga. */
export async function puedeRespaldar() {
  return (await obtenerSesion())?.rol === "administrador_general";
}

export type EstadoRespaldo = { conectado: boolean; copias: Copia[]; total: number; alDia: boolean };

export async function cargarRespaldo(): Promise<EstadoRespaldo> {
  if (!almacenConectado()) return { conectado: false, copias: [], total: 0, alDia: false };
  const ids = await idsDeCopias(almacenVercel);
  const copias = (await Promise.all(ids.slice(0, 12).map((id) => leerCopia(almacenVercel, id)))).filter((c) => c !== null);
  return { conectado: true, copias, total: ids.length, alDia: !!ids[0] && ids[0].slice(0, 10) >= hoyRD(inicioSemana(Date.now())) };
}
