import Link from "next/link";
import { FileText } from "lucide-react";
import type { Cita } from "@/lib/asistente/asistente";

/** Markdown mínimo y seguro (sin HTML): títulos, listas, tablas, negritas, cursivas y citas de facturas [[F:id]]. */
function enLinea(texto: string, citas: Cita[], clave: string) {
  const partes = texto.split(/(\[\[F:[0-9a-f-]{36}\]\]|\*\*[^*]+\*\*|_[^_]+_|`[^`]+`)/gi).filter(Boolean);
  return partes.map((p, i) => {
    const k = `${clave}-${i}`;
    const cita = /^\[\[F:([0-9a-f-]{36})\]\]$/i.exec(p);
    if (cita) {
      const c = citas.find((x) => x.id === cita[1]);
      return c ? (
        <Link key={k} href={`/facturas/${c.id}`} target="_blank" className="mx-0.5 inline-flex items-center gap-1 rounded-md bg-petroleo-50 px-1.5 py-0.5 align-baseline text-xs font-medium text-petroleo-700 hover:bg-petroleo-100">
          <FileText className="size-3" />{c.etiqueta.split(" · ")[0]}
        </Link>
      ) : null;
    }
    if (p.startsWith("**") && p.endsWith("**")) return <strong key={k} className="font-semibold text-noche-800">{p.slice(2, -2)}</strong>;
    if (p.startsWith("_") && p.endsWith("_") && p.length > 2) return <em key={k}>{p.slice(1, -1)}</em>;
    if (p.startsWith("`") && p.endsWith("`")) return <code key={k} className="rounded bg-fondo px-1 font-mono text-[12px]">{p.slice(1, -1)}</code>;
    return p;
  });
}

export function TextoRespuesta({ texto, citas }: { texto: string; citas: Cita[] }) {
  const lineas = texto.split("\n");
  const bloques: React.ReactNode[] = [];
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i];
    if (/^\s*\|/.test(l)) {
      const filas: string[][] = [];
      while (i < lineas.length && /^\s*\|/.test(lineas[i])) {
        if (!/^\s*\|[\s:|-]+\|\s*$/.test(lineas[i])) filas.push(lineas[i].trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
        i++;
      }
      i--;
      const [cab, ...cuerpo] = filas;
      bloques.push(
        <div key={`t${i}`} className="my-2 overflow-x-auto rounded-xl border border-linea">
          <table className="w-full text-[13px]">
            <thead className="bg-fondo text-left text-[11px] uppercase tracking-wider text-suave"><tr>{cab?.map((c, j) => <th key={j} className="px-3 py-1.5 font-medium">{enLinea(c, citas, `h${i}${j}`)}</th>)}</tr></thead>
            <tbody>{cuerpo.map((f, r) => <tr key={r} className="border-t border-linea">{f.map((c, j) => <td key={j} className={/^-?(RD\$)?[\d,.]+ ?%?$/.test(c) ? "px-3 py-1.5 text-right tabular-nums" : "px-3 py-1.5"}>{enLinea(c, citas, `c${i}${r}${j}`)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
    } else if (/^\s*[-*] /.test(l)) {
      const items: string[] = [];
      while (i < lineas.length && /^\s*[-*] /.test(lineas[i])) items.push(lineas[i++].replace(/^\s*[-*] /, ""));
      i--;
      bloques.push(<ul key={`u${i}`} className="my-1.5 list-disc space-y-0.5 pl-5">{items.map((t, j) => <li key={j}>{enLinea(t, citas, `l${i}${j}`)}</li>)}</ul>);
    } else if (/^\s*\d+\. /.test(l)) {
      const items: string[] = [];
      while (i < lineas.length && /^\s*\d+\. /.test(lineas[i])) items.push(lineas[i++].replace(/^\s*\d+\. /, ""));
      i--;
      bloques.push(<ol key={`o${i}`} className="my-1.5 list-decimal space-y-0.5 pl-5">{items.map((t, j) => <li key={j}>{enLinea(t, citas, `n${i}${j}`)}</li>)}</ol>);
    } else if (/^#{1,4} /.test(l)) {
      bloques.push(<p key={`h${i}`} className="mt-3 font-display text-[15px] font-semibold text-noche-800">{enLinea(l.replace(/^#+ /, ""), citas, `t${i}`)}</p>);
    } else if (l.trim()) {
      bloques.push(<p key={`p${i}`} className="my-1.5">{enLinea(l, citas, `p${i}`)}</p>);
    }
  }
  return <div className="text-sm leading-relaxed text-noche-700">{bloques}</div>;
}
