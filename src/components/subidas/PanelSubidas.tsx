"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import clsx from "clsx";
import { Camera, ChevronRight, Eye, FileText, FolderOpen, ImageIcon, Loader2, RotateCcw, Upload, X } from "lucide-react";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import { InsigniaEstado } from "@/components/ui/Insignias";
import { ParaCocina } from "@/components/betaagro/ParaCocina";
import { VisorFoto } from "@/components/ui/VisorFoto";
import { ESTADO_DESDE_BD, type Cocina } from "@/lib/cocinas";
import { EXTENSIONES, TAMANO_MAXIMO, fmtTamano, tipoPorNombre } from "@/lib/archivos";
import { fmtFecha, fmtN, fmtRD2 } from "@/lib/formato";
import { clienteNavegador } from "@/lib/supabase/navegador";
import { asignarSubida, descartarSubida, enlaceSubida, prepararSubidas, registrarSubidas, releerSubida } from "@/lib/acciones/subidas";
import { BUCKET_ESPERA, MAXIMO_POR_TANDA, type SubidaDirigida, type SubidaPendiente } from "@/lib/tipos-subidas";

type Item = { id: string; archivo: File; tipo: string; vista?: string; error?: string; fijo?: boolean };
const cuantas = (n: number) => `${fmtN(n)} ${n === 1 ? "factura" : "facturas"}`;

export function PanelSubidas({ cocinas, pendientes, dirigidas, puedeSubir }: { cocinas: Cocina[]; pendientes: SubidaPendiente[]; dirigidas: SubidaDirigida[]; puedeSubir: boolean }) {
  const router = useRouter();
  const leyendo = pendientes.filter((p) => p.estado === "en_cola" || p.estado === "leyendo");
  const porElegir = pendientes.filter((p) => p.estado === "por_asignar" || p.estado === "error");
  const enCurso = leyendo.length + dirigidas.filter((d) => !d.factura).length;

  // Mientras se lee, la pantalla se actualiza sola. Deja de insistir a los 10 minutos.
  useEffect(() => {
    if (!enCurso) return;
    const inicio = Date.now();
    const t = setInterval(() => { if (Date.now() - inicio > 600000) clearInterval(t); else router.refresh(); }, 4000);
    return () => clearInterval(t);
  }, [enCurso, router]);

  return (
    <div className="space-y-6">
      {puedeSubir && <Subir cocinas={cocinas} />}

      {leyendo.length > 0 && (
        <p role="status" className="flex items-center gap-3 rounded-2xl bg-petroleo-50 px-5 py-4 text-sm text-petroleo-800">
          <Loader2 className="size-5 shrink-0 animate-spin" />
          <span>Leyendo {cuantas(leyendo.length)}. Puede salir de esta página: el programa sigue solo.</span>
        </p>
      )}

      {porElegir.length > 0 && (
        <Tarjeta titulo="Necesitan su ayuda" subtitulo="El programa no pudo dirigir estas facturas. Toque la cocina que corresponde." cuerpoClassName="p-0! pt-3!">
          <ul>{porElegir.map((p) => <PorElegir key={p.id} p={p} cocinas={cocinas} puede={puedeSubir} />)}</ul>
        </Tarjeta>
      )}

      <Dirigidas cocinas={cocinas} dirigidas={dirigidas} puede={puedeSubir} />
    </div>
  );
}

