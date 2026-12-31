-- =====================================================================
-- Caja chica por cocina
-- La plataforma solo REGISTRA el efectivo; no mueve dinero.
-- - caja_chica: una caja por cocina, con su fondo (lo que debe tener cuando está completa).
-- - movimientos_caja: dinero entregado, dinero retirado y gastos con foto. No se borran: se anulan con motivo.
-- Lo que queda = entregas − retiros − gastos, sin contar lo anulado.
-- Estos gastos NO entran en Gastos ni en el 606: esas pantallas salen de las facturas.
-- Se puede correr más de una vez sin dañar nada.
-- =====================================================================

insert into public.permisos (id, modulo, descripcion)
values ('caja_chica.gestionar', 'Caja chica', 'Entregar o retirar dinero, fijar el fondo y anular movimientos') on conflict (id) do nothing;
insert into public.rol_permisos (rol_id, permiso_id) values ('administrador_general', 'caja_chica.gestionar') on conflict do nothing;

create table if not exists public.caja_chica (
  id uuid primary key default gen_random_uuid(),
  cocina_id uuid not null unique references public.cocinas(id),
  fondo numeric(14,2) not null check (fondo > 0),
  actualizado_por uuid references public.usuarios(id),
  actualizado_en timestamptz not null default now()
);

create table if not exists public.movimientos_caja (
  id uuid primary key default gen_random_uuid(),
  cocina_id uuid not null references public.caja_chica(cocina_id),
  tipo text not null check (tipo in ('entrega', 'retiro', 'gasto')),
  monto numeric(14,2) not null check (monto > 0),
  fecha date not null,
  detalle text,
  ruta_foto text unique,
  encargado_id uuid references public.encargados(id),
  registrado_por uuid not null default auth.uid() references public.usuarios(id),
  creado_en timestamptz not null default now(),
  anulado_en timestamptz,
  anulado_por uuid references public.usuarios(id),
  motivo_anulacion text,
  check ((anulado_en is null) = (motivo_anulacion is null)),
  check (tipo <> 'gasto' or (ruta_foto is not null and detalle is not null and encargado_id is not null))
);
create index if not exists movimientos_caja_cocina on public.movimientos_caja (cocina_id, creado_en desc);

-- Un movimiento solo cambia una vez: cuando se anula.
create or replace function app.tg_movimiento_caja_inmutable() returns trigger
language plpgsql as $$
begin
  if old.anulado_en is not null
     or (to_jsonb(new) - array['anulado_en', 'anulado_por', 'motivo_anulacion']) is distinct from (to_jsonb(old) - array['anulado_en', 'anulado_por', 'motivo_anulacion']) then
    raise exception 'Un movimiento de caja no se puede modificar: anúlelo con su motivo y registre el correcto.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
drop trigger if exists inmutable on public.movimientos_caja;
create trigger inmutable before update on public.movimientos_caja for each row execute function app.tg_movimiento_caja_inmutable();

