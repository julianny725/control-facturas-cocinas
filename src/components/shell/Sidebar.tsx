"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { MENU } from "@/lib/navegacion";
import { ShieldCheck, X } from "lucide-react";

export function Sidebar({ abierto, onCerrar }: { abierto: boolean; onCerrar: () => void }) {
  const ruta = usePathname();
  return (
    <>
      {/* Capa oscura en móvil */}
      <div
        onClick={onCerrar}
        className={clsx(
          "fixed inset-0 z-30 bg-noche-900/50 backdrop-blur-sm transition-opacity lg:hidden",
          abierto ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        aria-hidden
      />
      <aside
        className={clsx(
          "no-print fixed inset-y-0 left-0 z-40 flex w-72 flex-col bg-noche-800 text-white transition-transform lg:translate-x-0",
          abierto ? "translate-x-0" : "-translate-x-full",
        )}
        aria-label="Menú principal"
      >
        <div className="flex items-center gap-3 border-b border-white/10 px-6 py-5">
          <div className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-petroleo-500 to-petroleo-700 ring-1 ring-dorado-500/60">
            <ShieldCheck className="size-5 text-dorado-400" />
          </div>
          <div className="leading-tight">
            <p className="font-display text-[17px] font-semibold tracking-tight">Control Documental</p>
            <p className="text-[11px] uppercase tracking-[0.18em] text-dorado-400">Seis cocinas</p>
          </div>
          <button onClick={onCerrar} className="ml-auto rounded-lg p-1.5 text-white/60 hover:bg-white/10 lg:hidden" aria-label="Cerrar menú">
            <X className="size-5" />
          </button>
        </div>

        <nav className="scroll-fino flex-1 overflow-y-auto px-3 py-4">
          {MENU.map((grupo) => (
            <div key={grupo.titulo} className="mb-5">
              <p className="px-3 pb-2 text-[10.5px] font-semibold uppercase tracking-[0.2em] text-white/40">{grupo.titulo}</p>
              <ul className="space-y-0.5">
                {grupo.items.map((it) => {
                  const activo = it.href === "/" ? ruta === "/" : ruta.startsWith(it.href);
                  const Icono = it.icono;
                  return (
                    <li key={it.href}>
                      <Link
                        href={it.href}
                        onClick={onCerrar}
                        className={clsx(
                          "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] transition-colors",
                          activo ? "bg-petroleo-600/90 font-medium text-white" : "text-white/70 hover:bg-white/5 hover:text-white",
                        )}
                      >
                        {activo && <span className="absolute inset-y-1.5 -left-3 w-1 rounded-r bg-dorado-500" />}
                        <Icono className={clsx("size-[18px] shrink-0", activo ? "text-dorado-400" : "text-white/50 group-hover:text-white/80")} />
                        <span className="truncate">{it.etiqueta}</span>
                        {it.fase && (
                          <span className="ml-auto rounded px-1.5 py-0.5 text-[10px] font-medium text-white/35 ring-1 ring-white/10">F{it.fase}</span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="border-t border-white/10 p-4">
          <div className="flex items-center gap-3 rounded-xl bg-white/5 p-3">
            <div className="grid size-9 place-items-center rounded-full bg-dorado-500 font-semibold text-noche-900">AG</div>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-medium">Administración General</p>
              <p className="text-[11px] text-white/50">Acceso a las seis cocinas</p>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
