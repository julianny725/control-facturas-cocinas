-- Pruebas de caja chica. e1 es encargado de Soy de Villa (SDV); e2, de Verneti (VRN).
\set ON_ERROR_STOP on
set client_min_messages = notice;
reset role;
select id as sdv from cocinas where codigo = 'SDV' \gset
select id as vrn from cocinas where codigo = 'VRN' \gset
create temp table c as select :'sdv'::uuid sdv, :'vrn'::uuid vrn; grant select on c to authenticated;
set role authenticated;

select pruebas.como('00000000-0000-0000-0000-0000000000e1');
select pruebas.falla($$select registrar_gasto_caja(gen_random_uuid(), 10, current_date - 1, 'Hielo', (select sdv from c) || '/a.jpg')$$, 'Sin caja abierta no se registran gastos');
select pruebas.falla($$select mover_caja((select sdv from c), 'entrega', 100, current_date - 1)$$, 'Un encargado no se entrega dinero');

select pruebas.como('00000000-0000-0000-0000-00000000000a');
select pruebas.falla($$select mover_caja((select sdv from c), 'retiro', 5, current_date - 1)$$, 'No se retira de una caja que no existe');
select pruebas.falla($$select mover_caja((select sdv from c), 'entrega', 0, current_date - 1)$$, 'La entrega debe ser positiva');
select pruebas.falla($$select mover_caja((select sdv from c), 'entrega', 5, current_date + 3)$$, 'La entrega no lleva fecha futura');
select pruebas.falla($$select mover_caja((select sdv from c), 'gasto', 5, current_date - 1)$$, 'Un gasto no se registra como entrega');
select mover_caja((select sdv from c), 'entrega', 5000, current_date - 1);
select mover_caja((select vrn from c), 'entrega', 700, current_date - 1);
select pruebas.ok((select fondo = 5000 and saldo = 5000 from saldos_caja where cocina_id = (select sdv from c)), 'La primera entrega abre la caja y fija el fondo');
select pruebas.falla($$select registrar_gasto_caja(gen_random_uuid(), 10, current_date - 1, 'Hielo', (select sdv from c) || '/a.jpg')$$, 'Administración no registra gastos del encargado');

