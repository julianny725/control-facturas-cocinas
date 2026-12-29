-- =====================================================================
-- Cuentas por pagar
-- La plataforma solo REGISTRA pagos ya hechos; no mueve dinero.
-- - pagos_factura: uno o varios pagos por factura aprobada. No se borran: se anulan con motivo.
-- - plazos_pago: días de crédito de cada suplidor, por RNC (aunque no esté registrado en Suplidores).
-- - vencimientos_pago: fecha límite puesta a mano para una factura; manda sobre el plazo del suplidor.
--   Son tablas aparte porque las facturas de una semana cerrada no se pueden modificar, pero sí se pagan después.
-- Se puede correr más de una vez sin dañar nada.
-- =====================================================================

insert into public.permisos (id, modulo, descripcion)
values ('pagos.registrar', 'Pagos', 'Registrar y anular pagos, y fijar plazos y vencimientos') on conflict (id) do nothing;
insert into public.rol_permisos (rol_id, permiso_id) values ('administrador_general', 'pagos.registrar') on conflict do nothing;

create table if not exists public.pagos_factura (
  id uuid primary key default gen_random_uuid(),
  factura_id uuid not null references public.facturas(id),
  cocina_id uuid not null references public.cocinas(id),
  fecha date not null,
  monto numeric(14,2) not null check (monto > 0),
  metodo text not null check (metodo in ('efectivo', 'transferencia', 'cheque', 'tarjeta', 'otro')),
  referencia text,
  registrado_por uuid not null default auth.uid() references public.usuarios(id),
  creado_en timestamptz not null default now(),
  anulado_en timestamptz,
  anulado_por uuid references public.usuarios(id),
  motivo_anulacion text,
  check ((anulado_en is null) = (motivo_anulacion is null))
);
create index if not exists pagos_factura_factura on public.pagos_factura (factura_id);
create index if not exists pagos_factura_fecha on public.pagos_factura (fecha);

create table if not exists public.plazos_pago (
  id uuid primary key default gen_random_uuid(),
  rnc text not null unique check (rnc ~ '^[0-9]{9}$|^[0-9]{11}$'),
  dias integer check (dias between 0 and 365),            -- null = sin plazo fijado
  actualizado_por uuid references public.usuarios(id),
  actualizado_en timestamptz not null default now()
);

create table if not exists public.vencimientos_pago (
  id uuid primary key default gen_random_uuid(),
  factura_id uuid not null unique references public.facturas(id),
  cocina_id uuid not null references public.cocinas(id),
  fecha date,                                             -- null = volver a usar el plazo del suplidor
  actualizado_por uuid references public.usuarios(id),
  actualizado_en timestamptz not null default now()
);

-- Un pago solo cambia una vez: cuando se anula.
create or replace function app.tg_pago_inmutable() returns trigger
language plpgsql as $$
begin
  if old.anulado_en is not null
     or (new.id, new.factura_id, new.cocina_id, new.fecha, new.monto, new.metodo, new.referencia, new.registrado_por, new.creado_en)
        is distinct from (old.id, old.factura_id, old.cocina_id, old.fecha, old.monto, old.metodo, old.referencia, old.registrado_por, old.creado_en) then
    raise exception 'Un pago registrado no se puede modificar: anúlelo con su motivo y registre el correcto.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
drop trigger if exists inmutable on public.pagos_factura;
create trigger inmutable before update on public.pagos_factura for each row execute function app.tg_pago_inmutable();

