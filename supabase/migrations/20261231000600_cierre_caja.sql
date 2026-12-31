-- =====================================================================
-- Cierre semanal y reposición de la caja chica
-- - cierres_caja: el encargado cuenta el efectivo y manda una foto. No se borra ni se edita: solo se revisa, una vez.
-- - Lo que debía haber se calcula solo, con el dinero y las facturas recibidas hasta el momento del conteo.
--   Mientras no se revise, cambia si una factura se corrige; al revisarlo queda fijo.
-- - Al revisar se puede ajustar la caja a lo contado: queda como «sobrante» o «faltante» en los movimientos.
-- - caja_chica.aviso: con ese dinero o menos, la caja está por reponer. Vacío = la quinta parte del fondo.
-- Necesita facturas-a-caja-chica.sql. Se puede correr más de una vez sin dañar nada.
-- =====================================================================

alter table public.caja_chica add column if not exists aviso numeric(14,2) check (aviso >= 0);
alter table public.movimientos_caja drop constraint if exists movimientos_caja_tipo_check;
alter table public.movimientos_caja add constraint movimientos_caja_tipo_check check (tipo in ('entrega', 'retiro', 'gasto', 'sobrante', 'faltante'));

create or replace view public.saldos_caja with (security_invoker = true) as
select c.cocina_id, c.fondo,
       (coalesce((select sum(case when m.tipo in ('entrega', 'sobrante') then m.monto else -m.monto end) from public.movimientos_caja m where m.cocina_id = c.cocina_id and m.anulado_en is null), 0)
        - coalesce((select sum(f.monto) from public.facturas_caja f where f.cocina_id = c.cocina_id), 0))::numeric(14,2) as saldo,
       c.desde,
       coalesce(c.aviso, round(c.fondo * 0.2, 2))::numeric(14,2) as aviso
  from public.caja_chica c;

create table if not exists public.cierres_caja (
  id uuid primary key,
  cocina_id uuid not null references public.caja_chica(cocina_id),
  encargado_id uuid not null references public.encargados(id),
  contado numeric(14,2) not null check (contado >= 0),
  ruta_foto text unique,
  nota text,
  creado_en timestamptz not null default now(),
  revisado_en timestamptz,
  revisado_por uuid references public.usuarios(id),
  esperado_final numeric(14,2),
  ajustado boolean not null default false,
  nota_revision text,
  check (ruta_foto is not null or contado = 0),
  check ((revisado_en is null) = (esperado_final is null))
);
create index if not exists cierres_caja_cocina on public.cierres_caja (cocina_id, creado_en desc);

create or replace function app.tg_cierre_caja_inmutable() returns trigger
language plpgsql as $$
begin
  if old.revisado_en is not null
     or (to_jsonb(new) - array['revisado_en', 'revisado_por', 'esperado_final', 'ajustado', 'nota_revision'])
        is distinct from (to_jsonb(old) - array['revisado_en', 'revisado_por', 'esperado_final', 'ajustado', 'nota_revision']) then
    raise exception 'Un cierre de caja no se puede modificar: el encargado puede enviar otro conteo.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
drop trigger if exists inmutable on public.cierres_caja;
create trigger inmutable before update on public.cierres_caja for each row execute function app.tg_cierre_caja_inmutable();

alter table public.cierres_caja enable row level security;
alter table public.cierres_caja force row level security;
drop trigger if exists sin_borrado on public.cierres_caja;
create trigger sin_borrado before delete on public.cierres_caja for each row execute function app.tg_prohibir();
drop trigger if exists auditar on public.cierres_caja;
create trigger auditar after insert or update on public.cierres_caja for each row execute function app.tg_auditar();
drop policy if exists leer on public.cierres_caja;
create policy leer on public.cierres_caja for select to authenticated using (app.puede_ver_cocina(cocina_id));
revoke all on public.cierres_caja from anon, authenticated, service_role;
grant select on public.cierres_caja to authenticated, service_role;

