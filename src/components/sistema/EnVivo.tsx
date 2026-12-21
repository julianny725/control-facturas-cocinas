"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { clienteNavegador } from "@/lib/supabase/navegador";
import { fmtHora } from "@/lib/formato";

type Estado = "conectando" | "en_vivo" | "sin_conexion";

/**
 * Escucha los cambios de la base de datos (Supabase Realtime) y vuelve a cargar los datos de la pantalla
 * sin recargar la página. Solo llegan los cambios que el usuario puede ver según RLS.
 */
export function EnVivo({ tablas, generado }: { tablas: string[]; generado: string }) {
  const router = useRouter();
  const [estado, setEstado] = useState<Estado>("conectando");
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clave = tablas.join(",");

  useEffect(() => {
    const supabase = clienteNavegador();
    let canal = supabase.channel(`en-vivo-${clave}-${Math.random().toString(36).slice(2)}`);
    for (const tabla of clave.split(",")) {
      canal = canal.on("postgres_changes", { event: "*", schema: "public", table: tabla }, () => {
        // Varios cambios seguidos (p. ej. 10 fotos) se agrupan en una sola actualización.
        if (espera.current) clearTimeout(espera.current);
        espera.current = setTimeout(() => router.refresh(), 700);
      });
    }
    canal.subscribe((s: string) => setEstado(s === "SUBSCRIBED" ? "en_vivo" : s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED" ? "sin_conexion" : "conectando"));
    return () => {
      if (espera.current) clearTimeout(espera.current);
      supabase.removeChannel(canal);
    };
  }, [clave, router]);

  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-linea bg-white px-3 py-1.5 text-xs text-noche-700" role="status">
      <span className="relative flex size-2.5">
        {estado === "en_vivo" && <span className="absolute inline-flex size-full animate-ping rounded-full bg-verde-500 opacity-60" />}
        <span className={clsx("relative inline-flex size-2.5 rounded-full", estado === "en_vivo" ? "bg-verde-500" : estado === "conectando" ? "bg-ambar-500" : "bg-rojo-500")} />
      </span>
      {estado === "en_vivo" ? "En vivo" : estado === "conectando" ? "Conectando…" : "Sin conexión en vivo"}
      <span className="text-suave">· actualizado {fmtHora(generado)}</span>
      {estado === "sin_conexion" && <button type="button" className="text-petroleo-700 underline" onClick={() => router.refresh()}>Actualizar</button>}
    </span>
  );
}
