-- Pruebas de cierre semanal, excepciones y expedientes (Fase 13). Usa la factura d2 (sin aprobar) de pruebas anteriores.
\set ON_ERROR_STOP on
set client_min_messages = notice;
reset role;
insert into periodos_semanales (id, cocina_id, apertura, cierre, estado) values
  ('90000000-0000-0000-0000-0000000000a1', null, '2020-01-06 04:00+00', '2020-01-13 03:59+00', 'abierto'),
  ('90000000-0000-0000-0000-0000000000a2', null, now() - interval '1 day', now() + interval '6 days', 'abierto');
update facturas set periodo_id = '90000000-0000-0000-0000-0000000000a1' where id = '80000000-0000-0000-0000-0000000000d2';

set role authenticated;
select pruebas.como('00000000-0000-0000-0000-00000000000a');
select pruebas.ok((select sum((c->>'pendientes')::int + (c->>'observadas')::int) >= 1 from jsonb_array_elements(resumen_periodo('90000000-0000-0000-0000-0000000000a1')->'cocinas') c), 'El resumen del período cuenta la factura sin decisión');
select pruebas.falla($$select cerrar_periodo('90000000-0000-0000-0000-0000000000a2', 'Cierre adelantado de prueba')$$, 'No se cierra una semana que sigue recibiendo');
select pruebas.falla($$select cerrar_periodo('90000000-0000-0000-0000-0000000000a1')$$, 'Con pendientes no se cierra sin justificación');
select pruebas.falla($$select cerrar_periodo('90000000-0000-0000-0000-0000000000a1', 'corta')$$, 'La justificación debe explicar el motivo');

select pruebas.como('00000000-0000-0000-0000-0000000000e1');
select pruebas.falla($$select cerrar_periodo('90000000-0000-0000-0000-0000000000a1', 'Cierre hecho por un encargado')$$, 'Un encargado no cierra semanas');
select pruebas.falla($$select resumen_periodo('90000000-0000-0000-0000-0000000000a1')$$, 'Un encargado no ve el resumen de cortes');

select pruebas.como('00000000-0000-0000-0000-00000000000a');
select pruebas.ok((cerrar_periodo('90000000-0000-0000-0000-0000000000a1', 'Cierre autorizado con una factura pendiente')->>'pendientes')::int >= 1, 'Administración cierra con justificación expresa');
select pruebas.ok((select estado = 'cerrado' and cierre_con_pendientes and cerrado_por = '00000000-0000-0000-0000-00000000000a' from periodos_semanales where id = '90000000-0000-0000-0000-0000000000a1'), 'El cierre guarda quién cerró y que había pendientes');
select pruebas.ok(exists (select 1 from actividad where entidad = 'periodos_semanales' and entidad_id = '90000000-0000-0000-0000-0000000000a1' and motivo = 'Cierre autorizado con una factura pendiente'), 'El cierre queda en el historial con su justificación');
select pruebas.falla($$select cerrar_periodo('90000000-0000-0000-0000-0000000000a1', 'Segundo cierre de la semana')$$, 'Una semana cerrada no se vuelve a cerrar');
select pruebas.falla($$update periodos_semanales set estado = 'abierto' where id = '90000000-0000-0000-0000-0000000000a1'$$, 'Una semana cerrada no se reabre');

-- Excepciones después del cierre
select pruebas.falla($$select decidir_factura('80000000-0000-0000-0000-0000000000d2', 'rechazada', null, 'Factura repetida')$$, 'En una semana cerrada no se decide por la vía normal');
select pruebas.falla($$select decidir_factura_excepcion('80000000-0000-0000-0000-0000000000d2', 'rechazada', null, 'Factura repetida', 'corta')$$, 'La excepción exige explicación');
select decidir_factura_excepcion('80000000-0000-0000-0000-0000000000d2', 'rechazada', null, 'Factura repetida', 'Llegó la confirmación del suplidor después del cierre');
select pruebas.ok((select estado = 'rechazada' from facturas where id = '80000000-0000-0000-0000-0000000000d2'), 'La excepción autorizada aplica la decisión');
select pruebas.ok((select count(*) = 1 from excepciones_periodo where factura_id = '80000000-0000-0000-0000-0000000000d2' and estado_nuevo = 'rechazada'), 'La excepción queda registrada como operación adicional');
select pruebas.ok(exists (select 1 from aprobaciones where factura_id = '80000000-0000-0000-0000-0000000000d2' and estado_nuevo = 'rechazada'), 'La decisión de excepción también deja evidencia en aprobaciones');
select pruebas.ok(coalesce(current_setting('app.excepcion_autorizada', true), '') = '', 'La autorización de la excepción no queda abierta para otras operaciones');
reset role;
select pruebas.falla($$update facturas set nombre_proveedor = 'Cambio' where id = '80000000-0000-0000-0000-0000000000d2'$$, 'Tras la excepción la factura vuelve a quedar protegida');
set role authenticated;
select pruebas.como('00000000-0000-0000-0000-00000000000a');

-- Expedientes
insert into expedientes (periodo_id, cocina_id, tipo, ruta_storage, sha256, tamano_bytes, paginas, facturas, al_cierre)
values ('90000000-0000-0000-0000-0000000000a1', null, 'completo', '90000000-0000-0000-0000-0000000000a1/consolidado/expediente.pdf', 'abc', 100, 3, 1, true);
select pruebas.ok((select generado_por = '00000000-0000-0000-0000-00000000000a' from expedientes), 'El expediente registra quién lo generó');
select pruebas.falla($$insert into expedientes (periodo_id, tipo, ruta_storage, sha256, tamano_bytes) values ('90000000-0000-0000-0000-0000000000a1', 'completo', 'otra/ruta.pdf', 'x', 1)$$, 'La ruta del expediente debe estar dentro de su período');
delete from expedientes;
update expedientes set sha256 = 'otro';
select pruebas.ok((select count(*) = 1 and min(sha256) = 'abc' from expedientes), 'Un expediente no se borra ni se modifica');
reset role;
select pruebas.falla($$delete from expedientes$$, 'Ni siquiera el servidor borra un expediente');
set role authenticated;
select pruebas.como('00000000-0000-0000-0000-0000000000e1');
select pruebas.falla($$insert into expedientes (periodo_id, tipo, ruta_storage, sha256, tamano_bytes) values ('90000000-0000-0000-0000-0000000000a1', 'completo', '90000000-0000-0000-0000-0000000000a1/x.pdf', 'x', 1)$$, 'Un encargado no genera expedientes');
select pruebas.ok((select count(*) = 0 from expedientes), 'Un encargado no ve los expedientes');
reset role;
\echo 'PRUEBAS DE CIERRE Y EXPEDIENTES SUPERADAS'