-- Cuándo llegó la primera foto de una factura: si después del conteo se mandó una foto mejor, el gasto sigue siendo de antes.
create or replace view public.facturas_caja_origen with (security_invoker = true) as
with recursive cadena as (
  select fc.documento_id, fc.recibido_en as origen, f.reemplaza_factura_id as anterior, 1 as n
    from public.facturas_caja fc left join public.facturas f on f.id = fc.factura_id
  union all
  select k.documento_id, least(k.origen, e.recibido_en), f.reemplaza_factura_id, k.n + 1
    from cadena k
    join public.facturas f on f.id = k.anterior
    join public.documentos d on d.id = f.documento_id
    join public.envios e on e.id = d.envio_id
   where k.n < 20
)
select fc.cocina_id, fc.documento_id, fc.monto, o.origen,
       (not fc.reemplazada and (fc.factura_id is null or fc.estado = 'posible_duplicado' or (fc.total is null and fc.estado <> 'rechazada'))) as pendiente
  from public.facturas_caja fc
  join (select documento_id, min(origen) as origen from cadena group by documento_id) o on o.documento_id = fc.documento_id;
revoke all on public.facturas_caja_origen from anon, authenticated, service_role;
grant select on public.facturas_caja_origen to authenticated, service_role;

create or replace view public.cierres_caja_resultado with (security_invoker = true) as
select c.id, c.cocina_id, c.contado, c.ruta_foto, c.nota, c.creado_en, c.revisado_en, c.ajustado, c.nota_revision,
       coalesce(c.esperado_final, m.total - f.total)::numeric(14,2) as esperado,
       case when c.revisado_en is null then f.pendientes else 0 end::int as pendientes
  from public.cierres_caja c
  cross join lateral (
    -- Lo ya revisado no se vuelve a calcular. Una entrega anotada tarde, con fecha de un día anterior, ya estaba en la caja al contar
    select coalesce(sum(case when m.tipo in ('entrega', 'sobrante') then m.monto else -m.monto end), 0) as total
      from public.movimientos_caja m
     where c.revisado_en is null and m.cocina_id = c.cocina_id and m.anulado_en is null
       and (m.creado_en <= c.creado_en or m.fecha < (c.creado_en at time zone 'America/Santo_Domingo')::date)) m
  cross join lateral (
    select coalesce(sum(o.monto), 0) as total, count(*) filter (where o.pendiente) as pendientes
      from public.facturas_caja_origen o where c.revisado_en is null and o.cocina_id = c.cocina_id and o.origen <= c.creado_en) f;
revoke all on public.cierres_caja_resultado from anon, authenticated, service_role;
grant select on public.cierres_caja_resultado to authenticated, service_role;

-- El encargado manda el conteo de SU cocina. El teléfono propone el id: si se repite por mala señal, no se guarda dos veces.
create or replace function public.enviar_cierre_caja(p_id uuid, p_contado numeric, p_ruta text, p_nota text default null)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  v_enc uuid := app.encargado_actual();
  v_cocina uuid;
begin
  if v_enc is null then raise exception 'Solo el encargado de la cocina puede cerrar su caja.' using errcode = 'insufficient_privilege'; end if;
  select cocina_id into v_cocina from public.encargados where id = v_enc;
  if p_id is null then raise exception 'Falta el número del cierre.'; end if;
  if p_contado is null or p_contado < 0 then raise exception 'Escriba cuánto efectivo contó.'; end if;
  if round(p_contado, 2) > 0 and p_ruta is null then raise exception 'Falta la foto del efectivo.'; end if;
  if p_ruta is not null and p_ruta not like v_cocina::text || '/%' then raise exception 'La foto no es de su cocina.'; end if;
  perform 1 from public.caja_chica where cocina_id = v_cocina for update;
  if not found then raise exception 'Su cocina todavía no tiene caja chica.'; end if;
  if exists (select 1 from public.cierres_caja where id = p_id and encargado_id = v_enc) then return; end if;
  insert into public.cierres_caja (id, cocina_id, encargado_id, contado, ruta_foto, nota)
  values (p_id, v_cocina, v_enc, round(p_contado, 2), p_ruta, left(nullif(trim(p_nota), ''), 300));
end $$;

