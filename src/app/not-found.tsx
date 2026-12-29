import type { Metadata } from "next";
import { NoEncontrado } from "@/components/sistema/NoEncontrado";

export const metadata: Metadata = { title: "Página no encontrada" };

export default function PaginaNoEncontrada() {
  return <main className="px-4 py-10"><NoEncontrado /></main>;
}
