import { DatabaseZap } from "lucide-react";

/** Se muestra cuando la base de datos todavía no tiene la actualización (archivo SQL) que esta pantalla necesita. */
export function FaltaActualizacion({ archivo }: { archivo: string }) {
  return (
    <div className="rounded-2xl border border-dorado-300 bg-panel p-5">
      <div className="flex items-start gap-4">
        <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-petroleo-700 text-dorado-400"><DatabaseZap className="size-5" /></div>
        <div className="text-sm">
          <h2 className="font-display text-lg font-semibold text-noche-800">Falta instalar una actualización de la base de datos</h2>
          <p className="mt-1 max-w-2xl text-suave">
            Abra <code className="font-mono font-semibold text-noche-800">{archivo}</code>, cópielo completo, péguelo en Supabase → SQL Editor y pulse Run.
            Después recargue esta página.
          </p>
        </div>
      </div>
    </div>
  );
}

/** ¿El error indica que falta una tabla, columna o función nueva? */
export const faltaMigracion = (e: unknown) => /does not exist|Could not find|schema cache/i.test(String((e as Error)?.message ?? e));
