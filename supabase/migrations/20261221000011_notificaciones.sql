-- Fase 9: notificaciones por WhatsApp y correo, y recepción de fotos por WhatsApp.
-- El envío real lo hace el servidor con la clave service_role; aquí solo se guarda el registro.

-- ---------- Teléfonos ----------
-- Deja solo dígitos con código de país. Los números de RD de 10 dígitos (809/829/849) reciben el 1 delante.
create or replace function app.normalizar_telefono(p text) returns text
language sql immutable set search_path = public, extensions as $$
  select case
    when d ~ '^(809|829|849)[0-9]{7}$' then '1' || d
    when length(d) between 8 and 15 then d
    else null end
  from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') as d) x
$$;

create index if not exists encargados_whatsapp_normalizado
  on public.encargados (app.normalizar_telefono(coalesce(whatsapp, telefono)));

-- Encargado activo dueño de un número de WhatsApp. Si dos encargados activos comparten número, no se elige ninguno.
create or replace function public.encargado_por_telefono(p_telefono text)
returns table (encargado_id uuid, cocina_id uuid, nombre_completo text)
language sql stable security definer set search_path = public, extensions as $$
  with c as (
    select e.id, e.cocina_id, e.nombre_completo from public.encargados e
    where e.estado_acceso = 'activo'
      and app.normalizar_telefono(coalesce(e.whatsapp, e.telefono)) = app.normalizar_telefono(p_telefono)
  )
  select id, cocina_id, nombre_completo from c where (select count(*) from c) = 1
$$;
revoke execute on function public.encargado_por_telefono(text) from public, anon, authenticated;
grant execute on function public.encargado_por_telefono(text) to service_role;

-- ---------- Registro de notificaciones salientes ----------
alter table public.notificaciones
  add column if not exists encargado_id uuid references public.encargados(id),
  add column if not exists intentos smallint not null default 0,
  add column if not exists actualizado_en timestamptz not null default now();

create unique index if not exists notificaciones_mensaje_proveedor
  on public.notificaciones (canal, id_mensaje_proveedor) where id_mensaje_proveedor is not null;
-- Un mismo aviso (plantilla + entidad + destinatario) se registra una sola vez: las tareas programadas no duplican.
create unique index if not exists notificaciones_evento_unico
  on public.notificaciones (plantilla, entidad, entidad_id, destinatario) where entidad_id is not null;
create index if not exists notificaciones_recientes on public.notificaciones (creado_en desc);

create trigger sin_borrado before delete on public.notificaciones for each row execute function app.tg_prohibir();

-- El personal administrativo ve los avisos de sus cocinas; configuración los ve todos.
drop policy if exists leer on public.notificaciones;
create policy leer on public.notificaciones for select to authenticated using (
  app.tiene_permiso('configuracion.gestionar')
  or (cocina_id is not null and app.es_personal_administrativo() and app.puede_ver_cocina(cocina_id)));

-- ---------- Mensajes recibidos por WhatsApp ----------
create table public.mensajes_entrantes (
  id uuid primary key default gen_random_uuid(),
  canal app.canal not null default 'whatsapp',
  id_mensaje text not null,                  -- id que da Meta: evita procesar dos veces un reintento del webhook
  telefono text not null,
  encargado_id uuid references public.encargados(id),
  cocina_id uuid references public.cocinas(id),
  tipo text not null,                        -- image, document, text u otro
  texto text,
  envio_id uuid references public.envios(id),
  documento_id uuid references public.documentos(id),
  estado text not null default 'recibido' check (estado in ('recibido', 'registrado', 'rechazado', 'error')),
  detalle text,
  recibido_en timestamptz not null default now(),
  unique (canal, id_mensaje)
);
create index on public.mensajes_entrantes (recibido_en desc);
alter table public.mensajes_entrantes enable row level security;
alter table public.mensajes_entrantes force row level security;
create policy leer on public.mensajes_entrantes for select to authenticated using (
  app.tiene_permiso('configuracion.gestionar')
  or (cocina_id is not null and app.es_personal_administrativo() and app.puede_ver_cocina(cocina_id)));
create trigger sin_borrado before delete on public.mensajes_entrantes for each row execute function app.tg_prohibir();

-- ---------- Envíos: por dónde llegaron ----------
alter table public.envios add column if not exists canal text not null default 'portal' check (canal in ('portal', 'whatsapp'));

-- ---------- Permisos de la API (este proyecto no los concede solo) ----------
grant select on public.notificaciones, public.mensajes_entrantes to authenticated;
grant select, insert, update on public.notificaciones, public.mensajes_entrantes to service_role;
grant execute on function app.normalizar_telefono(text) to authenticated, service_role;
