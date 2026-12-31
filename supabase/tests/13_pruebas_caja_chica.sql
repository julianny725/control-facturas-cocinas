-- Pruebas de caja chica. e1 es encargado de Soy de Villa (SDV); e2, de Verneti (VRN).
\set ON_ERROR_STOP on
set client_min_messages = notice;
reset role;
-- Cocina GBC con su encargado: no tiene facturas de otras pruebas
insert into auth.users values ('00000000-0000-0000-0000-0000000000c1', 'caja@prueba.local');
insert into usuarios (id, nombre_completo, rol_id) values ('00000000-0000-0000-0000-0000000000c1', 'Encargado Caja', 'encargado_cocina');
insert into encargados (id, usuario_id, cocina_id, nombre_completo, estado_acceso)
select '10000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c1', id, 'Encargado Caja', 'activo' from cocinas where codigo = 'GBC';
create temp table c as select (select id from cocinas where codigo = 'GBC') k, (select id from cocinas where codigo = 'VRN') vrn, (now() at time zone 'America/Santo_Domingo')::date hoy;
grant select on c to authenticated;
create function pruebas.saldo() returns numeric language sql as $$ select saldo from saldos_caja where cocina_id = (select k from c) $$;
create function pruebas.decidir(n int, e text, t numeric default null) returns void language sql as $$
  select decidir_factura(('cf000000-0000-0000-0000-00000000000' || n)::uuid, e::app.estado_documento, t, 'prueba') $$;
grant execute on all functions in schema pruebas to authenticated;
set role authenticated;

select pruebas.como('00000000-0000-0000-0000-0000000000c1');
select pruebas.falla($$select mover_caja((select k from c), 'entrega', 100, (select hoy from c))$$, 'Un encargado no se entrega dinero');

select pruebas.como('00000000-0000-0000-0000-00000000000a');
select pruebas.falla($$select mover_caja((select k from c), 'retiro', 5, (select hoy from c))$$, 'No se retira de una caja que no existe');
select pruebas.falla($$select mover_caja((select k from c), 'entrega', 0, (select hoy from c))$$, 'La entrega debe ser positiva');
select pruebas.falla($$select mover_caja((select k from c), 'entrega', 5, (select hoy from c) + 3)$$, 'La entrega no lleva fecha futura');
select pruebas.falla($$select mover_caja((select k from c), 'gasto', 5, (select hoy from c))$$, 'Un gasto no se registra a mano');
select mover_caja((select k from c), 'entrega', 5000, (select hoy from c));
select mover_caja((select vrn from c), 'entrega', 700, (select hoy from c));
select pruebas.ok((select fondo = 5000 and saldo = 5000 and desde = (select hoy from c) from saldos_caja where cocina_id = (select k from c)), 'La primera entrega abre la caja, fija el fondo y la fecha de inicio');

-- El encargado envía tres documentos por su enlace
select pruebas.como('00000000-0000-0000-0000-0000000000c1');
select pruebas.ok((select count(*) = 1 from saldos_caja) and (select count(*) = 1 from movimientos_caja), 'El encargado solo ve la caja de su cocina');
insert into envios (id, cocina_id, encargado_id) select 'ce000000-0000-0000-0000-000000000001', k, '10000000-0000-0000-0000-0000000000c1' from c;
insert into documentos (id, envio_id, cocina_id, ruta_storage, nombre_original, tipo_mime, tamano_bytes, sha256, destino)
select ('cd000000-0000-0000-0000-00000000000' || n)::uuid, 'ce000000-0000-0000-0000-000000000001', k, 'caja/' || n, 'f.jpg', 'image/jpeg', 1, 'caja' || n, 'suplidor' from c, generate_series(1, 4) n;
select pruebas.ok((select count(*) = 4 from documentos where destino = 'caja_chica' and envio_id = 'ce000000-0000-0000-0000-000000000001'), 'Lo que envía un encargado va siempre a caja chica');
select pruebas.ok(pruebas.saldo() = 5000 and (select count(*) = 4 from facturas_caja), 'Una foto sin leer aparece, pero todavía no descuenta');

-- La lectura crea las facturas
reset role;
insert into facturas (id, documento_id, cocina_id, estado, total_ocr)
select ('cf000000-0000-0000-0000-00000000000' || n)::uuid, ('cd000000-0000-0000-0000-00000000000' || n)::uuid, k, 'pendiente_revision', n * 1000 from c, generate_series(1, 3) n;
set role authenticated;
select pruebas.ok(pruebas.saldo() = -1000, 'Cada factura leída se descuenta sola, aunque la caja quede en negativo');
select pruebas.falla($$select cambiar_destino_documento('cd000000-0000-0000-0000-000000000001', 'suplidor')$$, 'El encargado no saca una factura de su caja');
select pruebas.como('00000000-0000-0000-0000-0000000000e2');
select pruebas.ok((select count(*) = 0 from facturas_caja where cocina_id = (select k from c)), 'Otra cocina no ve esas facturas');

