"use client";

import { useEffect, useState } from "react";
import { Menu, FlaskConical } from "lucide-react";
import { Sidebar } from "./Sidebar";
import { BusquedaGlobal } from "./BusquedaGlobal";
import { PanelNotificaciones } from "./PanelNotificaciones";

function Reloj() {
  const [txt, setTxt] = useState("");
  useEffect(() => {
    const f = new Intl.DateTimeFormat("es-DO", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Santo_Domingo" });
    const tick = () => { const t = f.format(new Date()); setTxt(t.charAt(0).toUpperCase() + t.slice(1)); };
    tick();
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, []);
  return <span className="hidden whitespace-nowrap text-xs text-suave xl:block">{txt}</span>;
}

export function AppShell({ children, demo, pieUsuario }: { children: React.ReactNode; demo: boolean; pieUsuario: React.ReactNode }) {
  const [menu, setMenu] = useState(false);
  return (
    <div className="min-h-screen">
      <Sidebar abierto={menu} onCerrar={() => setMenu(false)} pie={pieUsuario} />
      <div className="lg:pl-72">
        {demo && (
          <div className="no-print flex items-center justify-center gap-2 bg-dorado-100 px-4 py-1.5 text-center text-[12px] font-medium text-dorado-600">
            <FlaskConical className="size-3.5 shrink-0" />
            Modo demostración · Las cifras no son reales. Se reemplazan por datos reales al conectar Supabase.
          </div>
        )}
        <header className="no-print sticky top-0 z-20 flex items-center gap-3 border-b border-linea bg-white/85 px-4 py-3 backdrop-blur-md sm:px-6 lg:px-8">
          <button onClick={() => setMenu(true)} className="grid size-10 place-items-center rounded-xl border border-linea bg-white lg:hidden" aria-label="Abrir menú">
            <Menu className="size-5" />
          </button>
          <div className="min-w-0 flex-1"><BusquedaGlobal demo={demo} /></div>
          <Reloj />
          <PanelNotificaciones demo={demo} />
        </header>
        <main className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
