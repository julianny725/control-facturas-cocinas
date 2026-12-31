import { KeyRound, ScanText } from "lucide-react";

/** Aviso cuando falta la clave del servicio de lectura. No se simula ninguna lectura. */
export function ConectarIA() {
  return (
    <div className="rounded-2xl border border-dorado-300 bg-white p-5">
      <div className="flex items-start gap-4">
        <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-petroleo-800 text-dorado-400"><ScanText className="size-5" /></div>
        <div className="text-sm">
          <h2 className="font-display text-lg font-semibold text-noche-800">Falta conectar la lectura automática</h2>
          <p className="mt-1 max-w-2xl text-suave">
            Los documentos se siguen recibiendo y guardando, pero no se leen hasta que se configure la clave de Claude en el servidor.
            Ningún dato se completa a mano por el sistema mientras tanto.
          </p>
          <p className="mt-3 flex flex-wrap items-center gap-2">
            <KeyRound className="size-4 text-petroleo-600" />
            <code className="font-mono text-[13px] font-semibold text-noche-800">ANTHROPIC_API_KEY</code>
            <span className="text-xs text-suave">Anthropic Console → API Keys (secreta, solo servidor)</span>
          </p>
        </div>
      </div>
    </div>
  );
}