select pruebas.como('00000000-0000-0000-0000-00000000000a');
select pruebas.decidir(1, 'aprobada', 900);
select pruebas.ok(pruebas.saldo() = -900, 'Al aprobar cuenta el total aprobado');
select pruebas.decidir(2, 'rechazada');
select pruebas.ok(pruebas.saldo() = 1100, 'Al rechazar, el dinero vuelve a la caja');
select pruebas.decidir(3, 'posible_duplicado');
select pruebas.ok(pruebas.saldo() = 4100, 'Un posible duplicado no descuenta hasta decidirlo');
select pruebas.decidir(3, 'pendiente_revision');
reset role;
insert into facturas (id, documento_id, cocina_id, estado, total_ocr, reemplaza_factura_id)
select 'cf000000-0000-0000-0000-000000000004', 'cd000000-0000-0000-0000-000000000004', k, 'pendiente_revision', 3100, 'cf000000-0000-0000-0000-000000000003' from c;
set role authenticated;
select pruebas.ok(pruebas.saldo() = 1000, 'La foto nueva sustituye a la anterior, no se suman las dos');
select cambiar_destino_documento('cd000000-0000-0000-0000-000000000004', 'suplidor');
select cambiar_destino_documento('cd000000-0000-0000-0000-000000000003', 'suplidor');
select pruebas.ok(pruebas.saldo() = 4100, 'Una factura pasada a suplidores ya no descuenta de la caja');
select pruebas.ok(exists (select 1 from actividad where entidad = 'documentos' and accion = 'update' and entidad_id = 'cd000000-0000-0000-0000-000000000003'), 'El cambio de destino queda en el historial');
select pruebas.falla($$select cambiar_destino_documento('cd000000-0000-0000-0000-000000000003', 'otro')$$, 'El destino debe ser conocido');
select cambiar_destino_documento('cd000000-0000-0000-0000-000000000001', 'suplidor');
select registrar_pago(array['cf000000-0000-0000-0000-000000000001']::uuid[], 100, (select hoy from c), 'efectivo');
select pruebas.falla($$select cambiar_destino_documento('cd000000-0000-0000-0000-000000000001', 'caja_chica')$$, 'Una factura con pago registrado no pasa a caja chica');
select pruebas.ok(pruebas.saldo() = 5000, 'El saldo queda completo sin facturas de caja');

-- Una factura anterior a la apertura no descuenta
reset role;
insert into envios (id, cocina_id, encargado_id) select 'ce000000-0000-0000-0000-000000000002', k, '10000000-0000-0000-0000-0000000000c1' from c;
insert into documentos (id, envio_id, cocina_id, ruta_storage, nombre_original, tipo_mime, tamano_bytes, sha256)
select 'cd000000-0000-0000-0000-000000000005', 'ce000000-0000-0000-0000-000000000002', k, 'caja/5', 'f.jpg', 'image/jpeg', 1, 'caja5' from c;
insert into facturas (documento_id, cocina_id, estado, total_ocr) select 'cd000000-0000-0000-0000-000000000005', k, 'pendiente_revision', 50 from c;
select pruebas.ok(pruebas.saldo() = 4950, 'La factura del mismo día de la apertura sí cuenta');
update caja_chica set desde = desde + 1 where cocina_id = (select k from c);
select pruebas.ok(pruebas.saldo() = 5000, 'Una factura recibida antes de abrir la caja no cuenta');
set role authenticated;

select pruebas.falla($$insert into movimientos_caja (cocina_id, tipo, monto, fecha) values ((select k from c), 'entrega', 9, current_date)$$, 'No se insertan movimientos por fuera');
select pruebas.falla($$update movimientos_caja set monto = 1$$, 'Un movimiento no se edita');
select pruebas.falla($$delete from movimientos_caja$$, 'Un movimiento no se borra');
select pruebas.falla($$select mover_caja((select k from c), 'retiro', 5000.01, (select hoy from c))$$, 'No se retira más de lo que hay');
select mover_caja((select k from c), 'retiro', 1000, (select hoy from c), 'Sobrante');
select fijar_fondo_caja((select k from c), 4000);
select pruebas.ok((select fondo = 4000 and saldo = 4000 from saldos_caja where cocina_id = (select k from c)), 'Se retira dinero y se cambia el fondo');
select pruebas.falla($$select anular_movimiento_caja((select id from movimientos_caja where monto = 5000), ' ')$$, 'Anular exige motivo');
select anular_movimiento_caja((select id from movimientos_caja where monto = 5000), 'Monto mal escrito');
select pruebas.ok(pruebas.saldo() = -1000, 'Una entrega mal escrita se anula aunque la caja quede en negativo');
select pruebas.falla($$select anular_movimiento_caja((select id from movimientos_caja where monto = 5000), 'otra')$$, 'No se anula dos veces');
select pruebas.ok(exists (select 1 from actividad where entidad = 'movimientos_caja' and motivo = 'Monto mal escrito'), 'La anulación queda en el historial con su motivo');

select pruebas.como('00000000-0000-0000-0000-00000000000b');
select pruebas.ok((select count(*) = 2 from saldos_caja), 'El auditor ve las cajas');
select pruebas.falla($$select mover_caja((select k from c), 'entrega', 100, (select hoy from c))$$, 'El auditor no mueve dinero');
reset role;
\echo 'PRUEBAS DE CAJA CHICA SUPERADAS'
