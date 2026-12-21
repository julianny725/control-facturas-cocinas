-- Pruebas de WhatsApp y correo (Fase 9).
\set ON_ERROR_STOP on
set client_min_messages = notice;
reset role;
grant usage on schema pruebas to service_role;
grant execute on all functions in schema pruebas to service_role;

select pruebas.ok(app.normalizar_telefono('(809) 555-1234') = '18095551234', 'Teléfono dominicano de 10 dígitos recibe el código 1');
select pruebas.ok(app.normalizar_telefono('+1 829-555-1234') = '18295551234', 'Teléfono con +1 se conserva');
select pruebas.ok(app.normalizar_telefono('123') is null, 'Un número demasiado corto se descarta');

update encargados set whatsapp = '809-555-0001' where id = '10000000-0000-0000-0000-0000000000e1';
update encargados set telefono = '8095550002' where id = '10000000-0000-0000-0000-0000000000e2';
update encargados set whatsapp = '809 555 0001' where id = '10000000-0000-0000-0000-0000000000e3';

set role service_role;
select pruebas.ok((select encargado_id from encargado_por_telefono('18095550001')) = '10000000-0000-0000-0000-0000000000e1', 'El número de WhatsApp identifica al encargado activo (el inactivo no cuenta)');
select pruebas.ok((select encargado_id from encargado_por_telefono('+1 (809) 555-0002')) = '10000000-0000-0000-0000-0000000000e2', 'Si no hay WhatsApp se usa el teléfono');
select pruebas.ok(not exists (select 1 from encargado_por_telefono('18090000000')), 'Un número desconocido no identifica a nadie');
reset role;
update encargados set whatsapp = '8095550001' where id = '10000000-0000-0000-0000-0000000000e2';
set role service_role;
select pruebas.ok(not exists (select 1 from encargado_por_telefono('18095550001')), 'Un número compartido por dos encargados activos no se asigna a ninguno');
reset role;
update encargados set whatsapp = null where id = '10000000-0000-0000-0000-0000000000e2';

set role authenticated;
select pruebas.como('00000000-0000-0000-0000-0000000000e1');
select pruebas.falla($$select * from encargado_por_telefono('18095550001')$$, 'Un usuario de la app no puede buscar encargados por teléfono');

-- Registro de mensajes y avisos (solo el servidor escribe)
reset role;
set role service_role;
insert into mensajes_entrantes (id_mensaje, telefono, tipo) values ('wamid.1', '18095550001', 'image');
select pruebas.falla($$insert into mensajes_entrantes (id_mensaje, telefono, tipo) values ('wamid.1', '18095550001', 'image')$$, 'Un reintento del webhook con el mismo mensaje no se duplica');
update mensajes_entrantes set cocina_id = (select cocina_id from encargados where id = '10000000-0000-0000-0000-0000000000e1'), estado = 'registrado' where id_mensaje = 'wamid.1';

insert into notificaciones (canal, destinatario, plantilla, cocina_id, entidad, entidad_id, estado)
select 'whatsapp', '18095550001', 'recordatorio', id, 'periodo', 'p1', 'sin_configurar' from cocinas where codigo = 'SDV';
select pruebas.falla($$insert into notificaciones (canal, destinatario, plantilla, entidad, entidad_id) values ('whatsapp', '18095550001', 'recordatorio', 'periodo', 'p1')$$, 'El mismo aviso no se registra dos veces');
insert into notificaciones (canal, destinatario, plantilla, entidad, entidad_id, id_mensaje_proveedor, estado) values ('correo', 'a@b.com', 'alertas_altas', 'alertas', 'x', 're_1', 'enviada');
select pruebas.falla($$insert into notificaciones (canal, destinatario, plantilla, id_mensaje_proveedor) values ('correo', 'c@d.com', 'otro', 're_1')$$, 'Un identificador del proveedor no se repite');
select pruebas.falla($$delete from notificaciones$$, 'El registro de notificaciones no se borra');
select pruebas.falla($$delete from mensajes_entrantes$$, 'El registro de mensajes recibidos no se borra');
reset role;

set role authenticated;
select pruebas.como('00000000-0000-0000-0000-00000000000a');
select pruebas.ok((select count(*) from notificaciones) = 2 and (select count(*) from mensajes_entrantes) = 1, 'Administración ve todos los avisos y mensajes');
update notificaciones set estado = 'enviada';
select pruebas.ok((select count(*) from notificaciones where estado = 'enviada') = 1, 'Nadie desde la app puede marcar un aviso como enviado');
select pruebas.falla($$insert into notificaciones (canal, destinatario, plantilla) values ('correo', 'x@y.com', 'falso')$$, 'Desde la app no se crean avisos');

select pruebas.como('00000000-0000-0000-0000-0000000000e1');
select pruebas.ok((select count(*) from notificaciones) = 0 and (select count(*) from mensajes_entrantes) = 0, 'Un encargado no ve el registro de avisos');

reset role;
select pruebas.ok((select count(*) from information_schema.columns where table_name = 'envios' and column_name = 'canal') = 1, 'Los envíos registran si llegaron por portal o WhatsApp');
\echo 'PRUEBAS DE NOTIFICACIONES SUPERADAS'
