-- Fase 10: monitoreo en tiempo real e historial de actividad.

-- ---------- Tiempo real ----------
-- Supabase Realtime envía los cambios de estas tablas al panel (respetando RLS: cada usuario solo recibe lo que puede ver).
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['envios', 'documentos', 'facturas', 'alertas', 'lecturas_ocr', 'auditorias_ia', 'aprobaciones', 'observaciones'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- ---------- Verificación del historial ----------
-- Recalcula la cadena de hashes del registro de actividad. Si alguien alterara o borrara una fila
-- directamente en la base de datos, se indica la primera fila donde la cadena se rompe.
create or replace function public.verificar_actividad()
returns table (filas bigint, rota_en bigint, detalle text)
language plpgsql stable security definer
set search_path = public, extensions
set timezone = 'UTC' as $$
declare
  r record;
  v_prev text := null;
  n bigint := 0;
begin
  if not app.tiene_permiso('actividad.ver') then
    raise exception 'No tiene permiso para verificar el registro de actividad.' using errcode = 'insufficient_privilege';
  end if;
  for r in select * from public.actividad order by id loop
    n := n + 1;
    if r.hash_anterior is distinct from v_prev then
      return query select n, r.id, 'Falta una fila o se alteró el orden antes de esta operación.'::text;
      return;
    end if;
    if r.hash is distinct from encode(digest(concat_ws('|', r.hash_anterior, r.ocurrido_en::text, r.actor_id::text, r.accion, r.entidad, r.entidad_id,
        r.estado_anterior::text, r.estado_nuevo::text, r.motivo), 'sha256'), 'hex') then
      return query select n, r.id, 'El contenido de esta operación fue alterado después de registrarse.'::text;
      return;
    end if;
    v_prev := r.hash;
  end loop;
  return query select n, null::bigint, null::text;
end $$;
revoke execute on function public.verificar_actividad() from public, anon;
grant execute on function public.verificar_actividad() to authenticated, service_role;

create index if not exists actividad_recientes on public.actividad (ocurrido_en desc);
create index if not exists actividad_actor on public.actividad (actor_id, ocurrido_en desc);
