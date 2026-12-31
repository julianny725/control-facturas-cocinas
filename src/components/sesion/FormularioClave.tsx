"use client";

import { useActionState } from "react";
import { cambiarClave, crearClaveNueva, pedirRecuperacion, type EstadoIngreso } from "@/lib/acciones/sesion";

const ACCIONES = { recuperar: pedirRecuperacion, nueva: crearClaveNueva, cambiar: cambiarClave };
const BOTON = { recuperar: "Enviarme el correo", nueva: "Guardar contraseña", cambiar: "Cambiar contraseña" };

function Campo({ nombre, etiqueta, tipo = "password", completar }: { nombre: string; etiqueta: string; tipo?: string; completar: string }) {
  return (
    <label className="block text-sm font-medium text-noche-700">{etiqueta}
      <input name={nombre} type={tipo} autoComplete={completar} required
        className="mt-1 h-11 w-full rounded-xl border border-linea bg-panel px-3.5 text-sm outline-none focus:border-petroleo-400 focus:ring-2 focus:ring-petroleo-100" />
    </label>
  );
}

export function FormularioClave({ modo }: { modo: keyof typeof ACCIONES }) {
  const [estado, accion, enviando] = useActionState<EstadoIngreso, FormData>(ACCIONES[modo], {});
  return (
    <form action={accion} className="space-y-4">
      {modo === "recuperar" && <Campo nombre="correo" etiqueta="Correo electrónico" tipo="email" completar="email" />}
      {modo === "cambiar" && <Campo nombre="actual" etiqueta="Contraseña actual" completar="current-password" />}
      {modo !== "recuperar" && <>
        <Campo nombre="nueva" etiqueta="Contraseña nueva (mínimo 10 letras o números)" completar="new-password" />
        <Campo nombre="repetida" etiqueta="Repita la contraseña nueva" completar="new-password" />
      </>}
      {estado.error && <p role="alert" className="rounded-lg bg-rojo-50 px-3 py-2 text-sm text-rojo-600">{estado.error}</p>}
      {estado.ok && <p role="status" className="rounded-lg bg-verde-50 px-3 py-2 text-sm text-verde-600">{estado.ok}</p>}
      <button disabled={enviando} className="h-11 w-full rounded-xl bg-petroleo-600 text-sm font-semibold text-white hover:bg-petroleo-700 disabled:opacity-60">{enviando ? "Un momento…" : BOTON[modo]}</button>
    </form>
  );
}
