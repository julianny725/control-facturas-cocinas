-- Pruebas de las facturas que sube administración.
\set ON_ERROR_STOP on
set client_min_messages = notice;
reset role;
create temp table s as select (select id from cocinas where codigo = 'SDV') sdv, (select id from cocinas where codigo = 'VRN') vrn; grant select on s to authenticated, service_role;
grant usage on schema pruebas to service_role; grant execute on all functions in schema pruebas to service_role;
set role service_role;
insert into subidas_facturas (id, subido_por, ruta_temporal, nombre_original, tipo_mime, tamano_bytes, sha256)
values ('d0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'a/1.jpg', 'arroz.jpg', 'image/jpeg', 10, 'huella-arroz');
select pruebas.falla($$select registrar_subida('d0000000-0000-0000-0000-000000000001', (select vrn from s), (select vrn from s) || '/2026/x/1.jpg')$$, 'Un archivo sin leer no se registra');
update subidas_facturas set estado = 'leyendo';
select pruebas.falla($$select registrar_subida('d0000000-0000-0000-0000-000000000001', (select vrn from s), (select sdv from s) || '/2026/x/1.jpg')$$, 'La ruta debe ser de la cocina elegida');
select registrar_subida('d0000000-0000-0000-0000-000000000001', vrn, vrn || '/2026/x/1.jpg') from s;
select registrar_subida('d0000000-0000-0000-0000-000000000001', sdv, sdv || '/2026/x/1.jpg') from s;
select pruebas.ok((select count(*) = 1 from documentos where sha256 = 'huella-arroz'), 'Repetir el registro no crea otro documento');
select pruebas.ok((select d.destino = 'suplidor' and d.cocina_id = (select vrn from s) and e.encargado_id is null and e.periodo_id is not null
  from documentos d join envios e on e.id = d.envio_id where d.sha256 = 'huella-arroz'), 'Queda como factura de suplidor, sin encargado y en la semana vigente');
select pruebas.falla($$delete from subidas_facturas$$, 'Una subida no se borra');
insert into facturas (id, documento_id, cocina_id, estado, semaforo) select 'd0000000-0000-0000-0000-0000000000f1', id, cocina_id, 'pendiente_revision', 'amarillo' from documentos where sha256 = 'huella-arroz';
select pruebas.ok(auditar_factura_servidor('d0000000-0000-0000-0000-0000000000f1') is not null, 'La auditoría funciona sin encargado');
set role authenticated;
select pruebas.como('00000000-0000-0000-0000-0000000000e1');
select pruebas.ok((select count(*) = 0 from subidas_facturas), 'Un encargado no ve las subidas de administración');
select pruebas.falla($$select registrar_subida('d0000000-0000-0000-0000-000000000001', (select sdv from s), 'x')$$, 'Un encargado no registra subidas');
select pruebas.falla($$insert into envios (cocina_id, encargado_id) values ((select sdv from s), null)$$, 'Un encargado no envía sin su nombre');
select pruebas.como('00000000-0000-0000-0000-00000000000a');
select pruebas.ok((select count(*) = 1 from subidas_facturas), 'Administración ve sus subidas');
select pruebas.falla($$update subidas_facturas set estado = 'descartada'$$, 'Las subidas solo cambian desde el servidor');
reset role;
\echo 'PRUEBAS DE SUBIDAS DE ADMINISTRACION SUPERADAS'
