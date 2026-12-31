"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";

/** Foto del recibo a pantalla completa. */
export function VisorRecibo({ url, titulo, onCerrar }: { url: string; titulo: string; onCerrar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} aria-label={titulo} onCancel={(e) => { e.preventDefault(); onCerrar(); }} className="m-0 h-dvh max-h-none w-screen max-w-none bg-noche-900/95 p-0 text-white">
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-3 p-3">
          <p className="truncate text-sm">{titulo}</p>
          <button type="button" onClick={onCerrar} className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/10" aria-label="Cerrar"><X className="size-5" /></button>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={titulo} className="min-h-0 flex-1 object-contain" />
      </div>
    </dialog>
  );
}
