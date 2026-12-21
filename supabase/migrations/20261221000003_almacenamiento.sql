-- =====================================================================
-- FASE 2 · Almacenamiento privado de documentos originales
-- Ruta obligatoria: {cocina_id}/{año}/{envio_id}/{archivo}
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos', 'documentos', false, 52428800, array['image/jpeg', 'image/png', 'application/pdf'])
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('expedientes', 'expedientes', false, 524288000, array['application/pdf', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do nothing;

-- Lectura: solo quien puede ver la cocina (se sirven con enlaces temporales firmados)
create policy "documentos: leer por cocina" on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and app.puede_ver_cocina(((storage.foldername(name))[1])::uuid));

-- Subida: el encargado, en su cocina y dentro de un envío suyo
create policy "documentos: subir encargado" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'documentos'
    and app.puede_ver_cocina(((storage.foldername(name))[1])::uuid)
    and exists (
      select 1 from public.envios e
      where e.id = ((storage.foldername(name))[3])::uuid
        and e.cocina_id = ((storage.foldername(name))[1])::uuid
        and e.encargado_id = app.encargado_actual()));

-- No hay políticas de UPDATE ni DELETE: nadie puede sustituir ni borrar un original.

create policy "expedientes: leer personal" on storage.objects for select to authenticated
  using (bucket_id = 'expedientes' and app.es_personal_administrativo());
