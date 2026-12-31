"use client";

import { useOptimistic, useState, useTransition } from "react";
import clsx from "clsx";
import { anotarCocinaCompra } from "@/lib/acciones/betaagro";
import type { Cocina } from "@/lib/cocinas";

/** Para qué cocina fue una compra de Betaagro. Se guarda al elegir. */
export function ParaCocina({ documentoId, valor, cocinas, puede }: { documentoId: string; valor: string | null; cocinas: Cocina[]; puede: boolean }) {
  const [actual, poner] = useOptimistic(valor);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const elegir = (id: string) => iniciar(async () => {
    setError(null);
    poner(id || null);
    const r = await anotarCocinaCompra(documentoId, id || null).catch(() => ({ ok: false as const, error: "No hay conexión con el servidor. Intente de nuevo." }));
    if (!r.ok) setError(r.error);
  });
  if (!puede) return <p className="text-xs text-suave">{actual ? `Para ${cocinas.find((c) => c.id === actual)?.nombreCorto}` : "Sin cocina anotada"}</p>;
  return (
    <div>
      <select aria-label="Para qué cocina fue" value={actual ?? ""} disabled={ocupado} onChange={(e) => elegir(e.target.value)}
        className={clsx("min-h-11 w-full max-w-64 rounded-xl border bg-panel px-3 text-sm outline-none focus:border-petroleo-400 disabled:opacity-60", actual ? "border-linea text-noche-800" : "border-dorado-400 text-dorado-600")}>
        <option value="">¿Para qué cocina fue?</option>
        {cocinas.filter((c) => !c.esEmpresa).map((c) => <option key={c.id} value={c.id}>Para {c.nombreCorto}</option>)}
      </select>
      {error && <p role="alert" className="mt-1 text-xs text-rojo-600">{error}</p>}
    </div>
  );
}
