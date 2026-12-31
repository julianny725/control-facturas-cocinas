"use client";

import Link from "next/link";
import { Suspense } from "react";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { menuDe } from "@/lib/navegacion";
import { ChevronDown, PanelLeftClose, PanelLeftOpen, ShieldCheck, X } from "lucide-react";
import { usePreferencia } from "./preferencias";

/** Se oculta en computadora cuando el menú está reducido a iconos. */
const SOLO_AMPLIO = "lg:group-data-[compacto=true]/menu:hidden";

export const rutaActiva = (ruta: string | null, href: string) =>
  ruta !== null && (href === "/" ? ruta === "/" : ruta === href || ruta.startsWith(`${href}/`));

export function Sidebar({ contable, abierto, compacto, onCompacto, onCerrar, pie }: {
  contable: boolean; abierto: boolean; compacto: boolean; onCompacto: () => void; onCerrar: () => void; pie: React.ReactNode;
}) {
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
        data-compacto={compacto}
        className={clsx(
          "group/menu no-print fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-white/10 bg-lateral text-white transition-[transform,width,visibility] duration-300 lg:visible lg:w-64 lg:translate-x-0 lg:data-[compacto=true]:w-[76px]",
          abierto ? "translate-x-0" : "invisible -translate-x-full",
        )}
        aria-label="Menú principal"
      >
        <div className="flex h-[72px] shrink-0 items-center gap-3 px-[18px]">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-petroleo-500">
            <ShieldCheck className="size-5 text-dorado-300" />
          </div>
          <p className={clsx("whitespace-nowrap font-display text-[17px] font-bold tracking-[-0.02em]", SOLO_AMPLIO)}>Control Documental</p>
          <button onClick={onCerrar} className="ml-auto rounded-lg p-1.5 text-white/60 hover:bg-white/10 lg:hidden" aria-label="Cerrar menú">
            <X className="size-5" />
          </button>
        </div>

        <Suspense fallback={<Navegacion contable={contable} ruta={null} onCerrar={onCerrar} />}>
          <NavegacionActiva contable={contable} onCerrar={onCerrar} />
        </Suspense>

        <div className="space-y-2 border-t border-white/10 p-3">
          <div className={SOLO_AMPLIO}>{pie}</div>
          <button onClick={onCompacto} title={compacto ? "Ampliar menú" : undefined} aria-label={compacto ? "Ampliar menú" : "Reducir menú"}
            className="hidden h-9 w-full items-center gap-3 rounded-lg px-[17px] text-[13px] text-white/60 transition-colors hover:bg-white/5 hover:text-white lg:flex">
            {compacto ? <PanelLeftOpen className="size-[18px] shrink-0" /> : <PanelLeftClose className="size-[18px] shrink-0" />}
            <span className={SOLO_AMPLIO}>Reducir menú</span>
          </button>
        </div>
      </aside>
    </>
  );
}

/** La ruta actual solo se conoce al navegar; mientras tanto el menú se muestra sin resaltar. */
function NavegacionActiva({ contable, onCerrar }: { contable: boolean; onCerrar: () => void }) {
  return <Navegacion contable={contable} ruta={usePathname()} onCerrar={onCerrar} />;
}

function Navegacion({ contable, ruta, onCerrar }: { contable: boolean; ruta: string | null; onCerrar: () => void }) {
  // Títulos de los grupos plegados, separados por "|".
  const [plegados, setPlegados] = usePreferencia("menu-plegados");
  const lista = plegados.split("|").filter(Boolean);
  const alternar = (t: string) => setPlegados((lista.includes(t) ? lista.filter((x) => x !== t) : [...lista, t]).join("|"));
  return (
    <nav className="scroll-fino flex-1 overflow-y-auto overflow-x-hidden px-3 py-2">
      {menuDe(contable).map((grupo) => {
        const plegado = lista.includes(grupo.titulo);
        return (
          <div key={grupo.titulo} className="mb-3 lg:group-data-[compacto=true]/menu:border-b lg:group-data-[compacto=true]/menu:border-white/10 lg:group-data-[compacto=true]/menu:pb-3">
            <button onClick={() => alternar(grupo.titulo)} aria-expanded={!plegado}
              className={clsx("flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-xs font-medium text-white/55 transition-colors hover:text-white", SOLO_AMPLIO)}>
              {grupo.titulo}
              <ChevronDown className={clsx("size-3.5 transition-transform", plegado && "-rotate-90")} />
            </button>
            <ul className="space-y-0.5">
              {grupo.items.map((it) => {
                const activo = rutaActiva(ruta, it.href);
                const Icono = it.icono;
                return (
                  // Un grupo plegado sigue mostrando la pantalla en la que está.
                  <li key={it.href} className={clsx(plegado && !activo && "hidden lg:group-data-[compacto=true]/menu:block")}>
                    <Link
                      href={it.href}
                      onClick={onCerrar}
                      title={it.etiqueta}
                      aria-current={activo ? "page" : undefined}
                      className={clsx(
                        "group flex h-9 items-center gap-3 rounded-lg px-[17px] text-[13.5px] transition-colors",
                        activo ? "bg-petroleo-500 font-semibold text-white" : "text-white/70 hover:bg-white/5 hover:text-white",
                      )}
                    >
                      <Icono className={clsx("size-[18px] shrink-0", activo ? "text-dorado-300" : "text-white/50 group-hover:text-white/80")} />
                      <span className={clsx("truncate", SOLO_AMPLIO)}>{it.etiqueta}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}
