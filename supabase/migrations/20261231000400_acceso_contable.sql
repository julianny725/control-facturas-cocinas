-- =====================================================================
-- Acceso para el contable: ve y descarga facturas y reportes, sin cambiar nada.
-- Se puede correr más de una vez sin problema.
-- =====================================================================
insert into public.roles (id, nombre, descripcion) values
  ('contable', 'Contable (solo lectura)', 'Ve y descarga facturas y reportes. No puede cambiar nada.')
on conflict (id) do update set nombre = excluded.nombre, descripcion = excluded.descripcion;

insert into public.rol_permisos (rol_id, permiso_id) values
  ('contable', 'cocinas.ver_todas'), ('contable', 'reportes.ver')
on conflict do nothing;

-- El contable solo puede tener permisos de lectura. Aunque alguien le marque otro por error
-- (en su rol o a la persona), la base lo ignora. Toda escritura pasa por esta función.
-- La misma lista está en src/lib/contable.ts.
create or replace function app.tiene_permiso(p text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select coalesce(
    (select up.concedido from public.usuario_permisos up where up.usuario_id = auth.uid() and up.permiso_id = p),
    exists (
      select 1 from public.usuarios u
      join public.rol_permisos rp on rp.rol_id = u.rol_id
      where u.id = auth.uid() and u.activo and rp.permiso_id = p
    )
  ) and exists (
    select 1 from public.usuarios
    where id = auth.uid() and activo and (rol_id <> 'contable' or p in ('cocinas.ver_todas', 'reportes.ver')))
$$;

-- Lectura de facturas, reportes y expedientes, igual que el resto del personal
create or replace function app.es_personal_administrativo() returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select coalesce(app.rol_actual() in ('administrador_general', 'auditor', 'asistente_administrativo', 'contable'), false)
$$;

-- Los avisos enviados y los mensajes de WhatsApp de los encargados no son asunto suyo
drop policy if exists contable_no_lee on public.notificaciones;
create policy contable_no_lee on public.notificaciones as restrictive for select to authenticated
  using (app.rol_actual() is distinct from 'contable');
drop policy if exists contable_no_lee on public.mensajes_entrantes;
create policy contable_no_lee on public.mensajes_entrantes as restrictive for select to authenticated
  using (app.rol_actual() is distinct from 'contable');
