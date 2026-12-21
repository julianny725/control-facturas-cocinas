export function Cargando({ texto = "Cargando…" }: { texto?: string }) {
  return (
    <div className="grid min-h-[40vh] place-items-center" role="status" aria-live="polite">
      <div className="flex items-center gap-3 text-sm text-suave">
        <span className="size-5 animate-spin rounded-full border-2 border-petroleo-200 border-t-petroleo-600" />
        {texto}
      </div>
    </div>
  );
}
