-- =====================================================================
-- FASE 13 · Cierre semanal y expedientes
-- - resumen_periodo(): lo recibido, lo pendiente y lo que llegó fuera del corte.
-- - cerrar_periodo(): cierre administrativo. Con pendientes exige justificación expresa.
-- - decidir_factura_excepcion(): decidir una factura de un período cerrado queda como operación
--   adicional autorizada (tabla excepciones_periodo), nunca como edición silenciosa.
-- - expedientes: registro de cada PDF/Excel generado (no se borra ni se modifica).
-- =====================================================================

-- ---------- Resumen de un período ----------
create or replace function public.resumen_periodo(p_periodo uuid)
returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  p public.periodos_semanales;
  r jsonb;
begin
  if not (app.tiene_permiso('periodos.gestionar') or app.tiene_permiso('expedientes.generar') or app.tiene_permiso('reportes.ver')) then
    raise exception 'No tiene permiso para ver los cortes.' using errcode = 'insufficient_privilege';
  end if;
  select * into p from public.periodos_semanales where id = p_periodo;
  if not found then raise exception 'Período no encontrado.' using errcode = 'no_data_found'; end if;

  with docs as (
    select d.id, d.cocina_id, e.fuera_de_plazo,
           exists (select 1 from public.facturas f where f.documento_id = d.id) as leido
      from public.documentos d join public.envios e on e.id = d.envio_id
     where e.periodo_id = p_periodo and app.puede_ver_cocina(d.cocina_id)
  ), fact as (
    select f.cocina_id, f.estado from public.facturas f
     where f.periodo_id = p_periodo and app.puede_ver_cocina(f.cocina_id)
  ), cocinas_v as (
    select c.id from public.cocinas c where c.activa and app.puede_ver_cocina(c.id)
  )
  select jsonb_build_object(
    'periodo', jsonb_build_object('id', p.id, 'apertura', p.apertura, 'cierre', p.cierre, 'estado', p.estado,
                                  'cerrado_en', p.cerrado_en, 'cierre_con_pendientes', p.cierre_con_pendientes, 'justificacion', p.justificacion_cierre),
    'cocinas', coalesce(jsonb_agg(jsonb_build_object(
      'cocina_id', c.id,
      'documentos', (select count(*) from docs where docs.cocina_id = c.id),
      'fuera_de_plazo', (select count(*) from docs where docs.cocina_id = c.id and docs.fuera_de_plazo),
      'sin_leer', (select count(*) from docs where docs.cocina_id = c.id and not docs.leido),
      'facturas', (select count(*) from fact where fact.cocina_id = c.id),
      'aprobadas', (select count(*) from fact where fact.cocina_id = c.id and fact.estado = 'aprobada'),
      'rechazadas', (select count(*) from fact where fact.cocina_id = c.id and fact.estado = 'rechazada'),
      'pendientes', (select count(*) from fact where fact.cocina_id = c.id and fact.estado = 'pendiente_revision'),
      'observadas', (select count(*) from fact where fact.cocina_id = c.id and fact.estado not in ('aprobada', 'rechazada', 'pendiente_revision')),
      'encargados_activos', (select count(*) from public.encargados en where en.cocina_id = c.id and en.estado_acceso = 'activo' and en.fecha_registro <= p.cierre),
      'encargados_sin_envio', (select count(*) from public.encargados en where en.cocina_id = c.id and en.estado_acceso = 'activo' and en.fecha_registro <= p.cierre
                                 and not exists (select 1 from public.envios e where e.encargado_id = en.id and e.periodo_id = p_periodo and e.cantidad_archivos > 0))
    )), '[]'::jsonb)
  ) into r
  from cocinas_v c;
  return r;
end $$;

-- Cuenta lo que aún no tiene decisión administrativa en el período (todas las cocinas).
create or replace function app.pendientes_periodo(p_periodo uuid)
returns int
language sql stable security definer set search_path = public, extensions as $$
  select (
    (select count(*) from public.facturas f where f.periodo_id = p_periodo and f.estado not in ('aprobada', 'rechazada'))
    + (select count(*) from public.documentos d join public.envios e on e.id = d.envio_id
        where e.periodo_id = p_periodo and not exists (select 1 from public.facturas f where f.documento_id = d.id))
  )::int
$$;

-- ---------- Cierre administrativo ----------
create or replace function public.cerrar_periodo(p_periodo uuid, p_justificacion text default null)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  p public.periodos_semanales;
  v_pend int;
  v_just text := nullif(trim(coalesce(p_justificacion, '')), '');
begin
  if not app.tiene_permiso('periodos.gestionar') then
    raise exception 'No tiene permiso para cerrar semanas.' using errcode = 'insufficient_privilege';
  end if;
  select * into p from public.periodos_semanales where id = p_periodo for update;
  if not found then raise exception 'Período no encontrado.' using errcode = 'no_data_found'; end if;
  if p.estado = 'cerrado' then raise exception 'Esta semana ya está cerrada.'; end if;
  if now() < p.cierre then
    raise exception 'La semana sigue abierta: la recepción termina el %.', to_char(p.cierre at time zone 'America/Santo_Domingo', 'DD/MM/YYYY HH24:MI');
  end if;
  v_pend := app.pendientes_periodo(p_periodo);
  if v_pend > 0 and (v_just is null or length(v_just) < 10) then
    raise exception 'Hay % documento(s) sin decisión. Para cerrar igualmente escriba una justificación (mínimo 10 caracteres).', v_pend
      using errcode = 'check_violation';
  end if;
  perform set_config('app.motivo', coalesce(v_just, 'Cierre semanal sin pendientes'), true);
  update public.periodos_semanales
     set estado = 'cerrado', cerrado_por = auth.uid(), cerrado_en = now(),
         cierre_con_pendientes = v_pend > 0, justificacion_cierre = case when v_pend > 0 then v_just end
   where id = p_periodo;
  return jsonb_build_object('periodo', p_periodo, 'pendientes', v_pend);
