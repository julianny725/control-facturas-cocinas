/** Silueta de la pantalla mientras llegan los datos, para que la página no salte al aparecer. */
export function Cargando({ texto = "Cargando…" }: { texto?: string }) {
  const bloque = "rounded-2xl bg-linea/70";
  return (
    <div role="status" aria-live="polite" className="motion-safe:animate-pulse">
      <span className="sr-only">{texto}</span>
      <div aria-hidden className="space-y-6">
        <div className="space-y-3"><div className="h-4 w-32 rounded bg-linea/70" /><div className="h-8 w-64 max-w-full rounded-lg bg-linea/70" /></div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className={`h-28 ${bloque}`} />)}</div>
        <div className={`h-72 ${bloque}`} />
      </div>
    </div>
  );
}