select pruebas.como('00000000-0000-0000-0000-0000000000e1');
select pruebas.ok((select count(*) = 1 from saldos_caja) and (select count(*) = 1 from movimientos_caja), 'El encargado solo ve la caja de su cocina');
select registrar_gasto_caja('c0000000-0000-0000-0000-000000000001', 1250.50, current_date - 1, ' Hielo ', (select sdv from c) || '/1.jpg');
select registrar_gasto_caja('c0000000-0000-0000-0000-000000000001', 1250.50, current_date - 1, 'Hielo', (select sdv from c) || '/1.jpg');
select pruebas.ok((select saldo = 3749.50 from saldos_caja), 'El gasto baja el saldo una sola vez aunque se envíe dos veces');
select pruebas.ok((select detalle = 'Hielo' and encargado_id = '10000000-0000-0000-0000-0000000000e1' from movimientos_caja where tipo = 'gasto'), 'El gasto guarda quién lo hizo');
select pruebas.falla($$select registrar_gasto_caja(gen_random_uuid(), 3749.51, current_date - 1, 'Gas', (select sdv from c) || '/2.jpg')$$, 'No se gasta más de lo que queda');
select pruebas.falla($$select registrar_gasto_caja(gen_random_uuid(), 10, current_date - 1, ' ', (select sdv from c) || '/2.jpg')$$, 'El gasto exige decir en qué');
select pruebas.falla($$select registrar_gasto_caja(gen_random_uuid(), 10, current_date - 1, 'Gas', null)$$, 'El gasto exige foto');
select pruebas.falla($$select registrar_gasto_caja(gen_random_uuid(), 10, current_date - 1, 'Gas', (select vrn from c) || '/2.jpg')$$, 'La foto debe ser de su cocina');
select pruebas.falla($$select registrar_gasto_caja(gen_random_uuid(), 10, current_date - 1, 'Gas', (select sdv from c) || '/1.jpg')$$, 'Una foto no sirve para dos gastos');
select pruebas.falla($$select registrar_gasto_caja(gen_random_uuid(), 10, current_date + 3, 'Gas', (select sdv from c) || '/2.jpg')$$, 'El gasto no lleva fecha futura');
select pruebas.falla($$select registrar_gasto_caja(gen_random_uuid(), 10, current_date - 400, 'Gas', (select sdv from c) || '/2.jpg')$$, 'Una fecha muy vieja se rechaza');
select pruebas.falla($$select anular_movimiento_caja('c0000000-0000-0000-0000-000000000001', 'x')$$, 'El encargado no anula');
select pruebas.falla($$select fijar_fondo_caja((select sdv from c), 9)$$, 'El encargado no cambia el fondo');
select pruebas.falla($$insert into movimientos_caja (cocina_id, tipo, monto, fecha) values ((select sdv from c), 'entrega', 9, current_date)$$, 'No se insertan movimientos por fuera');
select pruebas.falla($$update movimientos_caja set monto = 1$$, 'Un movimiento no se edita');
select pruebas.falla($$delete from movimientos_caja$$, 'Un movimiento no se borra');
insert into storage.objects (bucket_id, name) select 'caja-chica', sdv || '/3.jpg' from c;
select pruebas.falla($$insert into storage.objects (bucket_id, name) select 'caja-chica', vrn || '/3.jpg' from c$$, 'No se suben fotos a otra cocina');
select pruebas.como('00000000-0000-0000-0000-0000000000e2');
select pruebas.ok((select count(*) = 0 from storage.objects where bucket_id = 'caja-chica'), 'Otra cocina no ve esas fotos');
select pruebas.como('00000000-0000-0000-0000-0000000000e3');
select pruebas.falla($$select registrar_gasto_caja(gen_random_uuid(), 1, current_date - 1, 'Gas', (select sdv from c) || '/9.jpg')$$, 'Un encargado inactivo no registra gastos');

select pruebas.como('00000000-0000-0000-0000-00000000000b');
select pruebas.ok((select count(*) = 2 from saldos_caja), 'El auditor ve las cajas');
select pruebas.falla($$select mover_caja((select sdv from c), 'entrega', 100, current_date - 1)$$, 'El auditor no mueve dinero');

select pruebas.como('00000000-0000-0000-0000-00000000000a');
select pruebas.falla($$select anular_movimiento_caja((select id from movimientos_caja where monto = 5000), 'x')$$, 'No se anula una entrega ya gastada');
select pruebas.falla($$select anular_movimiento_caja('c0000000-0000-0000-0000-000000000001', ' ')$$, 'Anular exige motivo');
select anular_movimiento_caja('c0000000-0000-0000-0000-000000000001', 'Recibo ilegible');
select pruebas.ok((select saldo = 5000 from saldos_caja where cocina_id = (select sdv from c)), 'Al anular un gasto, el dinero vuelve a la caja');
select pruebas.falla($$select anular_movimiento_caja('c0000000-0000-0000-0000-000000000001', 'otra')$$, 'No se anula dos veces');
select pruebas.ok(exists (select 1 from actividad where entidad = 'movimientos_caja' and motivo = 'Recibo ilegible'), 'La anulación queda en el historial con su motivo');
select pruebas.falla($$select mover_caja((select sdv from c), 'retiro', 5000.01, current_date - 1)$$, 'No se retira más de lo que hay');
select mover_caja((select sdv from c), 'retiro', 1000, current_date - 1, 'Sobrante');
select fijar_fondo_caja((select sdv from c), 4000);
select pruebas.ok((select fondo = 4000 and saldo = 4000 from saldos_caja where cocina_id = (select sdv from c)), 'Se retira dinero y se cambia el fondo');
reset role;
\echo 'PRUEBAS DE CAJA CHICA SUPERADAS'