do $$
declare t text;
begin
  foreach t in array array['pagos_factura', 'plazos_pago', 'vencimientos_pago'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('drop trigger if exists sin_borrado on public.%I', t);
    execute format('create trigger sin_borrado before delete on public.%I for each row execute function app.tg_prohibir()', t);
    execute format('drop trigger if exists auditar on public.%I', t);
    execute format('create trigger auditar after insert or update on public.%I for each row execute function app.tg_auditar()', t);
    execute format('drop policy if exists leer on public.%I', t);
    -- Se escribe únicamente con las funciones de abajo
    execute format('revoke all on public.%I from anon, authenticated, service_role', t);
    execute format('grant select on public.%I to authenticated, service_role', t);
  end loop;
end $$;
create policy leer on public.pagos_factura for select to authenticated using (app.es_personal_administrativo() and app.puede_ver_cocina(cocina_id));
create policy leer on public.vencimientos_pago for select to authenticated using (app.es_personal_administrativo() and app.puede_ver_cocina(cocina_id));
create policy leer on public.plazos_pago for select to authenticated using (app.es_personal_administrativo());

-- Lo que falta por pagar: total aprobado − notas de crédito aprobadas − pagos válidos
create or replace function app.saldo_factura(p_factura uuid) returns numeric
language sql stable security definer set search_path = public, extensions as $$
  select f.total_aprobado
       - coalesce((select sum(n.monto) from public.notas_credito n where n.factura_original_id = f.id and n.estado = 'aprobada'), 0)
       - coalesce((select sum(p.monto) from public.pagos_factura p where p.factura_id = f.id and p.anulado_en is null), 0)
    from public.facturas f where f.id = p_factura and f.estado = 'aprobada'
$$;
revoke execute on function app.saldo_factura(uuid) from public, anon, authenticated;

-- Registra un pago. Una factura: el monto puede ser parcial. Varias: el monto debe ser la suma exacta de sus saldos,
-- así no se marca nada distinto de lo que la persona vio en pantalla. O se registran todas o ninguna.
create or replace function public.registrar_pago(p_facturas uuid[], p_monto numeric, p_fecha date, p_metodo text, p_referencia text default null)
returns integer language plpgsql security definer set search_path = public, extensions as $$
declare
  f record;
  v_ids uuid[];
  v_saldo numeric;
  v_suma numeric := 0;
  v_monto numeric := round(p_monto, 2);
  n int := 0;
begin
  if not app.tiene_permiso('pagos.registrar') then raise exception 'No tiene permiso para registrar pagos.' using errcode = 'insufficient_privilege'; end if;
  select array_agg(distinct x) into v_ids from unnest(p_facturas) x;
  if v_ids is null then raise exception 'Elija al menos una factura.'; end if;
  if v_monto is null or v_monto <= 0 then raise exception 'El monto debe ser mayor que cero.'; end if;
  if p_fecha is null then raise exception 'Indique la fecha del pago.'; end if;
  if p_fecha > (now() at time zone 'America/Santo_Domingo')::date then raise exception 'La fecha del pago no puede ser futura: registre el pago cuando ya esté hecho.'; end if;
  if p_metodo is null or p_metodo not in ('efectivo', 'transferencia', 'cheque', 'tarjeta', 'otro') then raise exception 'Indique la forma de pago.'; end if;

  -- El bloqueo por orden evita que dos personas paguen la misma factura a la vez
  for f in select id, codigo, cocina_id, estado from public.facturas where id = any(v_ids) order by id for update loop
    if not app.puede_ver_cocina(f.cocina_id) then raise exception 'Factura no encontrada.' using errcode = 'no_data_found'; end if;
    if f.estado <> 'aprobada' then raise exception 'La factura % no está aprobada. Apruébela antes de registrar el pago.', f.codigo; end if;
    v_saldo := app.saldo_factura(f.id);
    if v_saldo <= 0 then raise exception 'La factura % ya está pagada.', f.codigo; end if;
    v_suma := v_suma + v_saldo;
    n := n + 1;
    if cardinality(v_ids) = 1 then
      if v_monto > v_saldo then raise exception 'El pago (RD$%) es mayor que lo que se debe de la factura % (RD$%).', v_monto, f.codigo, v_saldo; end if;
      v_saldo := v_monto;
    end if;
    insert into public.pagos_factura (factura_id, cocina_id, fecha, monto, metodo, referencia, registrado_por)
    values (f.id, f.cocina_id, p_fecha, v_saldo, p_metodo, nullif(trim(p_referencia), ''), auth.uid());
  end loop;
  if n <> cardinality(v_ids) then raise exception 'Factura no encontrada.' using errcode = 'no_data_found'; end if;
  if n > 1 and v_suma <> v_monto then
    raise exception 'Lo que se debe de las facturas elegidas cambió (ahora RD$%). Recargue la página e intente de nuevo.', v_suma;
  end if;
  return n;
end $$;

create or replace function public.anular_pago(p_pago uuid, p_motivo text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare p public.pagos_factura;
begin
  if not app.tiene_permiso('pagos.registrar') then raise exception 'No tiene permiso para anular pagos.' using errcode = 'insufficient_privilege'; end if;
  select * into p from public.pagos_factura where id = p_pago for update;
  if not found or not app.puede_ver_cocina(p.cocina_id) then raise exception 'Pago no encontrado.' using errcode = 'no_data_found'; end if;
  if p.anulado_en is not null then raise exception 'Este pago ya está anulado.'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Indique el motivo de la anulación.'; end if;
  perform set_config('app.motivo', trim(p_motivo), true);
  update public.pagos_factura set anulado_en = now(), anulado_por = auth.uid(), motivo_anulacion = trim(p_motivo) where id = p_pago;
  perform set_config('app.motivo', '', true);
end $$;

create or replace function public.fijar_plazo_suplidor(p_rnc text, p_dias integer)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not app.tiene_permiso('pagos.registrar') then raise exception 'No tiene permiso para cambiar plazos de pago.' using errcode = 'insufficient_privilege'; end if;
  if p_rnc is null or p_rnc !~ '^([0-9]{9}|[0-9]{11})$' then raise exception 'El suplidor no tiene un RNC válido: ponga la fecha límite en cada factura.'; end if;
  if p_dias is not null and p_dias not between 0 and 365 then raise exception 'El plazo debe estar entre 0 y 365 días.'; end if;
  insert into public.plazos_pago (rnc, dias, actualizado_por) values (p_rnc, p_dias, auth.uid())
  on conflict (rnc) do update set dias = excluded.dias, actualizado_por = excluded.actualizado_por, actualizado_en = now();
end $$;

create or replace function public.fijar_vencimiento(p_factura uuid, p_fecha date)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare f public.facturas;
begin
  if not app.tiene_permiso('pagos.registrar') then raise exception 'No tiene permiso para cambiar vencimientos.' using errcode = 'insufficient_privilege'; end if;
  select * into f from public.facturas where id = p_factura;
  if not found or not app.puede_ver_cocina(f.cocina_id) then raise exception 'Factura no encontrada.' using errcode = 'no_data_found'; end if;
  if p_fecha < f.fecha_emision then raise exception 'La fecha límite no puede ser anterior a la fecha de la factura.'; end if;
  insert into public.vencimientos_pago (factura_id, cocina_id, fecha, actualizado_por) values (f.id, f.cocina_id, p_fecha, auth.uid())
  on conflict (factura_id) do update set fecha = excluded.fecha, actualizado_por = excluded.actualizado_por, actualizado_en = now();
end $$;

revoke execute on function public.registrar_pago(uuid[], numeric, date, text, text), public.anular_pago(uuid, text),
  public.fijar_plazo_suplidor(text, integer), public.fijar_vencimiento(uuid, date) from public, anon;
grant execute on function public.registrar_pago(uuid[], numeric, date, text, text), public.anular_pago(uuid, text),
  public.fijar_plazo_suplidor(text, integer), public.fijar_vencimiento(uuid, date) to authenticated;
notify pgrst, 'reload schema';
