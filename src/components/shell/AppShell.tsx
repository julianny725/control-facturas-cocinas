"use client";

import { Suspense, useEffect, useState } from "react";
import clsx from "clsx";
import { FlaskConical } from "lucide-react";
import { Sidebar } from "./Sidebar";
import { BarraMovil } from "./BarraMovil";
import { usePreferencia } from "./preferencias";
import { BusquedaGlobal } from "./BusquedaGlobal";
import { PanelNotificaciones } from "./PanelNotificaciones";
import { useContable } from "./contable";

function Reloj() {
  const [txt, setTxt] = useState("");
  useEffect(() => {
    const f = new Intl.DateTimeFormat("es-DO", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "America/Santo_Domingo" });
    const tick = () => { const t = f.format(new Date()); setTxt(t.charAt(0).toUpperCase() + t.slice(1)); };
    tick();
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, []);
  return <span className="hidden whitespace-nowrap text-xs text-suave xl:block">{txt}</span>;
}

export function AppShell({ children, demo, esContable, pieUsuario }: { children: React.ReactNode; demo: boolean; esContable: Promise<boolean>; pieUsuario: React.ReactNode }) {
  const [menu, setMenu] = useState(false);
  const [ancho, setAncho] = usePreferencia("menu-compacto");
  const contable = useContable(esContable);
  const compacto = ancho === "si";
  return (
    <div className="min-h-screen">
      <Sidebar contable={contable} abierto={menu} compacto={compacto} onCompacto={() => setAncho(compacto ? "" : "si")} onCerrar={() => setMenu(false)} pie={pieUsuario} />
      <div className={clsx("transition-[padding] duration-300 print:pl-0", compacto ? "lg:pl-[76px]" : "lg:pl-64")}>
        {demo && (
          <div className="no-print flex items-center justify-center gap-2 bg-dorado-100 px-4 py-1.5 text-center text-[12px] font-medium text-dorado-600">
            <FlaskConical className="size-3.5 shrink-0" />
            Modo demostración · Las cifras no son reales. Se reemplazan por datos reales al conectar Supabase.
          </div>
        )}
        <header className="no-print sticky top-0 z-20 flex items-center gap-3 bg-fondo/90 px-4 py-3 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="min-w-0 flex-1"><BusquedaGlobal demo={demo} contable={contable} /></div>
          <Reloj />
          {!contable && <PanelNotificaciones demo={demo} />}
        </header>
        <main className="mx-auto max-w-[1500px] px-4 pb-28 pt-3 sm:px-6 lg:px-8 lg:pb-10 lg:pt-4">{children}</main>
      </div>
      <Suspense fallback={null}><BarraMovil contable={contable} onMenu={() => setMenu(true)} /></Suspense>
    </div>
  );
}
