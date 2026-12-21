import clsx from "clsx";

export function Tarjeta({
  titulo, subtitulo, accion, children, className, cuerpoClassName,
}: {
  titulo?: React.ReactNode;
  subtitulo?: React.ReactNode;
  accion?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  cuerpoClassName?: string;
}) {
  return (
    <section className={clsx("rounded-2xl border border-linea bg-white shadow-[0_1px_2px_rgba(12,26,46,0.04)]", className)}>
      {(titulo || accion) && (
        <header className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
          <div>
            {titulo && <h2 className="font-display text-[17px] font-semibold tracking-tight text-noche-800">{titulo}</h2>}
            {subtitulo && <p className="mt-0.5 text-xs text-suave">{subtitulo}</p>}
          </div>
          {accion}
        </header>
      )}
      <div className={clsx("p-5", cuerpoClassName)}>{children}</div>
    </section>
  );
}

export function EncabezadoPagina({ antetitulo, titulo, descripcion, acciones }: { antetitulo?: string; titulo: string; descripcion?: string; acciones?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        {antetitulo && <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-dorado-600">{antetitulo}</p>}
        <h1 className="mt-1 font-display text-[28px] font-semibold leading-tight tracking-tight text-noche-800 sm:text-[34px]">{titulo}</h1>
        {descripcion && <p className="mt-1.5 max-w-2xl text-sm text-suave">{descripcion}</p>}
      </div>
      {acciones && <div className="flex flex-wrap gap-2">{acciones}</div>}
    </div>
  );
}

export function Boton({
  variante = "primario", className, ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variante?: "primario" | "secundario" | "peligro" | "fantasma" }) {
  return (
    <button
      {...props}
      className={clsx(
        "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-petroleo-500 disabled:cursor-not-allowed disabled:opacity-50",
        variante === "primario" && "bg-petroleo-600 text-white shadow-sm hover:bg-petroleo-700",
        variante === "secundario" && "border border-linea bg-white text-noche-700 hover:border-petroleo-200 hover:bg-petroleo-50",
        variante === "peligro" && "bg-rojo-500 text-white hover:bg-rojo-600",
        variante === "fantasma" && "text-petroleo-700 hover:bg-petroleo-50",
        className,
      )}
    />
  );
}
