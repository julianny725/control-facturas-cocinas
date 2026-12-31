-- =====================================================================
-- Las facturas de los encargados caen solas en la caja chica de su cocina
-- - documentos.destino: 'caja_chica' (lo que envía el encargado) o 'suplidor' (lo que maneja administración).
-- - El saldo se calcula de las facturas mismas: si se corrige, aprueba o rechaza una, la caja cambia sola.
-- - Cuentan las facturas recibidas desde la fecha en que se abrió la caja.
-- - No cuentan: las rechazadas, los posibles duplicados sin decidir y las fotos reemplazadas por una nueva.
-- - El saldo puede quedar en negativo: el encargado gastó más de lo que tenía.
-- - Ya no hay un registro de gastos aparte.
-- Necesita caja-chica.sql. Se puede correr más de una vez sin dañar nada.
-- =====================================================================

alter table public.documentos add column if not exists destino text not null default 'caja_chica' check (destino in ('caja_chica', 'suplidor'));

-- Un encargado no puede sacar su factura de la caja chica
create or replace function app.tg_destino_encargado() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if app.encargado_actual() is not null then new.destino := 'caja_chica'; end if;
  return new;
end $$;
drop trigger if exists destino_encargado on public.documentos;
create trigger destino_encargado before insert on public.documentos for each row execute function app.tg_destino_encargado();

alter table public.caja_chica add column if not exists desde date;
update public.caja_chica c set desde = coalesce((select min(m.fecha) from public.movimientos_caja m where m.cocina_id = c.cocina_id), (now() at time zone 'America/Santo_Domingo')::date)
 where desde is null;
alter table public.caja_chica alter column desde set not null;

create or replace view public.facturas_caja with (security_invoker = true) as
select x.documento_id, x.cocina_id, x.factura_id, x.codigo, x.proveedor, x.estado, x.recibido_en, x.fecha, x.total, x.reemplazada,
       case when x.factura_id is null or x.reemplazada or x.estado in ('rechazada', 'posible_duplicado') then 0 else coalesce(x.total, 0) end::numeric(14,2) as monto
  from (
    select d.id as documento_id, d.cocina_id, f.id as factura_id, f.codigo, f.nombre_proveedor as proveedor, f.estado::text as estado, e.recibido_en,
           (e.recibido_en at time zone 'America/Santo_Domingo')::date as fecha,
           coalesce(f.total_aprobado, f.total_ocr) as total,
           coalesce(f.estado <> 'aprobada' and exists (
             select 1 from public.facturas r where r.reemplaza_factura_id = f.id and r.estado not in ('rechazada', 'posible_duplicado')), false) as reemplazada
      from public.caja_chica c
      join public.documentos d on d.cocina_id = c.cocina_id and d.destino = 'caja_chica'
      join public.envios e on e.id = d.envio_id
      left join public.facturas f on f.documento_id = d.id
     where (e.recibido_en at time zone 'America/Santo_Domingo')::date >= c.desde
  ) x;
revoke all on public.facturas_caja from anon, authenticated, service_role;
grant select on public.facturas_caja to authenticated, service_role;

create or replace view public.saldos_caja with (security_invoker = true) as
select c.cocina_id, c.fondo,
       (coalesce((select sum(case when m.tipo = 'entrega' then m.monto else -m.monto end) from public.movimientos_caja m where m.cocina_id = c.cocina_id and m.anulado_en is null), 0)
        - coalesce((select sum(f.monto) from public.facturas_caja f where f.cocina_id = c.cocina_id), 0))::numeric(14,2) as saldo,
       c.desde
  from public.caja_chica c;

-- Igual que antes, pero la primera entrega fija también desde qué fecha se descuentan las facturas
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
    insert into public.caja_chica (cocina_id, fondo, desde, actualizado_por) values (p_cocina, v_monto, p_fecha, auth.uid()) on conflict (cocina_id) do nothing;
  end if;
  -- El bloqueo evita que dos movimientos a la vez usen el mismo dinero
  perform 1 from public.caja_chica where cocina_id = p_cocina for update;
  if not found then raise exception 'Esta cocina todavía no tiene caja chica.'; end if;
  select saldo into v_saldo from public.saldos_caja where cocina_id = p_cocina;
  if p_tipo = 'retiro' and v_monto > v_saldo then raise exception 'En la caja solo quedan RD$%.', greatest(v_saldo, 0); end if;
  insert into public.movimientos_caja (cocina_id, tipo, monto, fecha, detalle, registrado_por)
  values (p_cocina, p_tipo, v_monto, p_fecha, nullif(trim(p_detalle), ''), auth.uid());
end $$;

-- Una entrega mal escrita se puede anular aunque ya haya facturas: el saldo puede ser negativo
create or replace function public.anular_movimiento_caja(p_id uuid, p_motivo text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare m public.movimientos_caja;
begin
  if not app.tiene_permiso('caja_chica.gestionar') then raise exception 'No tiene permiso para anular movimientos de caja chica.' using errcode = 'insufficient_privilege'; end if;
  select * into m from public.movimientos_caja where id = p_id for update;
  if not found or not app.puede_ver_cocina(m.cocina_id) then raise exception 'Movimiento no encontrado.' using errcode = 'no_data_found'; end if;
  if m.anulado_en is not null then raise exception 'Este movimiento ya está anulado.'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Indique el motivo de la anulación.'; end if;
  perform set_config('app.motivo', trim(p_motivo), true);
  update public.movimientos_caja set anulado_en = now(), anulado_por = auth.uid(), motivo_anulacion = trim(p_motivo) where id = p_id;
  perform set_config('app.motivo', '', true);
end $$;

-- Pasar una factura de caja chica a suplidores, o al revés. Queda en el historial.
create or replace function public.cambiar_destino_documento(p_documento uuid, p_destino text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  d public.documentos;
  v_pagada boolean := false;
begin
  if not app.tiene_permiso('caja_chica.gestionar') then raise exception 'No tiene permiso para cambiar a dónde va la factura.' using errcode = 'insufficient_privilege'; end if;
  if p_destino is null or p_destino not in ('caja_chica', 'suplidor') then raise exception 'Indique si la factura va a caja chica o a suplidores.'; end if;
  select * into d from public.documentos where id = p_documento for update;
  if not found or not app.puede_ver_cocina(d.cocina_id) then raise exception 'Documento no encontrado.' using errcode = 'no_data_found'; end if;
  if p_destino = 'caja_chica' and to_regclass('public.pagos_factura') is not null then
    execute 'select exists (select 1 from public.pagos_factura p join public.facturas f on f.id = p.factura_id where f.documento_id = $1 and p.anulado_en is null)' into v_pagada using p_documento;
    if v_pagada then raise exception 'La factura tiene un pago en Cuentas por pagar. Anule ese pago antes de pasarla a caja chica.'; end if;
  end if;
  update public.documentos set destino = p_destino where id = p_documento and destino <> p_destino;
end $$;
revoke execute on function public.cambiar_destino_documento(uuid, text) from public, anon;
grant execute on function public.cambiar_destino_documento(uuid, text) to authenticated;

-- El registro de gastos aparte se retira: la foto de la factura ya es el gasto
drop function if exists public.registrar_gasto_caja(uuid, numeric, date, text, text);
drop policy if exists "caja chica: subir encargado" on storage.objects;

notify pgrst, 'reload schema';
