"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { Archive, Bell, Building2, Landmark, LayoutDashboard, Menu, ScanText, Wallet } from "lucide-react";
import { rutaActiva } from "./Sidebar";

const ACCESOS = [
  { href: "/", etiqueta: "Tablero", icono: LayoutDashboard },
  { href: "/facturas", etiqueta: "Facturas", icono: ScanText },
  { href: "/alertas", etiqueta: "Alertas", icono: Bell },
  { href: "/cocinas", etiqueta: "Cocinas", icono: Building2 },
];

const ACCESOS_CONTABLE = [
  { href: "/facturas", etiqueta: "Facturas", icono: ScanText },
  { href: "/gastos", etiqueta: "Gastos", icono: Wallet },
  { href: "/reporte-606", etiqueta: "606", icono: Landmark },
  { href: "/archivo", etiqueta: "Archivo", icono: Archive },
];

/** Accesos principales al alcance del pulgar, solo en teléfono y tableta. */
export function BarraMovil({ contable, onMenu }: { contable: boolean; onMenu: () => void }) {
  const ruta = usePathname();
  const clase = "flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors";
  return (
    <nav aria-label="Accesos principales" className="no-print fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-linea bg-panel pb-[env(safe-area-inset-bottom)] lg:hidden">
      {(contable ? ACCESOS_CONTABLE : ACCESOS).map(({ href, etiqueta, icono: Icono }) => {
        const activo = rutaActiva(ruta, href);
        return (
          <Link key={href} href={href} aria-current={activo ? "page" : undefined} className={clsx(clase, activo ? "text-petroleo-600" : "text-suave")}>
            <span className={clsx("grid h-7 w-12 place-items-center rounded-full transition-colors", activo && "bg-petroleo-100")}><Icono className="size-5" /></span>
            {etiqueta}
          </Link>
        );
      })}
      <button onClick={onMenu} className={clsx(clase, "text-suave")}>
        <span className="grid h-7 w-12 place-items-center"><Menu className="size-5" /></span>
        Menú
      </button>
    </nav>
  );
}