do $$
declare t text;
begin
  foreach t in array array['caja_chica', 'movimientos_caja'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('drop trigger if exists sin_borrado on public.%I', t);
    execute format('create trigger sin_borrado before delete on public.%I for each row execute function app.tg_prohibir()', t);
    execute format('drop trigger if exists auditar on public.%I', t);
    execute format('create trigger auditar after insert or update on public.%I for each row execute function app.tg_auditar()', t);
    execute format('drop policy if exists leer on public.%I', t);
    execute format('create policy leer on public.%I for select to authenticated using (app.puede_ver_cocina(cocina_id))', t);
    -- Se escribe únicamente con las funciones de abajo
    execute format('revoke all on public.%I from anon, authenticated, service_role', t);
    execute format('grant select on public.%I to authenticated, service_role', t);
  end loop;
end $$;

-- Cada quien ve solo las cajas que las políticas le permiten (security_invoker)
create or replace view public.saldos_caja with (security_invoker = true) as
select c.cocina_id, c.fondo,
       coalesce(sum(case when m.tipo = 'entrega' then m.monto else -m.monto end), 0)::numeric(14,2) as saldo
  from public.caja_chica c
  left join public.movimientos_caja m on m.cocina_id = c.cocina_id and m.anulado_en is null
 group by c.cocina_id, c.fondo;
revoke all on public.saldos_caja from anon, authenticated, service_role;
grant select on public.saldos_caja to authenticated, service_role;

-- Entregar o retirar dinero. La primera entrega abre la caja y su monto queda como fondo.
create or replace function public.mover_caja(p_cocina uuid, p_tipo text, p_monto numeric, p_fecha date, p_detalle text default null)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  v_monto numeric := round(p_monto, 2);
  v_saldo numeric;
begin
  if not app.tiene_permiso('caja_chica.gestionar') or not app.puede_ver_cocina(p_cocina) then
    raise exception 'No tiene permiso para mover la caja chica.' using errcode = 'insufficient_privilege'; end if;
  if p_tipo is null or p_tipo not in ('entrega', 'retiro') then raise exception 'Indique si entrega o retira dinero.'; end if;
  if v_monto is null or v_monto <= 0 then raise exception 'El monto debe ser mayor que cero.'; end if;
  if p_fecha is null or p_fecha > (now() at time zone 'America/Santo_Domingo')::date then raise exception 'Indique la fecha; no puede ser futura.'; end if;

  if p_tipo = 'entrega' then
    insert into public.caja_chica (cocina_id, fondo, actualizado_por) values (p_cocina, v_monto, auth.uid()) on conflict (cocina_id) do nothing;
  end if;
  -- El bloqueo evita que dos movimientos a la vez usen el mismo dinero
  perform 1 from public.caja_chica where cocina_id = p_cocina for update;
  if not found then raise exception 'Esta cocina todavía no tiene caja chica.'; end if;
  select saldo into v_saldo from public.saldos_caja where cocina_id = p_cocina;
  if p_tipo = 'retiro' and v_monto > v_saldo then raise exception 'En la caja solo quedan RD$%.', v_saldo; end if;
  insert into public.movimientos_caja (cocina_id, tipo, monto, fecha, detalle, registrado_por)
  values (p_cocina, p_tipo, v_monto, p_fecha, nullif(trim(p_detalle), ''), auth.uid());
end $$;

create or replace function public.fijar_fondo_caja(p_cocina uuid, p_fondo numeric)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not app.tiene_permiso('caja_chica.gestionar') or not app.puede_ver_cocina(p_cocina) then
    raise exception 'No tiene permiso para cambiar el fondo.' using errcode = 'insufficient_privilege'; end if;
  if p_fondo is null or round(p_fondo, 2) <= 0 then raise exception 'El fondo debe ser mayor que cero.'; end if;
  update public.caja_chica set fondo = round(p_fondo, 2), actualizado_por = auth.uid(), actualizado_en = now() where cocina_id = p_cocina;
  if not found then raise exception 'Esta cocina todavía no tiene caja chica.'; end if;
end $$;

-- El encargado registra un gasto de SU cocina. El teléfono propone el id: si se repite el envío por mala señal, no se anota dos veces.
create or replace function public.registrar_gasto_caja(p_id uuid, p_monto numeric, p_fecha date, p_detalle text, p_ruta text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  v_enc uuid := app.encargado_actual();
  v_cocina uuid;
  v_monto numeric := round(p_monto, 2);
  v_saldo numeric;
  v_hoy date := (now() at time zone 'America/Santo_Domingo')::date;
begin
  if v_enc is null then raise exception 'Solo el encargado de la cocina puede registrar gastos de caja chica.' using errcode = 'insufficient_privilege'; end if;
  select cocina_id into v_cocina from public.encargados where id = v_enc;
  if p_id is null then raise exception 'Falta el número del gasto.'; end if;
  if v_monto is null or v_monto <= 0 then raise exception 'El monto debe ser mayor que cero.'; end if;
  if coalesce(trim(p_detalle), '') = '' then raise exception 'Escriba en qué se gastó.'; end if;
  if p_fecha is null or p_fecha > v_hoy then raise exception 'La fecha del gasto no puede ser futura.'; end if;
  if p_fecha < v_hoy - 90 then raise exception 'La fecha del gasto es de hace más de 90 días. Revísela.'; end if;
  if p_ruta is null or p_ruta not like v_cocina::text || '/%' then raise exception 'Falta la foto del recibo.'; end if;

  perform 1 from public.caja_chica where cocina_id = v_cocina for update;
  if not found then raise exception 'Su cocina todavía no tiene caja chica.'; end if;
  if exists (select 1 from public.movimientos_caja where id = p_id and encargado_id = v_enc) then return; end if;
  select saldo into v_saldo from public.saldos_caja where cocina_id = v_cocina;
  if v_monto > v_saldo then raise exception 'En la caja solo quedan RD$%. Revise el monto o pida a administración que reponga dinero.', v_saldo; end if;
  insert into public.movimientos_caja (id, cocina_id, tipo, monto, fecha, detalle, ruta_foto, encargado_id, registrado_por)
  values (p_id, v_cocina, 'gasto', v_monto, p_fecha, left(trim(p_detalle), 300), p_ruta, v_enc, auth.uid());
end $$;

create or replace function public.anular_movimiento_caja(p_id uuid, p_motivo text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  m public.movimientos_caja;
  v_saldo numeric;
begin
  if not app.tiene_permiso('caja_chica.gestionar') then raise exception 'No tiene permiso para anular movimientos de caja chica.' using errcode = 'insufficient_privilege'; end if;
  select * into m from public.movimientos_caja where id = p_id;
  if not found or not app.puede_ver_cocina(m.cocina_id) then raise exception 'Movimiento no encontrado.' using errcode = 'no_data_found'; end if;
  -- Mismo orden de bloqueo que al registrar; se relee por si otra persona lo anuló mientras tanto
  perform 1 from public.caja_chica where cocina_id = m.cocina_id for update;
  select * into m from public.movimientos_caja where id = p_id;
  if m.anulado_en is not null then raise exception 'Este movimiento ya está anulado.'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Indique el motivo de la anulación.'; end if;
  select saldo into v_saldo from public.saldos_caja where cocina_id = m.cocina_id;
  if m.tipo = 'entrega' and m.monto > v_saldo then raise exception 'No se puede anular esta entrega: parte de ese dinero ya se gastó. En la caja quedan RD$%.', v_saldo; end if;
  perform set_config('app.motivo', trim(p_motivo), true);
  update public.movimientos_caja set anulado_en = now(), anulado_por = auth.uid(), motivo_anulacion = trim(p_motivo) where id = p_id;
  perform set_config('app.motivo', '', true);
end $$;

revoke execute on function public.mover_caja(uuid, text, numeric, date, text), public.fijar_fondo_caja(uuid, numeric),
  public.registrar_gasto_caja(uuid, numeric, date, text, text), public.anular_movimiento_caja(uuid, text) from public, anon;
grant execute on function public.mover_caja(uuid, text, numeric, date, text), public.fijar_fondo_caja(uuid, numeric),
  public.registrar_gasto_caja(uuid, numeric, date, text, text), public.anular_movimiento_caja(uuid, text) to authenticated;

-- Fotos de recibos: privadas, en {cocina_id}/{archivo}. Sin UPDATE ni DELETE: nadie las sustituye.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('caja-chica', 'caja-chica', false, 15728640, array['image/jpeg', 'image/png']) on conflict (id) do nothing;
drop policy if exists "caja chica: leer por cocina" on storage.objects;
create policy "caja chica: leer por cocina" on storage.objects for select to authenticated
  using (bucket_id = 'caja-chica' and app.puede_ver_cocina(((storage.foldername(name))[1])::uuid));
drop policy if exists "caja chica: subir encargado" on storage.objects;
create policy "caja chica: subir encargado" on storage.objects for insert to authenticated
  with check (bucket_id = 'caja-chica' and app.encargado_actual() is not null and app.puede_ver_cocina(((storage.foldername(name))[1])::uuid));

notify pgrst, 'reload schema';
