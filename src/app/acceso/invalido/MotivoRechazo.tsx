"use client";
import { useSearchParams } from "next/navigation";

const MOTIVOS: Record<string, string> = {
  enlace: "El enlace no es válido.",
  revocado: "Este enlace fue revocado por administración.",
  expirado: "Este enlace ya expiró.",
  inactivo: "Su acceso está desactivado.",
  cuenta: "Su cuenta de acceso no está lista.",
};

export function MotivoRechazo() {
  const m = useSearchParams().get("motivo") ?? "enlace";
  return <p className="mt-2 text-sm text-suave">{MOTIVOS[m] ?? MOTIVOS.enlace}</p>;
}
