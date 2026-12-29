import Link from "next/link";
import { SearchX } from "lucide-react";

export function NoEncontrado({ titulo = "No encontramos esta página", texto = "La dirección está mal escrita o ya no existe.", href = "/", enlace = "Ir al inicio" }: { titulo?: string; texto?: string; href?: string; enlace?: string }) {
  return (
    <div className="mx-auto my-10 max-w-md rounded-2xl border border-linea bg-white p-8 text-center">
      <SearchX className="mx-auto size-8 text-petroleo-600" />
      <h1 className="mt-3 font-display text-xl font-semibold text-noche-800">{titulo}</h1>
      <p className="mt-2 text-sm text-suave">{texto}</p>
      <Link href={href} className="mt-5 inline-flex rounded-xl bg-petroleo-600 px-4 py-2 text-sm font-medium text-white hover:bg-petroleo-700">{enlace}</Link>
    </div>
  );
}