function Subir({ cocinas }: { cocinas: Cocina[] }) {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [cocina, setCocina] = useState("");
  const [aviso, setAviso] = useState<{ texto: string; mal?: boolean } | null>(null);
  const [subiendo, setSubiendo] = useState<{ hechos: number; total: number } | null>(null);
  const camara = useRef<HTMLInputElement>(null);
  const archivos = useRef<HTMLInputElement>(null);
  const listos = items.filter((x) => !x.fijo);

  useEffect(() => {
    if (!subiendo) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [subiendo]);

  function agregar(lista: FileList | null) {
    if (!lista?.length) return;
    setAviso(null);
    const nuevos = Array.from(lista).map((archivo): Item => {
      const tipo = tipoPorNombre(archivo.name, archivo.type);
      const error = !tipo ? "Solo se aceptan JPG, PNG y PDF." : archivo.size === 0 ? "El archivo está vacío." : archivo.size > TAMANO_MAXIMO ? `Supera ${fmtTamano(TAMANO_MAXIMO)}.` : undefined;
      return { id: crypto.randomUUID(), archivo, tipo, error, fijo: !!error, vista: tipo.startsWith("image/") ? URL.createObjectURL(archivo) : undefined };
    });
    setItems((xs) => [...xs, ...nuevos]);
  }
  const quitar = (x: Item) => { if (x.vista) URL.revokeObjectURL(x.vista); setItems((xs) => xs.filter((y) => y.id !== x.id)); };

  async function subir() {
    const cola = listos.slice(0, MAXIMO_POR_TANDA);
    if (!cola.length || subiendo) return;
    setAviso(null);
    setSubiendo({ hechos: 0, total: cola.length });
    try {
      const p = await prepararSubidas(cola.map((x) => x.tipo));
      if (!p.ok) { setAviso({ texto: p.error, mal: true }); return; }
      const espacio = clienteNavegador().storage.from(BUCKET_ESPERA);
      const errores = new Map<string, { texto: string; fijo: boolean }>();
      const subidos: { item: Item; id: string; ruta: string }[] = [];
      let i = 0;
      await Promise.all(Array.from({ length: 3 }, async () => {
        while (i < cola.length) {
          const n = i++, item = cola[n], d = p.datos[n];
          const { error } = await espacio.uploadToSignedUrl(d.ruta, d.token, item.archivo, { contentType: item.tipo }).catch((e: Error) => ({ error: e }));
          if (error) { console.error("Subida de", item.archivo.name, error); errores.set(item.id, { texto: "No se pudo subir. Revise su internet e intente de nuevo.", fijo: false }); }
          else subidos.push({ item, id: d.id, ruta: d.ruta });
          setSubiendo((s) => s && { ...s, hechos: s.hechos + 1 });
        }
      }));
      if (subidos.length) {
        const r = await registrarSubidas(subidos.map((x) => ({ id: x.id, ruta: x.ruta, nombre: x.item.archivo.name })), cocina || null);
        for (const x of subidos) {
          const texto = r.ok ? r.datos.find((y) => y.id === x.id)?.error : r.error;
          if (texto) errores.set(x.item.id, { texto, fijo: r.ok });
        }
      }
      const bien = cola.length - errores.size;
      for (const x of cola) if (!errores.has(x.id) && x.vista) URL.revokeObjectURL(x.vista);
      setItems((xs) => xs.flatMap((x) => {
        if (!cola.includes(x)) return [x];
        const e = errores.get(x.id);
        return e ? [{ ...x, error: e.texto, fijo: e.fijo }] : [];
      }));
      setAviso(errores.size ? { texto: `${bien ? `Se recibieron ${bien}. ` : ""}${errores.size === 1 ? "Una no entró" : `${errores.size} no entraron`}: vea el motivo abajo.`, mal: true } : { texto: `${bien === 1 ? "Se recibió la factura" : `Se recibieron ${bien} facturas`}.` });
      router.refresh();
    } catch (e) {
      console.error("Subir facturas", e);
      setAviso({ texto: "Se perdió la conexión. Revise la lista de abajo antes de intentar de nuevo.", mal: true });
      router.refresh();
    } finally { setSubiendo(null); }
  }

  const grande = "flex min-h-14 items-center justify-center gap-2.5 rounded-2xl text-sm font-semibold disabled:opacity-50";
  return (
    <Tarjeta>
      <input ref={camara} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { agregar(e.target.files); e.target.value = ""; }} />
      <input ref={archivos} type="file" accept={EXTENSIONES} multiple hidden onChange={(e) => { agregar(e.target.files); e.target.value = ""; }} />
      <div className="grid gap-3 sm:grid-cols-2" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!subiendo) agregar(e.dataTransfer.files); }}>
        <button type="button" disabled={!!subiendo} onClick={() => archivos.current?.click()} className={clsx(grande, "bg-petroleo-600 text-white hover:bg-petroleo-700")}><FolderOpen className="size-5" /> Elegir fotos o PDF</button>
        <button type="button" disabled={!!subiendo} onClick={() => camara.current?.click()} className={clsx(grande, "border border-linea bg-panel text-noche-700 hover:bg-petroleo-50")}><Camera className="size-5" /> Tomar foto</button>
      </div>
      <p className="mt-3 text-xs text-suave">Una factura por foto o por PDF. Puede elegir varias a la vez.</p>

      {aviso && <p role={aviso.mal ? "alert" : "status"} className={clsx("mt-4 rounded-xl px-4 py-2.5 text-sm", aviso.mal ? "bg-rojo-50 text-rojo-600" : "bg-verde-50 text-verde-600")}>{aviso.texto}</p>}

      {items.length > 0 && (
        <div className="mt-4 space-y-4">
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((x) => (
              <li key={x.id} className="flex items-center gap-3 rounded-xl border border-linea p-2.5">
                <div className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-fondo">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {x.vista ? <img src={x.vista} alt="" className="size-full object-cover" /> : x.tipo === "application/pdf" ? <FileText className="size-5 text-petroleo-600" /> : <ImageIcon className="size-5 text-suave" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-tinta">{x.archivo.name}</p>
                  <p className={clsx("text-xs", x.error ? "text-rojo-600" : "text-suave")}>{x.error ?? fmtTamano(x.archivo.size)}</p>
                </div>
                {!subiendo && <button type="button" onClick={() => quitar(x)} aria-label={`Quitar ${x.archivo.name}`} className="grid size-11 shrink-0 place-items-center rounded-lg text-suave hover:bg-fondo"><X className="size-4" /></button>}
              </li>
            ))}
          </ul>
          {listos.length > 0 && (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <label className="block flex-1 text-xs font-medium text-noche-600">¿Para qué cocina son?
                <select value={cocina} disabled={!!subiendo} onChange={(e) => setCocina(e.target.value)} className="mt-1 w-full rounded-xl border border-linea bg-panel px-3 text-sm text-noche-800 outline-none focus:border-petroleo-400">
                  <option value="">Que el programa lo decida</option>
                  {cocinas.map((c) => <option key={c.id} value={c.id}>{c.esEmpresa ? "Todas son de Betaagro" : `Todas son para ${c.nombreCorto}`}</option>)}
                </select>
              </label>
              <Boton type="button" onClick={subir} disabled={!!subiendo} className="min-h-12 sm:min-w-56">
                {subiendo ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
                {subiendo ? (subiendo.hechos < subiendo.total ? `Subiendo ${subiendo.hechos + 1} de ${subiendo.total}…` : "Comprobando…") : `Subir ${cuantas(Math.min(listos.length, MAXIMO_POR_TANDA))}`}
              </Boton>
            </div>
          )}
          {listos.length > 0 && cocina && !cocinas.find((c) => c.id === cocina)?.esEmpresa && cocinas.some((c) => c.esEmpresa) && <p className="text-xs text-suave">Las que estén a nombre de Betaagro irán a Betaagro, con esta cocina anotada.</p>}
          {listos.length > MAXIMO_POR_TANDA && <p className="text-xs text-suave">Se suben de {MAXIMO_POR_TANDA} en {MAXIMO_POR_TANDA}. Al terminar, toque «Subir» otra vez para las que faltan.</p>}
        </div>
      )}
    </Tarjeta>
  );
}

