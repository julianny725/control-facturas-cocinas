"use client";
import { useSearchParams } from "next/navigation";

const PEDIR = "Pida a administración que le envíe un enlace nuevo por WhatsApp.";
const REABRIR = "Para entrar otra vez, abra el enlace que administración le envió por WhatsApp.";
const MOTIVOS: Record<string, { titulo: string; texto: string; ayuda: string }> = {
  enlace: { titulo: "No se pudo abrir el enlace", texto: "El enlace no es válido o está incompleto.", ayuda: PEDIR },
  revocado: { titulo: "No se pudo abrir el enlace", texto: "Administración anuló este enlace.", ayuda: PEDIR },
  expirado: { titulo: "Este enlace ya venció", texto: "Por seguridad, cada enlace sirve por un tiempo limitado.", ayuda: PEDIR },
  inactivo: { titulo: "Su acceso está desactivado", texto: "Su cuenta de encargado no está activa.", ayuda: "Hable con administración para que la active." },
  cuenta: { titulo: "No se pudo entrar", texto: "Hubo un problema al abrir su cuenta.", ayuda: "Abra el enlace otra vez en unos minutos. Si sigue igual, avise a administración." },
  sesion: { titulo: "Su sesión se cerró", texto: "No perdió nada de lo que ya envió.", ayuda: `${REABRIR} Si no funciona, pida uno nuevo.` },
  salio: { titulo: "Ya salió del portal", texto: "Lo que envió quedó guardado.", ayuda: REABRIR },
};

export function MotivoRechazo() {
  const m = MOTIVOS[useSearchParams().get("motivo") ?? "enlace"] ?? MOTIVOS.enlace;
  return (
    <>
      <h1 className="mt-4 font-display text-2xl font-semibold text-noche-800">{m.titulo}</h1>
      <p className="mt-2 text-sm text-suave">{m.texto}</p>
      <p className="mt-4 text-sm font-medium text-noche-700">{m.ayuda}</p>
    </>
  );
}
