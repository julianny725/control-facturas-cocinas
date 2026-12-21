-- Pruebas de notas de crédito y clasificación (Fase 12). Usa d1 (aprobada por 1,180) y d2 (sin aprobar) de pruebas anteriores.
\set ON_ERROR_STOP on
set client_min_messages = notice;
reset role;

set role authenticated;
select pruebas.como('00000000-0000-0000-0000-00000000000a');
insert into notas_credito (factura_original_id, cocina_id, tipo, ncf, fecha, monto, motivo, estado)
values ('80000000-0000-0000-0000-0000000000d1', (select id from cocinas where codigo = 'GBC'), 'devolucion', 'b0400000001', current_date, 180, 'Devolución de aceite', 'aprobada');
select pruebas.ok((select estado = 'pendiente_revision' and ncf = 'B0400000001' and cocina_id = (select cocina_id from facturas where id = '80000000-0000-0000-0000-0000000000d1') from notas_credito), 'Una nota nueva entra pendiente, en la cocina de la factura y con NCF normalizado');
select pruebas.falla($$insert into notas_credito (factura_original_id, cocina_id, tipo, fecha, monto, motivo) select id, cocina_id, 'ajuste', current_date, 1100, 'x' from facturas where id = '80000000-0000-0000-0000-0000000000d1'$$, 'El crédito no puede superar lo que queda de la factura');
select pruebas.falla($$insert into notas_credito (factura_original_id, cocina_id, tipo, fecha, monto, motivo) select id, cocina_id, 'ajuste', current_date, 10, ' ' from facturas where id = '80000000-0000-0000-0000-0000000000d1'$$, 'Una nota sin motivo se rechaza');
update notas_credito set estado = 'aprobada';
select pruebas.ok((select estado = 'pendiente_revision' from notas_credito), 'Una nota no se aprueba editándola directamente');
select decidir_nota_credito((select id from notas_credito limit 1), 'aprobada', 'Conduce de devolución firmado');
select pruebas.ok((select estado = 'aprobada' and decidido_por = '00000000-0000-0000-0000-00000000000a' from notas_credito), 'Administración aprueba la nota con su nombre');
select pruebas.falla($$select decidir_nota_credito((select id from notas_credito limit 1), 'rechazada', 'x')$$, 'Una nota con decisión final no se vuelve a decidir');
select pruebas.ok(exists (select 1 from actividad where entidad = 'notas_credito' and accion = 'update' and motivo = 'Conduce de devolución firmado'), 'La aprobación queda en el historial con su motivo');

insert into notas_credito (factura_original_id, cocina_id, tipo, fecha, monto, motivo)
select id, cocina_id, 'nota_credito', current_date, 50, 'Descuento posterior' from facturas where id = '80000000-0000-0000-0000-0000000000d2';
select pruebas.falla($$select decidir_nota_credito((select id from notas_credito where monto = 50), 'aprobada', null)$$, 'No se aprueba un crédito de una factura que no está aprobada');

-- Clasificación
select pruebas.ok(clasificar_factura('80000000-0000-0000-0000-0000000000d1', (select id from categorias_gastos where nombre = 'Arroz y granos'),
  jsonb_build_array(jsonb_build_object('linea', 1, 'categoria_id', (select id from categorias_gastos where nombre = 'Arroz y granos')),
                    jsonb_build_object('linea', 2, 'categoria_id', (select id from categorias_gastos where nombre = 'Aceites'))), 'Clasificación revisada') = 3, 'Clasificar devuelve los cambios hechos');
select pruebas.ok((select count(*) = 2 from detalle_facturas d join categorias_gastos c on c.id = d.categoria_id where factura_id = '80000000-0000-0000-0000-0000000000d1'), 'Se clasifican las líneas de una factura aprobada');
select pruebas.ok((select count(*) = 3 from correcciones_factura where factura_id = '80000000-0000-0000-0000-0000000000d1' and campo = 'categoria_id'), 'Cada cambio de categoría queda registrado');
select pruebas.falla($$select clasificar_factura('80000000-0000-0000-0000-0000000000d1', null, '[]', '')$$, 'Clasificar exige motivo');

select pruebas.como('00000000-0000-0000-0000-0000000000e1');
select pruebas.falla($$select clasificar_factura('80000000-0000-0000-0000-0000000000d1', null, '[]', 'x')$$, 'Un encargado no clasifica');
select pruebas.falla($$select decidir_nota_credito((select id from notas_credito limit 1), 'rechazada', 'x')$$, 'Un encargado no decide notas de crédito');

select pruebas.como('00000000-0000-0000-0000-00000000000a');
delete from categorias_gastos where nombre = 'Otros';
select pruebas.ok(exists (select 1 from categorias_gastos where nombre = 'Otros'), 'Las categorías no se borran');
reset role;
\echo 'PRUEBAS DE GASTOS Y NOTAS DE CRÉDITO SUPERADAS'
