-- =====================================================================
-- Facturas de suplidores que sube administración
-- Cada archivo espera en subidas_facturas hasta saber a qué cocina va (RNC del comprador o elección
-- de administración). Entonces registrar_subida() crea el envío y el documento, y sigue el camino normal.
-- Estas facturas no salen de la caja chica: documentos.destino = 'suplidor'.
-- Se puede correr más de una vez sin dañar nada.
-- =====================================================================

-- Compartida con facturas_a_caja_chica.sql: el orden entre las dos no importa.
alter table public.documentos add column if not exists destino text not null default 'caja_chica' check (destino in ('caja_chica','suplidor'));

-- Un envío sin encargado es el que subió administración. Los encargados siguen obligados a enviar a su nombre (política «enviar»).
alter table public.envios alter column encargado_id drop not null;

create table if not exists public.subidas_facturas (
  id uuid primary key,                                   -- el envío y el documento usan este mismo id
  subido_por uuid not null references public.usuarios(id),
  creado_en timestamptz not null default now(),
  ruta_temporal text not null unique,                    -- en el espacio 'por-asignar'
  nombre_original text not null,
  tipo_mime text not null check (tipo_mime in ('image/jpeg', 'image/png', 'application/pdf')),
  tamano_bytes bigint not null check (tamano_bytes > 0),
  sha256 text not null,
  estado text not null default 'en_cola' check (estado in ('en_cola', 'leyendo', 'por_asignar', 'error', 'registrada', 'descartada')),
  estado_desde timestamptz not null default now(),
  intentos integer not null default 0,
  cocina_elegida uuid references public.cocinas(id),     -- la que indicó administración
  cocina_sugerida uuid references public.cocinas(id),    -- la que parece ser, sin seguridad suficiente
  motivo text,                                           -- por qué falta elegir la cocina o por qué falló
  lectura jsonb,                                         -- lo leído, para no leer dos veces
  documento_id uuid references public.documentos(id),
  check ((estado = 'registrada') = (documento_id is not null))
);
create index if not exists subidas_facturas_recientes on public.subidas_facturas (creado_en desc);
create index if not exists subidas_facturas_huella on public.subidas_facturas (sha256);

alter table public.subidas_facturas enable row level security;
alter table public.subidas_facturas force row level security;
drop trigger if exists sin_borrado on public.subidas_facturas;
create trigger sin_borrado before delete on public.subidas_facturas for each row execute function app.tg_prohibir();
drop policy if exists leer on public.subidas_facturas;
create policy leer on public.subidas_facturas for select to authenticated
  using (app.es_personal_administrativo() and app.tiene_permiso('documentos.recibir'));
-- Solo escribe el servidor, después de comprobar el permiso.
revoke all on public.subidas_facturas from anon, authenticated, service_role;
grant select on public.subidas_facturas to authenticated;
grant select, insert, update on public.subidas_facturas to service_role;

-- Pasa un archivo a su cocina: crea envío y documento a la vez, una sola vez.
create or replace function public.registrar_subida(p_id uuid, p_cocina uuid, p_ruta text)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare s public.subidas_facturas;
begin
  select * into s from public.subidas_facturas where id = p_id for update;
  if not found then raise exception 'Archivo no encontrado.'; end if;
  if s.estado = 'registrada' then return s.documento_id; end if;
  if s.estado <> 'leyendo' then raise exception 'El archivo no está listo para registrarse.'; end if;
  if not exists (select 1 from public.cocinas where id = p_cocina and activa) then raise exception 'Cocina no encontrada.'; end if;
  if p_ruta is null or p_ruta not like p_cocina::text || '/%' then raise exception 'Ruta de archivo no válida.'; end if;
  insert into public.envios (id, cocina_id, encargado_id, cantidad_archivos, estado_procesamiento, comentario)
  values (s.id, p_cocina, null, 1, 'en_cola', 'Subida por administración');
  insert into public.documentos (id, envio_id, cocina_id, ruta_storage, nombre_original, tipo_mime, tamano_bytes, sha256, destino)
  values (s.id, s.id, p_cocina, p_ruta, s.nombre_original, s.tipo_mime, s.tamano_bytes, s.sha256, 'suplidor');
  update public.subidas_facturas set estado = 'registrada', estado_desde = now(), documento_id = s.id, motivo = null where id = s.id;
  return s.id;
end $$;
revoke all on function public.registrar_subida(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.registrar_subida(uuid, uuid, text) to service_role;

-- Espacio privado de espera. Sin políticas: se sube con un permiso temporal que da el servidor.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('por-asignar', 'por-asignar', false, 52428800, array['image/jpeg', 'image/png', 'application/pdf']) on conflict (id) do nothing;

notify pgrst, 'reload schema';
