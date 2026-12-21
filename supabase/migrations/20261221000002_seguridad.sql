-- =====================================================================
-- FASE 2 · Permisos, RLS, historial inalterable y protección de períodos
-- =====================================================================

-- ---------- Funciones de contexto (security definer: leen tablas sin RLS) ----------
create or replace function app.rol_actual() returns text
language sql stable security definer set search_path = public, extensions as $$
  select rol_id from public.usuarios where id = auth.uid() and activo
$$;

create or replace function app.tiene_permiso(p text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select coalesce(
    (select up.concedido from public.usuario_permisos up where up.usuario_id = auth.uid() and up.permiso_id = p),
    exists (
      select 1 from public.usuarios u
      join public.rol_permisos rp on rp.rol_id = u.rol_id
      where u.id = auth.uid() and u.activo and rp.permiso_id = p
    )
  ) and exists (select 1 from public.usuarios where id = auth.uid() and activo)
$$;

create or replace function app.es_personal_administrativo() returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select coalesce(app.rol_actual() in ('administrador_general', 'auditor', 'asistente_administrativo'), false)
$$;

create or replace function app.encargado_actual() returns uuid
language sql stable security definer set search_path = public, extensions as $$
  select e.id from public.encargados e
  join public.usuarios u on u.id = e.usuario_id
  where e.usuario_id = auth.uid() and e.estado_acceso = 'activo' and u.activo
$$;

create or replace function app.puede_ver_cocina(c uuid) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select case
    when app.rol_actual() = 'encargado_cocina' then exists (
      select 1 from public.encargados e
      where e.usuario_id = auth.uid() and e.cocina_id = c and e.estado_acceso = 'activo')
    when app.es_personal_administrativo() then
      app.tiene_permiso('cocinas.ver_todas')
      or exists (select 1 from public.usuario_cocinas uc where uc.usuario_id = auth.uid() and uc.cocina_id = c)
    else false
  end
$$;

-- ---------- Registro de actividad con cadena de hashes ----------
create or replace function app.registrar_actividad(
  p_accion text, p_entidad text, p_entidad_id text, p_cocina uuid,
  p_anterior jsonb, p_nuevo jsonb, p_motivo text default null
) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_prev text;
  v_ahora timestamptz := clock_timestamp();
  v_actor uuid := auth.uid();
  v_rol text := app.rol_actual();
  v_motivo text := coalesce(p_motivo, nullif(current_setting('app.motivo', true), ''));
begin
  perform pg_advisory_xact_lock(hashtext('public.actividad'));
  select hash into v_prev from public.actividad order by id desc limit 1;
  insert into public.actividad (ocurrido_en, actor_id, actor_rol, accion, entidad, entidad_id, cocina_id, motivo, estado_anterior, estado_nuevo, hash_anterior, hash)
  values (v_ahora, v_actor, v_rol, p_accion, p_entidad, p_entidad_id, p_cocina, v_motivo, p_anterior, p_nuevo, v_prev,
    encode(digest(concat_ws('|', v_prev, v_ahora::text, v_actor::text, p_accion, p_entidad, p_entidad_id, p_anterior::text, p_nuevo::text, v_motivo), 'sha256'), 'hex'));
end $$;

create or replace function app.tg_auditar() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_cocina uuid;
  v_fila jsonb := to_jsonb(coalesce(new, old));
begin
  v_cocina := case
    when tg_table_name = 'cocinas' then (v_fila->>'id')::uuid
    when v_fila ? 'cocina_id' then nullif(v_fila->>'cocina_id', '')::uuid
  end;
  perform app.registrar_actividad(
    lower(tg_op), tg_table_name, coalesce(v_fila->>'id', v_fila->>'clave'), v_cocina,
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['empresas','cocinas','usuarios','usuario_permisos','usuario_cocinas','encargados','enlaces_acceso',
    'proveedores','rnc_autorizados','periodos_semanales','envios','documentos','facturas','detalle_facturas',
    'categorias_gastos','alertas','aprobaciones','notas_credito','configuraciones','rol_permisos']
  loop
    execute format('create trigger auditar after insert or update or delete on public.%I for each row execute function app.tg_auditar()', t);
  end loop;
end $$;

-- ---------- Nada se borra silenciosamente ----------
create or replace function app.tg_prohibir() returns trigger
language plpgsql as $$
begin
  raise exception 'Operación % no permitida en %: los registros son permanentes. Use un nuevo registro relacionado.', tg_op, tg_table_name
    using errcode = 'insufficient_privilege';
end $$;

-- Historial y evidencias: ni actualizar ni borrar
create trigger inalterable before update or delete on public.actividad for each row execute function app.tg_prohibir();
create trigger inalterable before update or delete on public.aprobaciones for each row execute function app.tg_prohibir();
create trigger inalterable before update or delete on public.auditorias_ia for each row execute function app.tg_prohibir();
create trigger inalterable before update or delete on public.historial_precios for each row execute function app.tg_prohibir();
-- Documentos y facturas: nunca se borran (se rechazan o anulan)
create trigger sin_borrado before delete on public.documentos for each row execute function app.tg_prohibir();
create trigger sin_borrado before delete on public.facturas for each row execute function app.tg_prohibir();
create trigger sin_borrado before delete on public.envios for each row execute function app.tg_prohibir();
create trigger sin_borrado before delete on public.notas_credito for each row execute function app.tg_prohibir();
create trigger sin_borrado before delete on public.detalle_facturas for each row execute function app.tg_prohibir();

-- El archivo original de un documento no se puede sustituir
create or replace function app.tg_documento_inmutable() returns trigger
language plpgsql as $$
begin
  if (new.ruta_storage, new.sha256, new.tamano_bytes, new.tipo_mime, new.nombre_original, new.envio_id, new.cocina_id, new.subido_en)
     is distinct from (old.ruta_storage, old.sha256, old.tamano_bytes, old.tipo_mime, old.nombre_original, old.envio_id, old.cocina_id, old.subido_en) then
    raise exception 'El documento original no se puede modificar. Envíe una corrección como un documento nuevo relacionado.'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
create trigger original_inmutable before update on public.documentos for each row execute function app.tg_documento_inmutable();

-- La fecha de recepción la pone el servidor y no se puede cambiar
create or replace function app.tg_envio_recepcion() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.recibido_en := now();
  elsif new.recibido_en is distinct from old.recibido_en or new.encargado_id is distinct from old.encargado_id or new.cocina_id is distinct from old.cocina_id then
    raise exception 'La fecha de recepción, el encargado y la cocina de un envío no se pueden modificar.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
create trigger recepcion_servidor before insert or update on public.envios for each row execute function app.tg_envio_recepcion();

-- ---------- Períodos cerrados ----------
create or replace function app.tg_periodo_cerrado() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare v_estado app.estado_periodo;
begin
  select estado into v_estado from public.periodos_semanales where id = coalesce(old.periodo_id, new.periodo_id);
  if v_estado = 'cerrado' and coalesce(current_setting('app.excepcion_autorizada', true), '') <> 'si' then
    raise exception 'El período está cerrado. Registre la excepción con autorización administrativa.' using errcode = 'insufficient_privilege';
  end if;
  new.actualizado_en := now();
  return new;
end $$;
create trigger periodo_cerrado before update on public.facturas for each row execute function app.tg_periodo_cerrado();

create or replace function app.tg_periodo_no_reabrir() returns trigger
language plpgsql as $$
begin
  if old.estado = 'cerrado' and (new.estado <> 'cerrado' or new.apertura <> old.apertura or new.cierre <> old.cierre) then
    raise exception 'Un período cerrado no se puede reabrir ni modificar.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
create trigger no_reabrir before update on public.periodos_semanales for each row execute function app.tg_periodo_no_reabrir();
create trigger sin_borrado before delete on public.periodos_semanales for each row execute function app.tg_prohibir();

-- ---------- Aprobación con evidencia obligatoria ----------
-- Única vía para cambiar el estado administrativo de una factura.
create or replace function public.decidir_factura(
  p_factura uuid, p_estado app.estado_documento, p_total_aprobado numeric default null, p_motivo text default null
) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare f public.facturas;
begin
  select * into f from public.facturas where id = p_factura for update;
  if not found or not app.puede_ver_cocina(f.cocina_id) then
    raise exception 'Factura no encontrada.' using errcode = 'no_data_found';
  end if;
  if p_estado in ('aprobada', 'rechazada') and not app.tiene_permiso('facturas.aprobar') then
    raise exception 'No tiene permiso para aprobar o rechazar facturas.' using errcode = 'insufficient_privilege';
  end if;
  if p_estado not in ('aprobada', 'rechazada') and not app.tiene_permiso('facturas.revisar') then
    raise exception 'No tiene permiso para revisar facturas.' using errcode = 'insufficient_privilege';
  end if;
  if p_estado = 'aprobada' and p_total_aprobado is null then
    raise exception 'Para aprobar debe indicar el total aprobado.';
  end if;
  if p_estado <> 'aprobada' and coalesce(trim(p_motivo), '') = '' then
    raise exception 'Debe indicar el motivo.';
  end if;
  perform set_config('app.motivo', coalesce(p_motivo, ''), true);
  perform set_config('app.decision', 'si', true);
  update public.facturas
     set estado = p_estado,
         total_aprobado = case when p_estado = 'aprobada' then p_total_aprobado end,
         semaforo = case when p_estado = 'aprobada' then 'verde'::app.semaforo
                         when p_estado in ('rechazada', 'rnc_no_coincide', 'posible_duplicado') then 'rojo'::app.semaforo
                         else 'amarillo'::app.semaforo end
   where id = p_factura;
  insert into public.aprobaciones (factura_id, usuario_id, estado_anterior, estado_nuevo, total_aprobado, motivo)
  values (p_factura, auth.uid(), f.estado, p_estado, p_total_aprobado, p_motivo);
  perform set_config('app.decision', '', true);
end $$;

-- Impide cambiar estado / total aprobado fuera de decidir_factura()
create or replace function app.tg_estado_solo_por_decision() returns trigger
language plpgsql as $$
begin
  if (new.estado, new.total_aprobado) is distinct from (old.estado, old.total_aprobado)
     and coalesce(current_setting('app.decision', true), '') <> 'si' then
    raise exception 'El estado de una factura solo cambia mediante decidir_factura(), que deja evidencia.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
create trigger estado_con_evidencia before update on public.facturas for each row execute function app.tg_estado_solo_por_decision();

-- ---------- RLS ----------
do $$
declare t text;
begin
  foreach t in array array['empresas','cocinas','roles','permisos','rol_permisos','usuarios','usuario_permisos','usuario_cocinas',
    'encargados','enlaces_acceso','proveedores','rnc_autorizados','periodos_semanales','envios','documentos','categorias_gastos',
    'facturas','detalle_facturas','auditorias_ia','alertas','aprobaciones','notas_credito','actividad','notificaciones',
    'historial_precios','configuraciones']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- Catálogos de solo lectura para usuarios autenticados
create policy leer on public.roles for select to authenticated using (true);
create policy leer on public.permisos for select to authenticated using (true);
create policy leer on public.categorias_gastos for select to authenticated using (true);
create policy leer on public.rol_permisos for select to authenticated using (app.es_personal_administrativo());
create policy gestionar on public.rol_permisos for all to authenticated using (app.tiene_permiso('permisos.gestionar')) with check (app.tiene_permiso('permisos.gestionar'));
create policy gestionar on public.categorias_gastos for insert to authenticated with check (app.tiene_permiso('categorias.gestionar'));
create policy editar on public.categorias_gastos for update to authenticated using (app.tiene_permiso('categorias.gestionar'));

-- Cocinas y empresas
create policy leer on public.cocinas for select to authenticated using (app.puede_ver_cocina(id));
create policy gestionar on public.cocinas for insert to authenticated with check (app.tiene_permiso('configuracion.gestionar'));
create policy editar on public.cocinas for update to authenticated using (app.tiene_permiso('configuracion.gestionar'));
create policy leer on public.empresas for select to authenticated using (app.es_personal_administrativo());
create policy gestionar on public.empresas for insert to authenticated with check (app.tiene_permiso('configuracion.gestionar'));
create policy editar on public.empresas for update to authenticated using (app.tiene_permiso('configuracion.gestionar'));
create policy leer on public.rnc_autorizados for select to authenticated using (app.es_personal_administrativo() and app.puede_ver_cocina(cocina_id));
create policy gestionar on public.rnc_autorizados for insert to authenticated with check (app.tiene_permiso('configuracion.gestionar'));
create policy editar on public.rnc_autorizados for update to authenticated using (app.tiene_permiso('configuracion.gestionar'));

-- Usuarios
create policy leer_propio on public.usuarios for select to authenticated using (id = auth.uid() or app.tiene_permiso('usuarios.gestionar'));
create policy gestionar on public.usuarios for insert to authenticated with check (app.tiene_permiso('usuarios.gestionar'));
create policy editar on public.usuarios for update to authenticated using (app.tiene_permiso('usuarios.gestionar'));
create policy leer on public.usuario_permisos for select to authenticated using (usuario_id = auth.uid() or app.tiene_permiso('usuarios.gestionar'));
create policy gestionar on public.usuario_permisos for all to authenticated using (app.tiene_permiso('permisos.gestionar')) with check (app.tiene_permiso('permisos.gestionar'));
create policy leer on public.usuario_cocinas for select to authenticated using (usuario_id = auth.uid() or app.tiene_permiso('usuarios.gestionar'));
create policy gestionar on public.usuario_cocinas for all to authenticated using (app.tiene_permiso('usuarios.gestionar')) with check (app.tiene_permiso('usuarios.gestionar'));

-- Encargados: el propio encargado ve su ficha; administración las de sus cocinas
create policy leer on public.encargados for select to authenticated
  using (usuario_id = auth.uid() or (app.es_personal_administrativo() and app.puede_ver_cocina(cocina_id)));
create policy gestionar on public.encargados for insert to authenticated with check (app.tiene_permiso('encargados.gestionar') and app.puede_ver_cocina(cocina_id));
create policy editar on public.encargados for update to authenticated using (app.tiene_permiso('encargados.gestionar') and app.puede_ver_cocina(cocina_id));
create policy leer on public.enlaces_acceso for select to authenticated using (app.tiene_permiso('encargados.gestionar'));
create policy gestionar on public.enlaces_acceso for insert to authenticated with check (app.tiene_permiso('encargados.gestionar'));
create policy revocar on public.enlaces_acceso for update to authenticated using (app.tiene_permiso('encargados.gestionar'));

-- Proveedores
create policy leer on public.proveedores for select to authenticated using (app.es_personal_administrativo());
create policy gestionar on public.proveedores for insert to authenticated with check (app.tiene_permiso('proveedores.gestionar'));
create policy editar on public.proveedores for update to authenticated using (app.tiene_permiso('proveedores.gestionar'));

-- Períodos
create policy leer on public.periodos_semanales for select to authenticated using (cocina_id is null or app.puede_ver_cocina(cocina_id));
create policy gestionar on public.periodos_semanales for insert to authenticated with check (app.tiene_permiso('periodos.gestionar'));
create policy editar on public.periodos_semanales for update to authenticated using (app.tiene_permiso('periodos.gestionar'));

-- Envíos y documentos: el encargado solo crea en su cocina y a su nombre; nunca modifica
create policy leer on public.envios for select to authenticated using (app.puede_ver_cocina(cocina_id));
create policy enviar on public.envios for insert to authenticated
  with check (encargado_id = app.encargado_actual() and app.puede_ver_cocina(cocina_id));
create policy procesar on public.envios for update to authenticated using (app.tiene_permiso('documentos.recibir') and app.puede_ver_cocina(cocina_id));
create policy leer on public.documentos for select to authenticated using (app.puede_ver_cocina(cocina_id));
create policy subir on public.documentos for insert to authenticated
  with check (app.puede_ver_cocina(cocina_id) and exists (
    select 1 from public.envios e where e.id = envio_id and e.cocina_id = documentos.cocina_id and e.encargado_id = app.encargado_actual()));
create policy clasificar on public.documentos for update to authenticated using (app.tiene_permiso('documentos.recibir') and app.puede_ver_cocina(cocina_id));

-- Facturas y detalle: lectura por cocina; edición de datos extraídos con permiso
create policy leer on public.facturas for select to authenticated using (app.puede_ver_cocina(cocina_id));
create policy corregir on public.facturas for update to authenticated using (app.tiene_permiso('facturas.corregir') and app.puede_ver_cocina(cocina_id));
create policy leer on public.detalle_facturas for select to authenticated
  using (exists (select 1 from public.facturas f where f.id = factura_id and app.puede_ver_cocina(f.cocina_id)));
create policy corregir on public.detalle_facturas for update to authenticated
  using (app.tiene_permiso('facturas.corregir') and exists (select 1 from public.facturas f where f.id = factura_id and app.puede_ver_cocina(f.cocina_id)));
create policy leer on public.notas_credito for select to authenticated using (app.puede_ver_cocina(cocina_id));
create policy registrar on public.notas_credito for insert to authenticated with check (app.tiene_permiso('facturas.corregir') and app.puede_ver_cocina(cocina_id));

-- Auditoría (solo personal administrativo)
create policy leer on public.auditorias_ia for select to authenticated
  using (app.es_personal_administrativo() and exists (select 1 from public.facturas f where f.id = factura_id and app.puede_ver_cocina(f.cocina_id)));
create policy leer on public.alertas for select to authenticated using (app.es_personal_administrativo() and (cocina_id is null or app.puede_ver_cocina(cocina_id)));
create policy gestionar on public.alertas for update to authenticated using (app.tiene_permiso('alertas.gestionar') and (cocina_id is null or app.puede_ver_cocina(cocina_id)));
create policy leer on public.aprobaciones for select to authenticated
  using (exists (select 1 from public.facturas f where f.id = factura_id and app.puede_ver_cocina(f.cocina_id)));
create policy leer on public.historial_precios for select to authenticated using (app.es_personal_administrativo() and app.puede_ver_cocina(cocina_id));
create policy leer on public.actividad for select to authenticated using (app.tiene_permiso('actividad.ver') and (cocina_id is null or app.puede_ver_cocina(cocina_id)));
create policy leer on public.notificaciones for select to authenticated using (app.tiene_permiso('configuracion.gestionar'));
create policy leer on public.configuraciones for select to authenticated using (app.es_personal_administrativo());
create policy gestionar on public.configuraciones for all to authenticated using (app.tiene_permiso('configuracion.gestionar')) with check (app.tiene_permiso('configuracion.gestionar'));

-- Las funciones internas no se exponen
revoke all on schema app from anon;
grant usage on schema app to authenticated;
grant execute on all functions in schema app to authenticated;
revoke execute on function app.registrar_actividad(text, text, text, uuid, jsonb, jsonb, text) from authenticated, public;
grant execute on function public.decidir_factura(uuid, app.estado_documento, numeric, text) to authenticated;
revoke execute on function public.decidir_factura(uuid, app.estado_documento, numeric, text) from anon, public;
