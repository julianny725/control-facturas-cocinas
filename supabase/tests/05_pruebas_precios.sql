-- Pruebas de suplidores y precios (Fase 8). Reutiliza las facturas d1 y d4 de las pruebas de auditoría.
\set ON_ERROR_STOP on
set client_min_messages = notice;
reset role;

select pruebas.ok(app.rnc_digito_valido('131302963') and not app.rnc_digito_valido('131302964'), 'Dígito verificador de RNC');
select pruebas.ok(app.rnc_digito_valido('00113918205') and not app.rnc_digito_valido('00113918206'), 'Dígito verificador de cédula');
select pruebas.ok(app.unidad('Lbs.') = 'lb' and app.unidad('GALÓN') = 'galón' and app.unidad('Und') = 'unidad', 'Unidades normalizadas');

update facturas set rnc_proveedor = '101000091' where id = '80000000-0000-0000-0000-0000000000d6';
select pruebas.ok(app.auditar_factura('80000000-0000-0000-0000-0000000000d6') is not null, 'Re-auditoría');
select pruebas.ok('rnc_proveedor_digito' = any(pruebas.codigos('80000000-0000-0000-0000-0000000000d6')), 'Un RNC con dígito verificador inválido se señala');

insert into detalle_facturas (factura_id, linea, descripcion, cantidad, unidad, precio_unitario, subtotal) values
  ('80000000-0000-0000-0000-0000000000d1', 1, 'ARROZ SELECTO 125LB', 10, 'Lbs', 30, 300),
  ('80000000-0000-0000-0000-0000000000d1', 2, 'Aceite de soya', 1, 'caja', 900, 900),
  ('80000000-0000-0000-0000-0000000000d4', 1, 'Arroz', 10, 'libras', 40, 400);

set role authenticated;
select pruebas.como('00000000-0000-0000-0000-00000000000a');
insert into productos (nombre, unidad, alias) values ('Arroz', 'lb', '{arroz}'), ('Aceite', 'galón', '{aceite}');
select pruebas.ok((select count(*) from productos) = 2, 'Administración crea productos de referencia');
select pruebas.ok((select count(*) from historial_precios) = 0, 'Sin aprobación no se registra ningún precio');

select decidir_factura('80000000-0000-0000-0000-0000000000d1', 'aprobada', 1180, null);
select pruebas.ok((select count(*) = 1 and min(precio_unitario) = 30 and min(producto_normalizado) = 'Arroz' from historial_precios), 'Al aprobar se registra el precio del arroz');
select pruebas.ok(not exists (select 1 from historial_precios where producto_normalizado = 'Aceite'), 'El aceite en caja no se registra: la unidad no coincide con galón');

select decidir_factura('80000000-0000-0000-0000-0000000000d4', 'aprobada', 300, null);
select pruebas.ok((select count(*) from historial_precios) = 2, 'Segundo precio registrado');
select pruebas.ok(exists (select 1 from alertas where tipo = 'Aumento de precio' and factura_id = '80000000-0000-0000-0000-0000000000d4'), 'Un aumento sobre el promedio genera alerta');
select pruebas.ok(not exists (select 1 from alertas where tipo = 'Aumento de precio' and factura_id = '80000000-0000-0000-0000-0000000000d1'), 'El primer precio no genera alerta');

-- Suplidores
insert into proveedores (nombre_comercial, rnc) select 'Suplidor Prueba', rnc_proveedor from facturas where id = '80000000-0000-0000-0000-0000000000d1';
select pruebas.ok((select proveedor_id is not null from facturas where id = '80000000-0000-0000-0000-0000000000d3'), 'Registrar el suplidor enlaza sus facturas por RNC');

select pruebas.como('00000000-0000-0000-0000-0000000000e1');
select pruebas.ok((select count(*) from productos) = 0 and (select count(*) from historial_precios) = 0, 'Un encargado no ve productos ni precios');
select pruebas.falla($$insert into productos (nombre, unidad) values ('Pollo', 'lb')$$, 'Un encargado no crea productos');

reset role;
select pruebas.falla($$delete from historial_precios$$, 'El historial de precios no se borra');
select 'PRUEBAS DE PRECIOS SUPERADAS' as resultado;
