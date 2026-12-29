import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FormularioClave } from "@/components/sesion/FormularioClave";
import { Recuadro } from "@/components/sesion/Recuadro";

export const metadata: Metadata = { title: "Recuperar contraseña" };

async function Aviso({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!(await searchParams).error) return null;
  return <p role="alert" className="mb-4 rounded-lg bg-rojo-50 px-3 py-2 text-sm text-rojo-600">El enlace venció, ya se usó o se abrió en otro navegador. Pida otro correo y ábralo en este mismo navegador.</p>;
}

export default function Recuperar({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return (
    <Recuadro titulo="Recuperar contraseña" texto="Escriba el correo con el que entra a la plataforma. Le enviaremos un enlace para crear una contraseña nueva.">
      <Suspense><Aviso searchParams={searchParams} /></Suspense>
      <FormularioClave modo="recuperar" />
      <Link href="/ingresar" className="mt-4 block text-center text-sm font-medium text-petroleo-700 hover:underline">Volver a ingresar</Link>
    </Recuadro>
  );
}
