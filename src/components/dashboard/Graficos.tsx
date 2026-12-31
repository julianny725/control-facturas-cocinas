"use client";

import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend, LabelList, Pie, PieChart, Cell,
} from "recharts";
import { fmtRD, fmtRDc } from "@/lib/formato";

const EJE = { fontSize: 11, fill: "var(--color-suave)" };
const REJILLA = "var(--color-linea)";

function Globo({ active, payload, label, formato = fmtRD }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string; formato?: (n: number) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl bg-petroleo-700 px-3 py-2 text-xs text-white shadow-xl">
      <p className="mb-1 font-semibold text-dorado-300">{label}</p>
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-2">
          <span className="size-2 rounded-full" style={{ background: p.color }} />
          <span className="text-white/70">{p.name}</span>
          <span className="num ml-auto pl-3 font-medium">{formato(p.value)}</span>
        </p>
      ))}
    </div>
  );
}

const LeyendaTexto = (v: string) => <span className="text-xs text-suave">{v}</span>;

/** Barras horizontales apiladas por estado (verde aprobado · ámbar pendiente · coral observado). */
export function GraficoCocinas({ datos, onElegir }: { datos: { cocina: string; Aprobado: number; Pendiente: number; Observado: number }[]; onElegir?: (cocina: string) => void }) {
  const alTocar = onElegir && { cursor: "pointer", onClick: (b: { payload?: { cocina?: string } }) => { if (b.payload?.cocina) onElegir(b.payload.cocina); } };
  return (
    <ResponsiveContainer width="100%" height={Math.max(220, datos.length * 46 + 50)}>
      <BarChart data={datos} layout="vertical" margin={{ left: 8, right: 16 }} barCategoryGap={10}>
        <CartesianGrid horizontal={false} stroke={REJILLA} />
        <XAxis type="number" tick={EJE} tickFormatter={fmtRDc} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="cocina" tick={{ ...EJE, fill: "var(--color-tinta)" }} width={96} axisLine={false} tickLine={false} />
        <Tooltip content={<Globo />} cursor={{ fill: "var(--color-petroleo-50)" }} />
        <Legend iconType="circle" iconSize={8} formatter={LeyendaTexto} />
        <Bar {...alTocar} isAnimationActive="auto" animationDuration={500} dataKey="Aprobado" stackId="a" fill="#2e9e6b" stroke="var(--color-panel)" strokeWidth={2} />
        <Bar {...alTocar} isAnimationActive="auto" animationDuration={500} dataKey="Pendiente" stackId="a" fill="#e0a325" stroke="var(--color-panel)" strokeWidth={2} />
        <Bar {...alTocar} isAnimationActive="auto" animationDuration={500} dataKey="Observado" stackId="a" fill="#ef7a5f" stroke="var(--color-panel)" strokeWidth={2} radius={[0, 4, 4, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function GraficoCategorias({ datos }: { datos: { categoria: string; total: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={Math.max(220, datos.length * 34 + 20)}>
      <BarChart data={datos} layout="vertical" margin={{ left: 8, right: 64 }} barCategoryGap={8}>
        <XAxis type="number" hide />
        <YAxis type="category" dataKey="categoria" tick={{ ...EJE, fill: "var(--color-tinta)" }} width={128} axisLine={false} tickLine={false} />
        <Tooltip content={<Globo />} cursor={{ fill: "var(--color-petroleo-50)" }} />
        <Bar isAnimationActive="auto" animationDuration={500} dataKey="total" name="Gasto registrado" fill="var(--color-serie-registrado)" radius={[0, 4, 4, 0]}>
          <LabelList dataKey="total" position="right" formatter={(v) => fmtRDc(Number(v))} style={{ fontSize: 11, fill: "var(--color-suave)" }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function GraficoSemanal({ datos }: { datos: { semana: string; Registrado: number; Aprobado: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={datos} margin={{ left: 0, right: 12, top: 8 }}>
        <CartesianGrid vertical={false} stroke={REJILLA} />
        <XAxis dataKey="semana" tick={EJE} axisLine={false} tickLine={false} />
        <YAxis tick={EJE} tickFormatter={fmtRDc} axisLine={false} tickLine={false} width={72} />
        <Tooltip content={<Globo />} cursor={{ stroke: "var(--color-suave)", strokeDasharray: "3 3" }} />
        <Legend iconType="plainline" formatter={LeyendaTexto} />
        <Line isAnimationActive="auto" animationDuration={500} type="monotone" dataKey="Registrado" stroke="var(--color-serie-registrado)" strokeWidth={2} dot={false} activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--color-panel)" }} />
        <Line isAnimationActive="auto" animationDuration={500} type="monotone" dataKey="Aprobado" stroke="var(--color-serie-aprobado)" strokeWidth={2} dot={false} activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--color-panel)" }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function GraficoMensual({ datos }: { datos: { mes: string; Registrado: number; Aprobado: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={datos} margin={{ left: 0, right: 8, top: 8 }} barGap={2} barCategoryGap="22%">
        <CartesianGrid vertical={false} stroke={REJILLA} />
        <XAxis dataKey="mes" tick={EJE} axisLine={false} tickLine={false} interval={0} angle={-35} textAnchor="end" height={44} />
        <YAxis tick={EJE} tickFormatter={fmtRDc} axisLine={false} tickLine={false} width={72} />
        <Tooltip content={<Globo />} cursor={{ fill: "var(--color-petroleo-50)" }} />
        <Legend iconType="circle" iconSize={8} formatter={LeyendaTexto} />
        <Bar isAnimationActive="auto" animationDuration={500} dataKey="Registrado" fill="var(--color-serie-registrado)" radius={[4, 4, 0, 0]} />
        <Bar isAnimationActive="auto" animationDuration={500} dataKey="Aprobado" fill="var(--color-serie-aprobado)" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Índice de precios (base 100 = primera semana) para comparar productos de escalas distintas en un solo eje. */
export function GraficoPrecios({ datos, series }: { datos: Record<string, number | string>[]; series: { id: string; nombre: string; color: string }[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={datos} margin={{ left: 0, right: 12, top: 8 }}>
        <CartesianGrid vertical={false} stroke={REJILLA} />
        <XAxis dataKey="semana" tick={EJE} axisLine={false} tickLine={false} />
        <YAxis tick={EJE} axisLine={false} tickLine={false} width={40} domain={["dataMin - 2", "dataMax + 2"]} tickFormatter={(v) => String(Math.round(v))} />
        <Tooltip content={<Globo formato={(n) => n.toFixed(1)} />} cursor={{ stroke: "var(--color-suave)", strokeDasharray: "3 3" }} />
        <Legend iconType="plainline" formatter={LeyendaTexto} />
        {series.map((s) => (
          <Line isAnimationActive="auto" animationDuration={500} key={s.id} type="monotone" dataKey={s.id} name={s.nombre} stroke={s.color} strokeWidth={2} dot={false} activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--color-panel)" }} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Precio unitario pagado por cada cocina a lo largo del tiempo (un punto por compra aprobada). */
export function GraficoPrecioCocinas({ datos, series, unidad }: { datos: Record<string, number | string | null>[]; series: { id: string; nombre: string; color: string }[]; unidad: string }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <LineChart data={datos} margin={{ left: 0, right: 12, top: 8 }}>
        <CartesianGrid vertical={false} stroke={REJILLA} />
        <XAxis dataKey="fecha" tick={EJE} axisLine={false} tickLine={false} />
        <YAxis tick={EJE} axisLine={false} tickLine={false} width={72} domain={["auto", "auto"]} tickFormatter={(v) => `RD$${Number(v).toFixed(0)}`} />
        <Tooltip content={<Globo formato={(n) => `RD$${n.toFixed(2)}/${unidad}`} />} cursor={{ stroke: "var(--color-suave)", strokeDasharray: "3 3" }} />
        {series.length > 1 && <Legend iconType="plainline" formatter={LeyendaTexto} />}
        {series.map((s) => (
          <Line isAnimationActive="auto" animationDuration={500} connectNulls key={s.id} type="linear" dataKey={s.id} name={s.nombre} stroke={s.color} strokeWidth={2}
            dot={{ r: 4, strokeWidth: 2, stroke: "var(--color-panel)", fill: s.color }} activeDot={{ r: 6, strokeWidth: 2, stroke: "var(--color-panel)" }} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Evolución por cocina (una línea por cocina, color fijo de cada cocina). */
export function GraficoEvolucion({ datos, series }: { datos: Record<string, number | string>[]; series: { id: string; nombre: string; color: string }[] }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <LineChart data={datos} margin={{ left: 4, right: 16, top: 8 }}>
        <CartesianGrid vertical={false} stroke={REJILLA} />
        <XAxis dataKey="periodo" tick={EJE} axisLine={false} tickLine={false} />
        <YAxis tick={EJE} tickFormatter={fmtRDc} axisLine={false} tickLine={false} width={64} />
        <Tooltip content={<Globo />} cursor={{ stroke: "var(--color-suave)", strokeDasharray: "3 3" }} />
        <Legend iconType="circle" iconSize={8} formatter={LeyendaTexto} />
        {series.map((s) => (
          <Line isAnimationActive="auto" animationDuration={500} key={s.id} type="monotone" dataKey={s.id} name={s.nombre} stroke={s.color} strokeWidth={2} dot={{ r: 3, strokeWidth: 0, fill: s.color }} activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--color-panel)" }} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Sectores: composición del gasto por estado (aprobado neto, pendiente, observado). */
export function GraficoComposicion({ datos }: { datos: { nombre: string; valor: number; color: string }[] }) {
  const total = datos.reduce((s, d) => s + d.valor, 0);
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <ResponsiveContainer width={200} height={200}>
        <PieChart>
          <Tooltip content={<Globo />} />
          <Pie isAnimationActive="auto" animationDuration={500} data={datos} dataKey="valor" nameKey="nombre" innerRadius={58} outerRadius={92} paddingAngle={datos.filter((d) => d.valor > 0).length > 1 ? 2 : 0} stroke="var(--color-panel)" strokeWidth={2}>
            {datos.map((d) => <Cell key={d.nombre} fill={d.color} />)}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <ul className="space-y-2 text-sm">
        {datos.map((d) => (
          <li key={d.nombre} className="flex items-center gap-2">
            <span className="size-2.5 rounded-full" style={{ background: d.color }} />
            <span className="text-noche-700">{d.nombre}</span>
            <span className="num ml-3 font-medium text-noche-800">{fmtRD(d.valor)}</span>
            <span className="text-xs text-suave">{total > 0 ? `${Math.round((d.valor / total) * 100)} %` : ""}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