function PorElegir({ p, cocinas, puede }: { p: SubidaPendiente; cocinas: Cocina[]; puede: boolean }) {
  const [ocupado, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [foto, setFoto] = useState<string | null>(null);
  const [descartar, setDescartar] = useState(false);
  const hacer = (f: () => Promise<{ ok: true } | { ok: false; error: string }>) => iniciar(async () => { setError(null); const r = await f(); if (!r.ok) setError(r.error); });
  const ver = () => iniciar(async () => {
    setError(null);
    const r = await enlaceSubida(p.id);
    if (!r.ok) setError(r.error);
    else if (r.datos.pdf) window.location.assign(r.datos.url);
    else setFoto(r.datos.url);
  });
  const orden = p.sugerida ? [...cocinas].sort((a, b) => Number(b.id === p.sugerida) - Number(a.id === p.sugerida)) : cocinas;
  return (
    <li className="space-y-3 border-t border-linea/70 px-5 py-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-noche-800">{p.suplidor ?? p.nombre}{p.total !== null && <span className="num"> · {fmtRD2(p.total)}</span>}</p>
          {p.categoria && <p className="text-xs text-suave">{p.categoria}</p>}
          <p className="mt-1 text-sm text-ambar-600">{p.motivo}</p>
        </div>
        <button type="button" disabled={ocupado} onClick={ver} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-linea px-3 text-sm font-medium text-petroleo-700 disabled:opacity-50"><Eye className="size-4" /> Ver</button>
      </div>
      {puede && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
            {orden.map((c) => (
              <button key={c.id} type="button" disabled={ocupado} onClick={() => hacer(() => asignarSubida(p.id, c.id))}
                className={clsx("flex min-h-12 items-center justify-center gap-2 rounded-xl border px-2 text-sm font-medium text-noche-800 hover:bg-petroleo-50 disabled:opacity-50", c.id === p.sugerida ? "border-dorado-400 bg-dorado-100" : "border-linea")}>
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: c.color }} />{c.nombreCorto}
              </button>
            ))}
          </div>
          {p.sugerida && <p className="text-xs text-suave">La marcada en dorado es la que parece ser.</p>}
          <div className="flex flex-wrap gap-2">
            {p.estado === "error" && <Boton type="button" variante="secundario" disabled={ocupado} onClick={() => hacer(() => releerSubida(p.id))}><RotateCcw className="size-4" /> Leer otra vez</Boton>}
            {descartar
              ? <><Boton type="button" variante="peligro" disabled={ocupado} onClick={() => hacer(() => descartarSubida(p.id))}>Sí, quitarla</Boton><Boton type="button" variante="fantasma" onClick={() => setDescartar(false)}>Cancelar</Boton></>
              : <Boton type="button" variante="fantasma" disabled={ocupado} onClick={() => setDescartar(true)}>No es una factura: quitar</Boton>}
          </div>
        </>
      )}
      {error && <p role="alert" className="text-sm text-rojo-600">{error}</p>}
      {foto && <VisorFoto url={foto} titulo={p.nombre} onCerrar={() => setFoto(null)} />}
    </li>
  );
}

