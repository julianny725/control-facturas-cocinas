"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { INICIO_CONTABLE, rutaDeContable } from "@/lib/contable";

/** ¿La sesión es del contable? La respuesta llega después de pintar el marco; mientras tanto es false. */
export function useContable(esContable: Promise<boolean>) {
  const [si, setSi] = useState(false);
  useEffect(() => {
    let vigente = true;
    esContable.then((v) => { if (vigente) setSi(v); }, () => undefined);
    return () => { vigente = false; };
  }, [esContable]);
  return si;
}

/** El contable empieza en Facturas y solo abre las pantallas de facturas y reportes. */
export function ZonaContable({ children }: { children: React.ReactNode }) {
  const ruta = usePathname();
  const router = useRouter();
  useEffect(() => { if (ruta === "/") router.replace(INICIO_CONTABLE); }, [ruta, router]);
  if (ruta === "/") return null;
  if (rutaDeContable(ruta)) return children;
  return <p className="text-sm text-suave">Esta pantalla no está incluida en el acceso de contable. <Link href={INICIO_CONTABLE} className="font-medium text-petroleo-700 underline">Volver a Facturas</Link></p>;
}
