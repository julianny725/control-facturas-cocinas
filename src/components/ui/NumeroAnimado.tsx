"use client";

import { useEffect, useRef, useState } from "react";

/** Al cambiar un filtro, la cifra pasa de la anterior a la nueva. La primera vez se muestra directamente. */
export function NumeroAnimado({ valor, formato }: { valor: number; formato: (n: number) => string }) {
  const [visto, setVisto] = useState(valor);
  const actual = useRef(valor);
  useEffect(() => {
    const desde = actual.current;
    if (desde === valor) return;
    const duracion = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 450;
    const inicio = performance.now();
    let id = 0;
    const paso = (t: number) => {
      const p = duracion ? Math.min(1, Math.max(0, (t - inicio) / duracion)) : 1;
      actual.current = p === 1 ? valor : desde + (valor - desde) * (1 - (1 - p) ** 3);
      setVisto(actual.current);
      if (p < 1) id = requestAnimationFrame(paso);
    };
    id = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(id);
  }, [valor]);
  return <>{formato(visto)}</>;
}
