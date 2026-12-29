"use client";

import { useEffect, useRef } from "react";
import { AlertTriangle } from "lucide-react";
import { Boton } from "./Tarjeta";

/** Ventana de confirmación accesible, basada en <dialog>. */
export function DialogoConfirmacion({
  abierto, titulo, mensaje, textoConfirmar = "Confirmar", textoCancelar = "Cancelar", peligro, onConfirmar, onCancelar, children,
}: {
  abierto: boolean;
  titulo: string;
  mensaje: React.ReactNode;
  textoConfirmar?: string;
  textoCancelar?: string;
  peligro?: boolean;
  onConfirmar: () => void;
  onCancelar: () => void;
  children?: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
  }, [abierto]);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => { e.preventDefault(); onCancelar(); }}
      className="m-auto w-[min(92vw,440px)] rounded-2xl p-0 shadow-2xl backdrop:bg-noche-900/50 backdrop:backdrop-blur-sm"
    >
      <div className="p-6">
        <div className="flex gap-4">
          <div className={`grid size-11 shrink-0 place-items-center rounded-full ${peligro ? "bg-rojo-50 text-rojo-500" : "bg-dorado-100 text-dorado-600"}`}>
            <AlertTriangle className="size-5" />
          </div>
          <div>
            <h3 className="font-display text-lg font-semibold text-noche-800">{titulo}</h3>
            <div className="mt-1.5 text-sm text-suave">{mensaje}</div>
          </div>
        </div>
        {children && <div className="mt-4">{children}</div>}
        <div className="mt-6 flex justify-end gap-2">
          <Boton variante="secundario" onClick={onCancelar}>{textoCancelar}</Boton>
          <Boton variante={peligro ? "peligro" : "primario"} onClick={onConfirmar}>{textoConfirmar}</Boton>
        </div>
      </div>
    </dialog>
  );
}