end $$;

-- ---------- Excepciones posteriores al cierre ----------
create table public.excepciones_periodo (
  id uuid primary key default gen_random_uuid(),
  periodo_id uuid not null references public.periodos_semanales(id),
  factura_id uuid not null references public.facturas(id),
  cocina_id uuid not null references public.cocinas(id),
  estado_anterior app.estado_documento not null,
  estado_nuevo app.estado_documento not null,
  motivo text not null check (length(trim(motivo)) >= 10),
  autorizado_por uuid not null default auth.uid() references public.usuarios(id),
  creado_en timestamptz not null default now()
);
create index on public.excepciones_periodo (periodo_id);
alter table public.excepciones_periodo enable row level security;
alter table public.excepciones_periodo force row level security;
create policy leer on public.excepciones_periodo for select to authenticated using (app.puede_ver_cocina(cocina_id) and app.es_personal_administrativo());
create trigger sin_borrado before update or delete on public.excepciones_periodo for each row execute function app.tg_prohibir();
create trigger auditar after insert on public.excepciones_periodo for each row execute function app.tg_auditar();

create or replace function public.decidir_factura_excepcion(
  p_factura uuid, p_estado app.estado_documento, p_total_aprobado numeric, p_motivo text, p_motivo_excepcion text
) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  f public.facturas;
  per public.periodos_semanales;
begin
  select * into f from public.facturas where id = p_factura;
  if not found or not app.puede_ver_cocina(f.cocina_id) then
    raise exception 'Factura no encontrada.' using errcode = 'no_data_found';
  end if;
  select * into per from public.periodos_semanales where id = f.periodo_id;
  if per.estado is distinct from 'cerrado' then
    raise exception 'La factura no pertenece a un período cerrado: use la decisión normal.';
  end if;
  if not app.tiene_permiso('periodos.gestionar') then
    raise exception 'Solo quien gestiona los cortes puede autorizar una excepción en una semana cerrada.' using errcode = 'insufficient_privilege';
  end if;
  if length(trim(coalesce(p_motivo_excepcion, ''))) < 10 then
    raise exception 'Explique la excepción (mínimo 10 caracteres).';
  end if;
  insert into public.excepciones_periodo (periodo_id, factura_id, cocina_id, estado_anterior, estado_nuevo, motivo)
  values (per.id, f.id, f.cocina_id, f.estado, p_estado, trim(p_motivo_excepcion));
  perform set_config('app.excepcion_autorizada', 'si', true);
  perform public.decidir_factura(p_factura, p_estado, p_total_aprobado, p_motivo);
  perform set_config('app.excepcion_autorizada', '', true);
end $$;

-- ---------- Expedientes generados ----------
create table public.expedientes (
  id uuid primary key default gen_random_uuid(),
  periodo_id uuid not null references public.periodos_semanales(id),
  cocina_id uuid references public.cocinas(id),          -- null = consolidado de las cocinas
  tipo text not null check (tipo in ('completo', 'aprobadas', 'observadas', 'resumen', 'excel')),
  ruta_storage text not null unique,
  sha256 text not null,
  tamano_bytes bigint not null check (tamano_bytes > 0),
  paginas integer,
  facturas integer not null default 0,
  al_cierre boolean not null default false,
  generado_por uuid not null default auth.uid() references public.usuarios(id),
  generado_en timestamptz not null default now()
);
create index on public.expedientes (periodo_id, generado_en desc);
alter table public.expedientes enable row level security;
alter table public.expedientes force row level security;
create policy leer on public.expedientes for select to authenticated
  using (app.es_personal_administrativo() and (cocina_id is null or app.puede_ver_cocina(cocina_id)));
create policy generar on public.expedientes for insert to authenticated
  with check (app.tiene_permiso('expedientes.generar') and generado_por = auth.uid()
              and (cocina_id is null or app.puede_ver_cocina(cocina_id)) and ruta_storage like periodo_id::text || '/%');
create trigger sin_borrado before update or delete on public.expedientes for each row execute function app.tg_prohibir();
create trigger auditar after insert on public.expedientes for each row execute function app.tg_auditar();

-- Archivo del expediente: {periodo_id}/{cocina_id|consolidado}/{archivo}. Sin UPDATE ni DELETE.
create policy "expedientes: generar" on storage.objects for insert to authenticated
  with check (bucket_id = 'expedientes' and app.tiene_permiso('expedientes.generar'));

-- ---------- Permisos ----------
grant select on public.excepciones_periodo, public.expedientes to authenticated;
grant insert on public.expedientes to authenticated;
grant select, insert on public.excepciones_periodo, public.expedientes to service_role;
revoke all on function public.resumen_periodo(uuid) from anon, public;
revoke all on function public.cerrar_periodo(uuid, text) from anon, public;
revoke all on function public.decidir_factura_excepcion(uuid, app.estado_documento, numeric, text, text) from anon, public;
revoke all on function app.pendientes_periodo(uuid) from anon, public;
grant execute on function public.resumen_periodo(uuid) to authenticated;
grant execute on function public.cerrar_periodo(uuid, text) to authenticated;
grant execute on function public.decidir_factura_excepcion(uuid, app.estado_documento, numeric, text, text) to authenticated;