/** Facturas agrupadas por suplidor, con su categoría y la cocina a la que fueron. */
function Dirigidas({ cocinas, dirigidas, puede }: { cocinas: Cocina[]; dirigidas: SubidaDirigida[]; puede: boolean }) {
  const [cocina, setCocina] = useState("");
  const grupos = useMemo(() => {
    const m = new Map<string, { clave: string; nombre: string; categorias: Set<string>; total: number; filas: SubidaDirigida[] }>();
    for (const d of dirigidas) {
      if (cocina && d.cocinaId !== cocina) continue;
      const f = d.factura;
      const clave = f?.rnc ?? f?.suplidor?.toLowerCase() ?? "";
      const g = m.get(clave) ?? { clave, nombre: f?.suplidor ?? "Suplidor sin leer", categorias: new Set<string>(), total: 0, filas: [] };
      if (f?.categoria) g.categorias.add(f.categoria);
      if (f && f.estado !== "rechazada" && f.estado !== "posible_duplicado" && !f.duplicada) g.total += f.total ?? 0;
      g.filas.push(d);
      m.set(clave, g);
    }
    return [...m.values()].sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre));
  }, [dirigidas, cocina]);

  if (!dirigidas.length) return <p className="rounded-2xl bg-panel p-10 text-center text-sm text-suave">Aquí verá cada factura que suba, con el suplidor y la cocina a la que fue.</p>;
  return (
    <Tarjeta titulo="A dónde fueron" subtitulo="Por suplidor, últimos 60 días. Los totales no cuentan las rechazadas ni las posibles repetidas." cuerpoClassName="p-0! pt-3!"
      accion={<select aria-label="Cocina" value={cocina} onChange={(e) => setCocina(e.target.value)} className="min-h-11 rounded-xl border border-linea bg-panel px-3 text-sm outline-none focus:border-petroleo-400"><option value="">Todas las cocinas</option>{cocinas.map((c) => <option key={c.id} value={c.id}>{c.nombreCorto}</option>)}</select>}>
      {grupos.length === 0 && <p className="px-6 py-10 text-center text-sm text-suave">No hay facturas de esta cocina.</p>}
      {grupos.map((g) => (
        <section key={g.clave} className="border-t border-linea/70 py-3">
          <header className="flex items-start justify-between gap-3 px-5 pb-1">
            <div className="min-w-0">
              <h3 className="text-[15px] font-semibold text-noche-800">{g.nombre}</h3>
              <p className="text-xs text-dorado-600">{[...g.categorias].join(", ") || "Sin categoría"}</p>
            </div>
            <div className="shrink-0 text-right"><p className="num text-[15px] font-semibold text-noche-800">{fmtRD2(g.total)}</p><p className="text-xs text-suave">{cuantas(g.filas.length)}</p></div>
          </header>
          <ul>{g.filas.map((d) => <Fila key={d.id} d={d} cocina={cocinas.find((c) => c.id === d.cocinaId)} cocinas={cocinas} puede={puede} />)}</ul>
        </section>
      ))}
    </Tarjeta>
  );
}

