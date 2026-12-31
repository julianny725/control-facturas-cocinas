import { Database, KeyRound } from "lucide-react";
import { VARIABLES_REQUERIDAS } from "@/lib/supabase/config";

/** Se muestra en los módulos que necesitan la base de datos mientras no esté configurada. */
export function ConectarSupabase({ modulo }: { modulo: string }) {
  return (
    <div className="rounded-2xl border border-dorado-300 bg-white p-6 sm:p-8">
      <div className="flex items-start gap-4">
        <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-petroleo-800 text-dorado-400"><Database className="size-6" /></div>
        <div>
          <h2 className="font-display text-xl font-semibold text-noche-800">Falta conectar la base de datos</h2>
          <p className="mt-1 max-w-2xl text-sm text-suave">
            El módulo <strong>{modulo}</strong> trabaja con datos reales y necesita Supabase. No se muestran datos inventados ni se simula ninguna operación.
            Para activarlo, el administrador debe crear el proyecto en Supabase, aplicar las migraciones de <code className="rounded bg-fondo px-1">supabase/migrations</code> y definir estas variables:
          </p>
        </div>
      </div>
      <ul className="mt-5 divide-y divide-linea rounded-xl border border-linea">
        {VARIABLES_REQUERIDAS.map((v) => (
          <li key={v.nombre} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
            <KeyRound className="size-4 text-petroleo-600" />
            <code className="font-mono text-[13px] font-semibold text-noche-800">{v.nombre}</code>
            <span className="text-xs text-suave">{v.donde}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
