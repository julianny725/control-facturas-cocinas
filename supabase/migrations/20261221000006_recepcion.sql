-- =====================================================================
-- FASES 3-5 · Recepción: períodos automáticos, observaciones y envíos
-- =====================================================================

-- ---------- Período vigente según el calendario configurado ----------
create unique index if not exists periodos_generales_apertura on public.periodos_semanales (apertura) where cocina_id is null;

create or replace function app.dia_iso(d text) returns int language sql immutable as $$
  select array_position(array['lunes','martes','miércoles','jueves','viernes','sábado','domingo'], lower(d))
$$;

/** Devuelve (y crea si hace falta) el período semanal general que contiene el momento indicado. */
create or replace function public.periodo_actual(p_momento timestamptz default now())
returns public.periodos_semanales
language plpgsql security definer set search_path = public, extensions as $$
declare
  c jsonb := coalesce((select valor from public.configuraciones where clave = 'corte_semanal'), '{}'::jsonb);
  zona text := coalesce(c->>'zona_horaria', 'America/Santo_Domingo');
  di int := coalesce(app.dia_iso(c->>'dia_inicio'), 1);
  dc int := coalesce(app.dia_iso(c->>'dia_cierre'), 7);
  hi time := coalesce((c->>'hora_inicio')::time, '00:00');
  hc time := coalesce((c->>'hora_limite')::time, '23:59');
  local timestamp := p_momento at time zone zona;
  ini_local timestamp;
  fin_local timestamp;
  v_apertura timestamptz;
  v_cierre timestamptz;
  p public.periodos_semanales;
begin
  ini_local := (local::date - ((extract(isodow from local)::int - di + 7) % 7)) + hi;
  if ini_local > local then ini_local := ini_local - interval '7 days'; end if;
  fin_local := (ini_local::date + ((dc - di + 7) % 7)) + hc;
  if fin_local <= ini_local then fin_local := fin_local + interval '7 days'; end if;
  v_apertura := ini_local at time zone zona;
  v_cierre := fin_local at time zone zona;

  insert into public.periodos_semanales (cocina_id, apertura, cierre, estado)
  values (null, v_apertura, v_cierre, 'abierto')
  on conflict (apertura) where cocina_id is null do nothing;
  select * into p from public.periodos_semanales where cocina_id is null and apertura = v_apertura;
  return p;
end $$;
revoke execute on function public.periodo_actual(timestamptz) from anon, public;
grant execute on function public.periodo_actual(timestamptz) to authenticated;

-- Cada envío se asigna al período vigente y se marca si llegó después del cierre
create or replace function app.tg_envio_periodo() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare p public.periodos_semanales;
begin
  if new.periodo_id is null then
    p := public.periodo_actual(now());
    new.periodo_id := p.id;
    new.fuera_de_plazo := now() > p.cierre or p.estado = 'cerrado';
  end if;
  return new;
end $$;
create trigger asignar_periodo before insert on public.envios for each row execute function app.tg_envio_periodo();

-- ---------- Observaciones entre administración y encargados ----------
create table public.observaciones (
  id uuid primary key default gen_random_uuid(),
  cocina_id uuid not null references public.cocinas(id),
  encargado_id uuid not null references public.encargados(id),
  documento_id uuid references public.documentos(id),
  factura_id uuid references public.facturas(id),
  respuesta_a uuid references public.observaciones(id),
  autor_id uuid not null default auth.uid() references public.usuarios(id),
  texto text not null check (length(trim(texto)) > 0),
  solicita_correccion boolean not null default false,
  leida_en timestamptz,
  creado_en timestamptz not null default now()
);
create index on public.observaciones (encargado_id, creado_en desc);
alter table public.observaciones enable row level security;
alter table public.observaciones force row level security;

create trigger auditar after insert or update or delete on public.observaciones for each row execute function app.tg_auditar();
create trigger sin_borrado before delete on public.observaciones for each row execute function app.tg_prohibir();

create or replace function app.tg_observacion_inmutable() returns trigger language plpgsql as $$
begin
  if (new.texto, new.autor_id, new.encargado_id, new.cocina_id, new.creado_en) is distinct from (old.texto, old.autor_id, old.encargado_id, old.cocina_id, old.creado_en) then
    raise exception 'Una observación no se puede modificar; agregue otra.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
create trigger inmutable before update on public.observaciones for each row execute function app.tg_observacion_inmutable();

create policy leer on public.observaciones for select to authenticated
  using (encargado_id = app.encargado_actual() or (app.es_personal_administrativo() and app.puede_ver_cocina(cocina_id)));
create policy escribir_personal on public.observaciones for insert to authenticated
  with check (autor_id = auth.uid() and app.es_personal_administrativo() and app.puede_ver_cocina(cocina_id)
              and (app.tiene_permiso('facturas.revisar') or app.tiene_permiso('alertas.gestionar') or app.tiene_permiso('documentos.recibir')));
create policy responder_encargado on public.observaciones for insert to authenticated
  with check (autor_id = auth.uid() and encargado_id = app.encargado_actual() and respuesta_a is not null and not solicita_correccion
              and app.puede_ver_cocina(cocina_id));
-- El encargado solo puede marcar como leída una observación dirigida a él
create policy marcar_leida on public.observaciones for update to authenticated
  using (encargado_id = app.encargado_actual());

grant all on public.observaciones to authenticated;
