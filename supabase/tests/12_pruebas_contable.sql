-- Pruebas del acceso para el contable. Usa facturas, pagos y notas de pruebas anteriores.
\set ON_ERROR_STOP on
set client_min_messages = notice;
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c0', 'contable@prueba.local');
insert into public.usuarios (id, nombre_completo, rol_id) values ('00000000-0000-0000-0000-0000000000c0', 'Contable Prueba', 'contable');
create temp table esperado as select (select count(*) from facturas) facturas, (select count(*) from documentos) documentos, (select count(*) from notas_credito) notas,
  (select count(*) from detalle_facturas) lineas, (select count(*) from datos_606) d606, (select count(*) from pagos_factura) pagos, (select count(*) from expedientes) expedientes;
grant select on esperado to authenticated;
-- Lo peor que puede pasar: alguien le marca todos los permisos, en el rol y a la persona
insert into public.rol_permisos (rol_id, permiso_id) select 'contable', id from public.permisos on conflict do nothing;
insert into public.usuario_permisos (usuario_id, permiso_id, concedido) select '00000000-0000-0000-0000-0000000000c0', id, true from public.permisos;

set role authenticated;
select pruebas.como('00000000-0000-0000-0000-0000000000c0');
select pruebas.ok((select count(*) from cocinas) = 6, 'El contable ve las seis cocinas');
select pruebas.ok((select facturas > 0 and documentos > 0 and notas > 0 and lineas > 0 and d606 > 0 and pagos > 0 from esperado), 'Hay datos con qué comparar');
select pruebas.ok((select e.facturas = (select count(*) from facturas) and e.documentos = (select count(*) from documentos) and e.notas = (select count(*) from notas_credito)
  and e.lineas = (select count(*) from detalle_facturas) and e.d606 = (select count(*) from datos_606) and e.pagos = (select count(*) from pagos_factura)
  and e.expedientes = (select count(*) from expedientes) from esperado e), 'El contable lee todas las facturas, documentos, notas, pagos y expedientes');
select pruebas.ok((select array_agg(id order by id) from permisos where app.tiene_permiso(id)) = array['cocinas.ver_todas', 'reportes.ver'], 'Aunque le marquen todos los permisos, solo le sirven los de lectura');
select pruebas.ok(not exists (select 1 from notificaciones) and not exists (select 1 from mensajes_entrantes) and not exists (select 1 from enlaces_acceso) and not exists (select 1 from actividad),
  'No ve avisos, mensajes, enlaces de encargados ni el registro de actividad');

-- Ninguna tabla se deja modificar, incluidas las que se agreguen después.
-- Se apagan los disparadores para probar los permisos solos, sin las demás protecciones.
reset role;
set session_replication_role = replica;
set role authenticated;
do $$
declare t record; n bigint;
begin
  for t in select c.relname, (select attname from pg_attribute where attrelid = c.oid and attnum > 0 and not attisdropped and attidentity = '' and attgenerated = '' order by attnum limit 1) col
           from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1 loop
    begin
      execute format('update public.%I set %I = %I', t.relname, t.col, t.col);
      get diagnostics n = row_count;
    exception when insufficient_privilege then n := 0; end;
    perform pruebas.ok(n = 0, 'El contable no modifica ' || t.relname);
    begin
      execute format('delete from public.%I', t.relname);
      get diagnostics n = row_count;
    exception when insufficient_privilege then n := 0; end;
    perform pruebas.ok(n = 0, 'El contable no borra ' || t.relname);
    begin
      -- La base revisa el permiso antes que los datos obligatorios: una fila vacía basta para probarlo
      execute format('insert into public.%I default values', t.relname);
      n := 1;
    exception when insufficient_privilege then n := 0; end;
    perform pruebas.ok(n = 0, 'El contable no agrega en ' || t.relname);
  end loop;
end $$;
reset role;
set session_replication_role = origin;
set role authenticated;
select pruebas.falla($$insert into observaciones (cocina_id, encargado_id, texto) select cocina_id, id, 'x' from encargados limit 1$$, 'No escribe a los encargados');
select pruebas.falla($$insert into proveedores (nombre_comercial) values ('Suplidor falso')$$, 'No crea suplidores');
select pruebas.falla($$insert into storage.objects (bucket_id, name) select 'documentos', cocina_id || '/2026/' || id || '/x.jpg' from envios limit 1$$, 'No sube documentos');
select pruebas.falla($$insert into storage.objects (bucket_id, name) values ('expedientes', 'x/y.pdf')$$, 'No sube expedientes');
select pruebas.falla($$select decidir_factura(id, 'rechazada', null, 'prueba') from facturas limit 1$$, 'No decide facturas');
select pruebas.falla($$select corregir_factura(id, '{"ncf":"B0100000009"}', '[]', 'prueba') from facturas limit 1$$, 'No corrige facturas');
select pruebas.falla($$select registrar_pago(array(select id from facturas where estado = 'aprobada' limit 1), 1, current_date, 'efectivo')$$, 'No registra pagos');
select pruebas.falla($$select guardar_datos_606(jsonb_build_array(jsonb_build_object('factura_id', (select id from facturas limit 1), 'forma_pago', 1)))$$, 'No completa el 606');
select pruebas.falla($$select cerrar_periodo((select id from periodos_semanales limit 1), 'prueba')$$, 'No cierra semanas');
select pruebas.falla($$select reauditar()$$, 'No ejecuta la auditoría');

reset role;
update public.usuarios set activo = false where id = '00000000-0000-0000-0000-0000000000c0';
set role authenticated;
select pruebas.ok(not exists (select 1 from facturas) and not exists (select 1 from documentos), 'Al desactivarlo deja de ver todo');
reset role;
\echo 'PRUEBAS DEL ACCESO PARA EL CONTABLE SUPERADAS'
