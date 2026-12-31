"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Building2, FileText, CornerDownLeft, Truck } from "lucide-react";
import { menuDe } from "@/lib/navegacion";
import { COCINAS, cocinaPorId } from "@/lib/cocinas";
import { FACTURAS, SUPLIDORES } from "@/lib/demo-data";
import { buscarTodo, type Encontrado } from "@/lib/acciones/buscar";
import { fmtRD } from "@/lib/formato";

type Resultado = { id: string; grupo: string; titulo: string; detalle?: string; href: string; icono: React.ElementType };

/** Búsqueda global por módulo, cocina, suplidor, RNC, NCF o número de factura. Atajo: Ctrl/⌘ + K. */
export function BusquedaGlobal({ demo, contable }: { demo: boolean; contable: boolean }) {
  const [abierta, setAbierta] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setAbierta(true);
      }
      if (e.key === "Escape") setAbierta(false);
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);

  useEffect(() => {
    if (abierta) setTimeout(() => input.current?.focus(), 10);
  }, [abierta]);

  // Datos reales: se consulta al dejar de escribir y se descarta la respuesta de una búsqueda anterior.
  const [hallado, setHallado] = useState<{ q: string; lista: Encontrado[] | null } | null>(null);
  const texto = q.trim();
  useEffect(() => {
    if (demo || texto.length < 2) return;
    let vigente = true;
    const id = setTimeout(async () => {
      const lista = await buscarTodo(texto).catch(() => null);
      if (vigente) setHallado({ q: texto, lista });
    }, 300);
    return () => { vigente = false; clearTimeout(id); };
  }, [texto, demo]);
  const buscando = !demo && texto.length >= 2 && hallado?.q !== texto;
  const fallo = !demo && texto.length >= 2 && hallado?.q === texto && hallado.lista === null;

  const resultados = useMemo<Resultado[]>(() => {
    const t = q.trim().toLowerCase();
    const mods = menuDe(contable).flatMap((g) => g.items).filter((r) => !t || r.etiqueta.toLowerCase().includes(t)).slice(0, t ? 5 : 6)
      .map((r) => ({ id: r.href, grupo: "Pantallas", titulo: r.etiqueta, href: r.href, icono: r.icono }));
    if (!t) return mods;
    if (!demo) return [
      ...(hallado?.q === texto ? hallado.lista ?? [] : []).map((r) => ({ ...r, icono: r.grupo === "Facturas" ? FileText : Truck })),
      ...mods,
    ];
    const cocinas = COCINAS.filter((c) => (c.nombre + c.provincia).toLowerCase().includes(t))
      .map((c) => ({ id: c.id, grupo: "Cocinas", titulo: c.nombre, detalle: c.provincia, href: `/cocinas#${c.id}`, icono: Building2 }));
    const sups = SUPLIDORES.filter((s) => (s.nombre + s.rnc).toLowerCase().includes(t)).slice(0, 4)
      .map((s) => ({ id: s.id, grupo: "Suplidores", titulo: s.nombre, detalle: `RNC ${s.rnc}`, href: "/suplidores", icono: Truck }));
    const facs = t.length >= 3
      ? FACTURAS.filter((f) => f.ncf.toLowerCase().includes(t) || f.id.toLowerCase().includes(t)).slice(-5).reverse()
          .map((f) => ({ id: f.id, grupo: "Facturas", titulo: `${f.id} · ${f.ncf}`, detalle: `${cocinaPorId(f.cocinaId)?.nombreCorto} · ${fmtRD(f.totalOCR)} · ${f.estado}`, href: "/facturas", icono: FileText }))
      : [];
    return [...mods, ...cocinas, ...sups, ...facs];
  }, [q, demo, contable, hallado, texto]);

  const ir = (r: Resultado) => {
    setAbierta(false);
    setQ("");
    router.push(r.href);
  };

  return (
    <>
      <button
        onClick={() => setAbierta(true)}
        className="flex w-full max-w-md items-center gap-2.5 rounded-xl border border-linea bg-panel px-3.5 py-2 text-left text-sm text-suave transition hover:border-petroleo-200 hover:bg-panel"
      >
        <Search className="size-4" />
        <span className="flex-1 truncate">Buscar RNC, NCF, suplidor, cocina…</span>
        <kbd className="hidden rounded-md border border-linea bg-panel px-1.5 py-0.5 text-[10.5px] font-medium sm:block">Ctrl K</kbd>
      </button>

      {abierta && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-noche-900/40 p-4 pt-[12vh] backdrop-blur-sm" onClick={() => setAbierta(false)}>
          <div className="ventana w-full max-w-xl overflow-hidden rounded-2xl bg-panel shadow-2xl ring-1 ring-white/10" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Búsqueda global">
            <div className="flex items-center gap-3 border-b border-linea px-4">
              <Search className="size-5 text-petroleo-600" />
              <input
                ref={input}
                value={q}
                onChange={(e) => { setQ(e.target.value); setSel(0); }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, resultados.length - 1)); }
                  if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
                  if (e.key === "Enter" && resultados[sel]) ir(resultados[sel]);
                }}
                placeholder="Escribe un RNC, NCF, número de factura, suplidor o cocina"
                className="h-14 flex-1 bg-transparent text-[15px] outline-none placeholder:text-suave/70"
              />
              <kbd className="rounded border border-linea px-1.5 py-0.5 text-[10.5px] text-suave">Esc</kbd>
            </div>
            <ul className="scroll-fino max-h-[55vh] overflow-y-auto p-2">
              {buscando && <li role="status" className="px-3 py-3 text-sm text-suave">Buscando…</li>}
              {fallo && <li role="alert" className="px-3 py-3 text-sm text-rojo-600">No se pudo buscar. Revise su conexión e intente de nuevo.</li>}
              {resultados.length === 0 && !buscando && !fallo && <li className="px-3 py-8 text-center text-sm text-suave">Sin resultados para “{q}”.</li>}
              {resultados.map((r, i) => {
                const Icono = r.icono;
                const nuevoGrupo = i === 0 || resultados[i - 1].grupo !== r.grupo;
                return (
                  <li key={r.grupo + r.id}>
                    {nuevoGrupo && <p className="px-3 pb-1 pt-3 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-suave">{r.grupo}</p>}
                    <button
                      onMouseEnter={() => setSel(i)}
                      onClick={() => ir(r)}
                      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left ${i === sel ? "bg-petroleo-50" : ""}`}
                    >
                      <Icono className="size-4 shrink-0 text-petroleo-600" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-tinta">{r.titulo}</span>
                        {r.detalle && <span className="block truncate text-xs text-suave">{r.detalle}</span>}
                      </span>
                      {i === sel && <CornerDownLeft className="size-3.5 text-suave" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