-- p_esperado es lo que la persona vio en pantalla: si una factura cambió mientras tanto, se le avisa en vez de guardar otro número.
create or replace function public.revisar_cierre_caja(p_id uuid, p_esperado numeric, p_ajustar boolean, p_nota text default null)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  r record;
  v_dif numeric;
begin
  if not app.tiene_permiso('caja_chica.gestionar') then raise exception 'No tiene permiso para revisar cierres de caja.' using errcode = 'insufficient_privilege'; end if;
  select cocina_id into r from public.cierres_caja where id = p_id;
  if not found or not app.puede_ver_cocina(r.cocina_id) then raise exception 'Cierre no encontrado.' using errcode = 'no_data_found'; end if;
  perform 1 from public.caja_chica where cocina_id = r.cocina_id for update;
  select * into r from public.cierres_caja_resultado where id = p_id;
  if r.revisado_en is not null then raise exception 'Este cierre ya está revisado.'; end if;
  if r.esperado is distinct from round(p_esperado, 2) then raise exception 'Los números de esta caja cambiaron. Recargue la página y revise de nuevo.'; end if;
  v_dif := r.contado - r.esperado;
  if coalesce(p_ajustar, false) and v_dif <> 0 then
    if r.pendientes > 0 then raise exception 'Todavía hay facturas sin leer o sin decidir de esa fecha. Revíselas antes de ajustar la caja.'; end if;
    if exists (select 1 from public.cierres_caja c where c.cocina_id = r.cocina_id and c.creado_en > r.creado_en) then
      raise exception 'Hay un conteo más nuevo de esta cocina. Ajuste con ese.'; end if;
    insert into public.movimientos_caja (cocina_id, tipo, monto, fecha, detalle, registrado_por)
    values (r.cocina_id, case when v_dif > 0 then 'sobrante' else 'faltante' end, abs(v_dif), (now() at time zone 'America/Santo_Domingo')::date,
            'Cierre del ' || to_char(r.creado_en at time zone 'America/Santo_Domingo', 'DD/MM/YYYY'), auth.uid());
  end if;
  update public.cierres_caja set revisado_en = now(), revisado_por = auth.uid(), esperado_final = r.esperado,
         ajustado = coalesce(p_ajustar, false) and v_dif <> 0, nota_revision = left(nullif(trim(p_nota), ''), 300) where id = p_id;
end $$;

create or replace function public.configurar_caja(p_cocina uuid, p_fondo numeric, p_aviso numeric)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not app.tiene_permiso('caja_chica.gestionar') or not app.puede_ver_cocina(p_cocina) then
    raise exception 'No tiene permiso para cambiar la caja.' using errcode = 'insufficient_privilege'; end if;
  if p_fondo is null or round(p_fondo, 2) <= 0 then raise exception 'El fondo debe ser mayor que cero.'; end if;
  if p_aviso < 0 or p_aviso >= p_fondo then raise exception 'El monto del aviso debe ser menor que el fondo.'; end if;
  update public.caja_chica set fondo = round(p_fondo, 2), aviso = round(p_aviso, 2), actualizado_por = auth.uid(), actualizado_en = now() where cocina_id = p_cocina;
  if not found then raise exception 'Esta cocina todavía no tiene caja chica.'; end if;
end $$;

revoke execute on function public.enviar_cierre_caja(uuid, numeric, text, text), public.revisar_cierre_caja(uuid, numeric, boolean, text), public.configurar_caja(uuid, numeric, numeric) from public, anon;
grant execute on function public.enviar_cierre_caja(uuid, numeric, text, text), public.revisar_cierre_caja(uuid, numeric, boolean, text), public.configurar_caja(uuid, numeric, numeric) to authenticated;

-- El encargado vuelve a poder subir fotos, ahora del efectivo contado
drop policy if exists "caja chica: subir encargado" on storage.objects;
create policy "caja chica: subir encargado" on storage.objects for insert to authenticated
  with check (bucket_id = 'caja-chica' and app.encargado_actual() is not null and app.puede_ver_cocina(((storage.foldername(name))[1])::uuid));

notify pgrst, 'reload schema';
