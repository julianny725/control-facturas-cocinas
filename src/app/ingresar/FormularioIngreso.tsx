"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { iniciarSesion, type EstadoIngreso } from "@/lib/acciones/sesion";

export function FormularioIngreso() {
  const volver = useSearchParams().get("volver") ?? "/";
  const [estado, accion, enviando] = useActionState<EstadoIngreso, FormData>(iniciarSesion, {});
  const campo = "mt-1 h-11 w-full rounded-xl border border-linea bg-panel px-3.5 text-sm outline-none focus:border-petroleo-400 focus:ring-2 focus:ring-petroleo-100";
  return (
    <form action={accion} className="space-y-4">
      <input type="hidden" name="volver" value={volver} />
      <label className="block text-sm font-medium text-noche-700">Correo electrónico
        <input name="correo" type="email" autoComplete="email" required className={campo} />
      </label>
      <label className="block text-sm font-medium text-noche-700">Contraseña
        <input name="clave" type="password" autoComplete="current-password" required className={campo} />
      </label>
      {estado.error && <p role="alert" className="rounded-lg bg-rojo-50 px-3 py-2 text-sm text-rojo-600">{estado.error}</p>}
      <button disabled={enviando} className="h-11 w-full rounded-xl bg-petroleo-600 text-sm font-semibold text-white hover:bg-petroleo-700 disabled:opacity-60">
        {enviando ? "Verificando…" : "Ingresar"}
      </button>
      <Link href="/recuperar" className="block text-center text-sm font-medium text-petroleo-700 hover:underline">Olvidé mi contraseña</Link>
    </form>
  );
}
