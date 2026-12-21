-- Permisos de la API de datos. Los proyectos nuevos de Supabase no otorgan acceso
-- automático a las tablas creadas por SQL; sin esto ni la app ni el servidor pueden leerlas.
-- El acceso real de cada usuario lo siguen decidiendo las políticas RLS.
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to service_role;
grant usage on schema app to service_role;
grant execute on all functions in schema app to service_role;

-- Funciones de uso exclusivo del servidor: nunca para usuarios
revoke execute on function public.reservar_lectura(uuid, text, uuid, int) from public, anon, authenticated;
revoke execute on function public.auditar_factura_servidor(uuid) from public, anon, authenticated;

-- Tablas que se creen en fases siguientes
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;
alter default privileges in schema public grant execute on functions to service_role;