function Fila({ d, cocina, cocinas, puede }: { d: SubidaDirigida; cocina?: Cocina; cocinas: Cocina[]; puede: boolean }) {
  const f = d.factura;
  const cuerpo = (
    <>
      <span className="size-2.5 shrink-0 rounded-full" style={{ background: cocina?.color }} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-noche-800">{cocina?.nombreCorto}</span>
        <span className="block truncate text-xs text-suave">{f ? `${f.fecha ? fmtFecha(`${f.fecha}T12:00:00-04:00`) : "Sin fecha"} · ${f.codigo}` : d.nombre}</span>
      </span>
      {f ? (
        <>
          <span className="flex shrink-0 flex-col items-end gap-1"><span className="num text-sm font-semibold text-noche-800">{f.total === null ? "Sin total" : fmtRD2(f.total)}</span><InsigniaEstado estado={f.duplicada ? "Posible duplicado" : ESTADO_DESDE_BD[f.estado] ?? "Pendiente de revisión"} /></span>
          <ChevronRight className="size-4 shrink-0 text-suave" />
        </>
      ) : <span className="inline-flex items-center gap-1.5 text-xs text-suave"><Loader2 className="size-4 animate-spin" /> Guardando…</span>}
    </>
  );
  const clase = "flex min-h-14 items-center gap-3 px-5 py-2";
  return <li>{f ? <Link href={`/facturas/${f.id}`} className={clsx(clase, "hover:bg-petroleo-50")}>{cuerpo}</Link> : <div className={clase}>{cuerpo}</div>}{cocina?.esEmpresa && <div className="pb-3 pl-10 pr-5"><ParaCocina documentoId={d.id} valor={d.paraCocina} cocinas={cocinas} puede={puede} /></div>}</li>;
}
