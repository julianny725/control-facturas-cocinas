-- Pruebas del reporte 606. Usa d1 (aprobada) y su nota de crédito de pruebas anteriores.
\set ON_ERROR_STOP on
set client_min_messages = notice;
reset role;
set role authenticated;
select pruebas.como('00000000-0000-0000-0000-00000000000a');
select pruebas.ok(guardar_datos_606('[{"factura_id":"80000000-0000-0000-0000-0000000000d1","forma_pago":2,"fecha_pago":"2026-12-20","itbis":180}]') = 1, 'Administración completa datos del 606');
select guardar_datos_606('[{"factura_id":"80000000-0000-0000-0000-0000000000d1","tipo_gasto":9,"itbis":null,"cocina_id":"00000000-0000-0000-0000-000000000000"}]');
select pruebas.ok((select forma_pago = 2 and fecha_pago = '2026-12-20' and tipo_gasto = 9 and itbis is null and cocina_id = (select cocina_id from facturas where id = factura_id)
  and actualizado_por = '00000000-0000-0000-0000-00000000000a' from datos_606 where factura_id = '80000000-0000-0000-0000-0000000000d1'), 'Solo cambian los campos enviados y la cocina sale de la factura');
select guardar_datos_606(jsonb_build_array(jsonb_build_object('nota_id', (select id from notas_credito where estado = 'aprobada' limit 1), 'monto_base', 152.54, 'ncf_modificado', 'b0100000001')));
select pruebas.ok((select ncf_modificado = 'B0100000001' from datos_606 where nota_id is not null), 'También se completan notas de crédito');
select pruebas.falla($$select guardar_datos_606('[{"factura_id":"80000000-0000-0000-0000-0000000000d1","forma_pago":8}]')$$, 'Una forma de pago inexistente se rechaza');
select pruebas.falla($$select guardar_datos_606('[{"factura_id":"80000000-0000-0000-0000-0000000000d1","itbis":-1}]')$$, 'Un monto negativo se rechaza');
select pruebas.falla($$select guardar_datos_606('[{"forma_pago":1}]')$$, 'Hay que indicar la factura');
select pruebas.falla($$update datos_606 set forma_pago = 1$$, 'No se edita la tabla directamente');
select pruebas.falla($$delete from datos_606$$, 'No se borra');
select pruebas.ok(exists (select 1 from actividad where entidad = 'datos_606' and accion = 'update'), 'Los cambios quedan en el historial');
select pruebas.como('00000000-0000-0000-0000-0000000000e1');
select pruebas.falla($$select guardar_datos_606('[{"factura_id":"80000000-0000-0000-0000-0000000000d1","forma_pago":1}]')$$, 'Un encargado no completa el 606');
select pruebas.ok(not exists (select 1 from datos_606), 'Un encargado no ve los datos del 606');
reset role;
\echo 'PRUEBAS DEL REPORTE 606 SUPERADAS'
