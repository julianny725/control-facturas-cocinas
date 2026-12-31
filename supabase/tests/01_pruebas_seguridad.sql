-- Pruebas de permisos y reglas de integridad (Fase 2).
-- Ejecutar sobre una base con el esquema aplicado. Cada prueba imprime "OK" o detiene la ejecución.
\set ON_ERROR_STOP on
set client_min_messages = notice;
create schema if not exists pruebas;

create or replace function pruebas.ok(cond boolean, nombre text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FALLÓ: %', nombre; end if;
  raise notice 'OK  %', nombre;
end $$;

create or replace function pruebas.falla(sql text, nombre text) returns void language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    raise notice 'OK  % (rechazado: %)', nombre, sqlerrm;
    return;
  end;
  raise exception 'FALLÓ: % (la operación debía ser rechazada)', nombre;
end $$;

create or replace function pruebas.como(usuario uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', usuario, 'role', 'authenticated')::text, false);
end $$;

-- ---------- Preparación (como servicio) ----------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@prueba.local'),
  ('00000000-0000-0000-0000-00000000000b', 'auditor@prueba.local'),
  ('00000000-0000-0000-0000-0000000000e1', 'enc1@prueba.local'),
  ('00000000-0000-0000-0000-0000000000e2', 'enc2@prueba.local'),
  ('00000000-0000-0000-0000-0000000000e3', 'enc3@prueba.local');
insert into public.usuarios (id, nombre_completo, rol_id) values
  ('00000000-0000-0000-0000-00000000000a', 'Admin Prueba', 'administrador_general'),
  ('00000000-0000-0000-0000-00000000000b', 'Auditor Prueba', 'auditor'),
  ('00000000-0000-0000-0000-0000000000e1', 'Encargado Villa', 'encargado_cocina'),
  ('00000000-0000-0000-0000-0000000000e2', 'Encargado Verneti', 'encargado_cocina'),
  ('00000000-0000-0000-0000-0000000000e3', 'Encargado Inactivo', 'encargado_cocina');
insert into public.encargados (id, usuario_id, cocina_id, nombre_completo, estado_acceso)
select '10000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e1', id, 'Encargado Villa', 'activo' from cocinas where codigo = 'SDV';
insert into public.encargados (id, usuario_id, cocina_id, nombre_completo, estado_acceso)
select '10000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000e2', id, 'Encargado Verneti', 'activo' from cocinas where codigo = 'VRN';
insert into public.encargados (id, usuario_id, cocina_id, nombre_completo, estado_acceso)
select '10000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000e3', id, 'Encargado Inactivo', 'inactivo' from cocinas where codigo = 'SDV';
insert into public.periodos_semanales (id, cocina_id, apertura, cierre, estado)
values ('20000000-0000-0000-0000-000000000001', null, now() - interval '3 days', now() + interval '4 days', 'abierto');

-- Envío de Verneti para comprobar aislamiento
insert into public.envios (id, cocina_id, encargado_id, periodo_id)
select '30000000-0000-0000-0000-0000000000f2', id, '10000000-0000-0000-0000-0000000000e2', '20000000-0000-0000-0000-000000000001' from cocinas where codigo = 'VRN';

grant usage on schema pruebas to authenticated; grant execute on all functions in schema pruebas to authenticated;
set role authenticated;

-- ---------- 1. Aislamiento por cocina ----------
select pruebas.como('00000000-0000-0000-0000-0000000000e1');
select pruebas.ok((select count(*) from cocinas) = 1, 'El encargado solo ve su cocina');
select pruebas.ok((select codigo from cocinas) = 'SDV', 'La cocina visible es la asignada');
select pruebas.ok((select count(*) from envios) = 0, 'El encargado no ve envíos de otra cocina');
select pruebas.ok((select count(*) from encargados) = 1, 'El encargado solo ve su propia ficha');
select pruebas.ok((select count(*) from alertas) = 0 and (select count(*) from actividad) = 0, 'El encargado no ve alertas ni el registro de actividad');
select pruebas.ok((select count(*) from proveedores) = 0 and (select count(*) from empresas) = 0, 'El encargado no ve datos fiscales internos');

-- ---------- 2. Envíos ----------
insert into envios (id, cocina_id, encargado_id, recibido_en)
select '30000000-0000-0000-0000-0000000000f1', id, '10000000-0000-0000-0000-0000000000e1', '2020-01-01' from cocinas where codigo = 'SDV';
select pruebas.ok((select recibido_en > now() - interval '1 minute' from envios where id = '30000000-0000-0000-0000-0000000000f1'), 'La fecha de recepción la fija el servidor (no se acepta una fecha enviada por el usuario)');
select pruebas.falla(format('insert into envios (cocina_id, encargado_id) values (%L, %L)', (select id from public.cocinas where codigo='SDV'), '10000000-0000-0000-0000-0000000000e2'), 'No puede enviar a nombre de otro encargado');
select pruebas.falla(format('insert into envios (cocina_id, encargado_id) values (%L, %L)', (select id from public.cocinas where codigo='VRN' limit 1), '10000000-0000-0000-0000-0000000000e1'), 'No puede enviar a otra cocina');

-- ---------- 3. Documentos originales ----------
insert into documentos (id, envio_id, cocina_id, ruta_storage, nombre_original, tipo_mime, tamano_bytes, sha256)
select '40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-0000000000f1', cocina_id, cocina_id || '/2026/30000000-0000-0000-0000-0000000000f1/foto1.jpg', 'foto1.jpg', 'image/jpeg', 120000, repeat('a', 64)
from envios where id = '30000000-0000-0000-0000-0000000000f1';
select pruebas.ok((select count(*) from documentos) = 1, 'El encargado sube un documento a su envío');
select pruebas.falla($$insert into documentos (envio_id, cocina_id, ruta_storage, nombre_original, tipo_mime, tamano_bytes, sha256) values ('30000000-0000-0000-0000-0000000000f1', (select cocina_id from envios limit 1), 'x/virus.exe', 'virus.exe', 'application/x-msdownload', 10, 'b')$$, 'Se rechazan tipos de archivo no permitidos');
update documentos set nombre_original = 'cambiado.jpg';
select pruebas.ok((select nombre_original from documentos) = 'foto1.jpg', 'El encargado no puede modificar un documento enviado');
delete from documentos;
select pruebas.ok((select count(*) from documentos) = 1, 'El encargado no puede borrar un documento enviado');

-- Storage
insert into storage.objects (bucket_id, name) select 'documentos', cocina_id || '/2026/30000000-0000-0000-0000-0000000000f1/foto1.jpg' from envios where id = '30000000-0000-0000-0000-0000000000f1';
select pruebas.ok(true, 'Sube el archivo a su carpeta privada');
select pruebas.falla(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'documentos', (select id from public.cocinas where codigo='SDV') || '/2026/30000000-0000-0000-0000-0000000000f2/x.jpg'), 'No puede subir archivos dentro de un envío ajeno');

-- Usuario inactivo
select pruebas.como('00000000-0000-0000-0000-0000000000e3');
select pruebas.ok((select count(*) from cocinas) = 0 and (select count(*) from documentos) = 0, 'Un encargado desactivado no ve nada');

-- ---------- 4. Facturas y aprobación con evidencia ----------
reset role;
insert into facturas (id, documento_id, cocina_id, periodo_id, rnc_proveedor, rnc_comprador, ncf, total_ocr)
select '50000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', cocina_id, '20000000-0000-0000-0000-000000000001', '101000011', null, 'B0100000001', 15250.00
from documentos where id = '40000000-0000-0000-0000-000000000001';
set role authenticated;

select pruebas.como('00000000-0000-0000-0000-0000000000e2');
select pruebas.ok((select count(*) from facturas) = 0, 'Otro encargado no ve la factura');

select pruebas.como('00000000-0000-0000-0000-00000000000a');
select pruebas.ok((select count(*) from cocinas where tipo = 'cocina') = 6, 'El administrador ve las seis cocinas');
update facturas set estado = 'aprobada', total_aprobado = 1 where id = '50000000-0000-0000-0000-000000000001';
select pruebas.ok((select estado <> 'aprobada' from facturas where id = '50000000-0000-0000-0000-000000000001'), 'No se puede aprobar editando la tabla directamente');
select pruebas.falla($$select decidir_factura('50000000-0000-0000-0000-000000000001', 'rechazada', null, '  ')$$, 'Rechazar exige motivo');

select pruebas.como('00000000-0000-0000-0000-00000000000b');
select pruebas.falla($$select decidir_factura('50000000-0000-0000-0000-000000000001', 'aprobada', 15250, null)$$, 'El auditor no puede aprobar');
select decidir_factura('50000000-0000-0000-0000-000000000001', 'rnc_no_coincide', null, 'RNC comprador ilegible, verificar');
select pruebas.ok((select estado = 'rnc_no_coincide' and semaforo = 'rojo' from facturas), 'El auditor emite una observación');

select pruebas.como('00000000-0000-0000-0000-00000000000a');
select decidir_factura('50000000-0000-0000-0000-000000000001', 'aprobada', 15250, 'Verificado con el suplidor');
select pruebas.ok((select estado = 'aprobada' and total_aprobado = 15250 and semaforo = 'verde' from facturas), 'El administrador aprueba con total aprobado');
select pruebas.ok((select count(*) from aprobaciones where factura_id = '50000000-0000-0000-0000-000000000001') = 2, 'Cada decisión queda en aprobaciones');
select pruebas.ok((select count(*) from actividad where entidad = 'facturas' and accion = 'update' and motivo = 'Verificado con el suplidor' and estado_anterior->>'estado' = 'rnc_no_coincide' and estado_nuevo->>'estado' = 'aprobada') = 1, 'La actividad guarda quién, motivo, estado anterior y nuevo');
select pruebas.ok((select bool_and(actor_id = '00000000-0000-0000-0000-00000000000a') from actividad where motivo = 'Verificado con el suplidor'), 'La actividad identifica al usuario');

-- ---------- 5. Historial inalterable ----------
reset role;  -- incluso el dueño de la base
select pruebas.falla($$delete from actividad$$, 'Nadie puede borrar el registro de actividad');
select pruebas.falla($$update actividad set motivo = 'x'$$, 'Nadie puede alterar el registro de actividad');
select pruebas.falla($$delete from aprobaciones$$, 'Nadie puede borrar aprobaciones');
select pruebas.falla($$delete from facturas$$, 'Nadie puede borrar facturas');
select pruebas.falla($$delete from documentos$$, 'Nadie puede borrar documentos originales');
select pruebas.falla($$update documentos set sha256 = 'otro'$$, 'Nadie puede sustituir el archivo original');
select pruebas.ok((
  select bool_and(a.hash_anterior is not distinct from b.hash)
  from actividad a left join actividad b on b.id = (select max(id) from actividad c where c.id < a.id)
), 'La cadena de hashes del registro es consistente');

-- ---------- 6. Períodos cerrados ----------
update periodos_semanales set estado = 'cerrado', cerrado_en = now() where id = '20000000-0000-0000-0000-000000000001';
set role authenticated;
select pruebas.como('00000000-0000-0000-0000-00000000000a');
select pruebas.falla($$select decidir_factura('50000000-0000-0000-0000-000000000001', 'rechazada', null, 'cambio tardío')$$, 'Un período cerrado no admite cambios');
select pruebas.falla($$update periodos_semanales set estado = 'abierto' where id = '20000000-0000-0000-0000-000000000001'$$, 'Un período cerrado no se puede reabrir');

-- ---------- 7. Permisos individuales ----------
reset role;
insert into usuario_permisos values ('00000000-0000-0000-0000-00000000000b', 'cocinas.ver_todas', false);
insert into usuario_cocinas values ('00000000-0000-0000-0000-00000000000b', (select id from cocinas where codigo = 'HLT'));
set role authenticated;
select pruebas.como('00000000-0000-0000-0000-00000000000b');
select pruebas.ok((select count(*) from cocinas) = 1 and (select codigo from cocinas) = 'HLT', 'Un permiso retirado individualmente limita al auditor a sus cocinas asignadas');

-- ---------- 8. Alertas ----------
reset role;
insert into alertas (id, tipo, prioridad, cocina_id, motivo) select '60000000-0000-0000-0000-000000000001', 'Posible duplicado', 'alta', id, 'Mismo NCF' from cocinas where codigo = 'SDV';
set role authenticated;
select pruebas.como('00000000-0000-0000-0000-00000000000b');
select pruebas.falla($$select gestionar_alerta('60000000-0000-0000-0000-000000000001', 'resuelta', 'x')$$, 'El auditor no gestiona alertas de una cocina que no tiene asignada');
select pruebas.como('00000000-0000-0000-0000-00000000000a');
select pruebas.falla($$select gestionar_alerta('60000000-0000-0000-0000-000000000001', 'resuelta', '')$$, 'Resolver una alerta exige motivo');
select gestionar_alerta('60000000-0000-0000-0000-000000000001', 'resuelta', 'Era una copia del envío anterior');
select pruebas.ok((select count(*) from actividad where entidad = 'alertas' and motivo = 'Era una copia del envío anterior') = 1, 'La resolución de la alerta queda en el historial con su motivo');
select pruebas.como('00000000-0000-0000-0000-0000000000e1');
select pruebas.falla($$select gestionar_alerta('60000000-0000-0000-0000-000000000001', 'revisada', null)$$, 'Un encargado no gestiona alertas');

reset role;
select 'TODAS LAS PRUEBAS PASARON' as resultado;
