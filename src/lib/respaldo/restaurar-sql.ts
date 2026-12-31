import { randomBytes } from "node:crypto";

export type Acceso = { id: string; email?: string; phone?: string; user_metadata?: object; app_metadata?: object };
export type Datos = { formato: number; tablas: Record<string, Record<string, unknown>[]>; accesos: Acceso[] };

/** El texto de la copia va tal cual dentro del SQL: PostgreSQL lo lee sin redondear ningún número. */
export function sqlDeRestauracion(texto: string) {
  const d = JSON.parse(texto) as Datos;
  if (d.formato !== 1) throw new Error(`Formato de copia desconocido: ${d.formato}`);
  const m = `$copia_${randomBytes(8).toString("hex")}$`;
  const tablas = Object.entries(d.tablas).reverse().map(([t, filas]) => {
    if (!/^[a-z0-9_]+$/.test(t)) throw new Error(`Nombre de tabla no válido: ${t}`);
    if (!filas.length) return `delete from public.${t};`;
    const cols = Object.keys(filas[0]).map((c) => `"${c.replaceAll('"', '""')}"`).join(", ");
    return `delete from public.${t};\ninsert into public.${t} (${cols}) overriding system value select ${cols} from json_populate_recordset(null::public.${t}, (select d->'tablas'->'${t}' from copia));`;
  });
  return `begin;
do $$ begin
  if exists (select 1 from public.facturas) or exists (select 1 from public.documentos) then
    raise exception 'Esta base ya tiene facturas. La copia solo se recupera en un proyecto nuevo.';
  end if;
end $$;
set local session_replication_role = replica;  -- sin disparadores: las filas entran como estaban
create temp table copia (d json) on commit drop;
insert into copia values (${m}${texto}${m});
${tablas.join("\n")}
select setval(pg_get_serial_sequence('public.actividad', 'id'), greatest((select max(id) from public.actividad), 1));
select setval('public.facturas_codigo_seq', greatest((select max(substring(codigo from '[0-9]+$')::bigint) from public.facturas), 1));
commit;
`;
}
