-- Pruebas de cuentas por pagar. Usa d1 (aprobada por 1,180, con 180 de crédito aprobado) y d2 (sin aprobar).
\set ON_ERROR_STOP on
set client_min_messages = notice;
reset role;
set role authenticated;
select pruebas.como('00000000-0000-0000-0000-00000000000a');
select pruebas.falla($$select registrar_pago(array['80000000-0000-0000-0000-0000000000d1']::uuid[], 1000.01, current_date - 1, 'efectivo')$$, 'No se paga más de lo que se debe (descontados los créditos)');
select pruebas.falla($$select registrar_pago(array['80000000-0000-0000-0000-0000000000d2']::uuid[], 10, current_date - 1, 'efectivo')$$, 'Una factura sin aprobar no se paga');
select pruebas.falla($$select registrar_pago(array['80000000-0000-0000-0000-0000000000d1']::uuid[], 10, current_date + 3, 'efectivo')$$, 'No se registran pagos con fecha futura');
select pruebas.falla($$select registrar_pago(array['80000000-0000-0000-0000-0000000000d1']::uuid[], 10, current_date - 1, 'trueque')$$, 'La forma de pago debe ser conocida');
select pruebas.falla($$select registrar_pago(array['80000000-0000-0000-0000-0000000000d1']::uuid[], -5, current_date - 1, 'efectivo')$$, 'El monto debe ser positivo');
select pruebas.falla($$select registrar_pago(array['80000000-0000-0000-0000-0000000000d1', gen_random_uuid()]::uuid[], 1000, current_date - 1, 'efectivo')$$, 'Si una factura no existe no se registra ninguna');
select pruebas.ok((select count(*) = 0 from pagos_factura), 'Los pagos rechazados no dejan nada a medias');
select pruebas.ok(registrar_pago(array['80000000-0000-0000-0000-0000000000d1']::uuid[], 400, current_date - 1, 'transferencia', ' 123 ') = 1, 'Se registra un pago parcial');
select pruebas.ok((select monto = 400 and referencia = '123' and registrado_por = '00000000-0000-0000-0000-00000000000a' from pagos_factura), 'El pago guarda quién lo registró');
select pruebas.falla($$select registrar_pago(array['80000000-0000-0000-0000-0000000000d1']::uuid[], 601, current_date - 1, 'efectivo')$$, 'El segundo pago no supera lo que queda');
select registrar_pago(array['80000000-0000-0000-0000-0000000000d1']::uuid[], 600, current_date - 1, 'efectivo');
select pruebas.falla($$select registrar_pago(array['80000000-0000-0000-0000-0000000000d1']::uuid[], 1, current_date - 1, 'efectivo')$$, 'Una factura pagada no se paga otra vez');
select pruebas.falla($$insert into pagos_factura (factura_id, cocina_id, fecha, monto, metodo) select id, cocina_id, current_date, 1, 'efectivo' from facturas limit 1$$, 'No se insertan pagos por fuera de la función');
select pruebas.falla($$update pagos_factura set monto = 1$$, 'Un pago no se edita');
select pruebas.falla($$delete from pagos_factura$$, 'Un pago no se borra');
select pruebas.falla($$select anular_pago((select id from pagos_factura where monto = 600), ' ')$$, 'Anular exige motivo');
select anular_pago((select id from pagos_factura where monto = 600), 'Cheque devuelto');
select pruebas.falla($$select anular_pago((select id from pagos_factura where monto = 600), 'otra vez')$$, 'Un pago anulado no se anula de nuevo');
select pruebas.ok(exists (select 1 from actividad where entidad = 'pagos_factura' and accion = 'update' and motivo = 'Cheque devuelto'), 'La anulación queda en el historial con su motivo');
select pruebas.ok(registrar_pago(array['80000000-0000-0000-0000-0000000000d1']::uuid[], 600, current_date - 1, 'cheque') = 1, 'Tras anular, lo pendiente se puede pagar de nuevo');

-- Plazos y vencimientos
select fijar_plazo_suplidor('131302963', 30);
select fijar_plazo_suplidor('131302963', 15);
select pruebas.ok((select count(*) = 1 and max(dias) = 15 from plazos_pago), 'El plazo del suplidor se actualiza sin duplicarse');
select pruebas.falla($$select fijar_plazo_suplidor('131302963', 400)$$, 'Un plazo absurdo se rechaza');
select pruebas.falla($$select fijar_plazo_suplidor('123', 10)$$, 'El plazo necesita un RNC válido');
select fijar_vencimiento('80000000-0000-0000-0000-0000000000d1', current_date + 20);
select pruebas.ok((select fecha = current_date + 20 from vencimientos_pago), 'Se fija la fecha límite de una factura');
select pruebas.falla($$select fijar_vencimiento('80000000-0000-0000-0000-0000000000d1', '2001-01-01')$$, 'La fecha límite no es anterior a la factura');

-- Pago de varias facturas: dos copias de d1 creadas como servicio
reset role;
insert into documentos (id, envio_id, cocina_id, ruta_storage, nombre_original, tipo_mime, tamano_bytes, sha256)
select ('9a000000-0000-0000-0000-00000000000' || n)::uuid, d.envio_id, d.cocina_id, 'pago/' || n, 'p.jpg', 'image/jpeg', 1, 'pago' || n
  from facturas f join documentos d on d.id = f.documento_id, generate_series(1, 2) n where f.id = '80000000-0000-0000-0000-0000000000d1';
insert into facturas (id, documento_id, cocina_id, estado, total_aprobado)
select ('9b000000-0000-0000-0000-00000000000' || n)::uuid, ('9a000000-0000-0000-0000-00000000000' || n)::uuid, f.cocina_id, 'aprobada', n * 100.10
  from facturas f, generate_series(1, 2) n where f.id = '80000000-0000-0000-0000-0000000000d1';
set role authenticated;
select pruebas.falla($$select registrar_pago(array['9b000000-0000-0000-0000-000000000001', '9b000000-0000-0000-0000-000000000002']::uuid[], 300, current_date - 1, 'efectivo')$$, 'Varias facturas: el monto debe coincidir con lo que se debe');
select pruebas.ok(registrar_pago(array['9b000000-0000-0000-0000-000000000001', '9b000000-0000-0000-0000-000000000002', '9b000000-0000-0000-0000-000000000002']::uuid[], 300.30, current_date - 1, 'cheque', 'CK-9') = 2, 'Se pagan varias facturas a la vez, sin repetir');

select pruebas.como('00000000-0000-0000-0000-00000000000b');
select pruebas.ok((select count(*) > 0 from pagos_factura), 'El auditor ve los pagos');
select pruebas.falla($$select registrar_pago(array['80000000-0000-0000-0000-0000000000d1']::uuid[], 1, current_date - 1, 'efectivo')$$, 'El auditor no registra pagos');
select pruebas.falla($$select anular_pago((select id from pagos_factura where anulado_en is null limit 1), 'x')$$, 'El auditor no anula pagos');
select pruebas.como('00000000-0000-0000-0000-0000000000e1');
select pruebas.ok((select count(*) = 0 from pagos_factura) and (select count(*) = 0 from plazos_pago) and (select count(*) = 0 from vencimientos_pago), 'Un encargado no ve pagos ni plazos');
select pruebas.falla($$select registrar_pago(array['80000000-0000-0000-0000-0000000000d1']::uuid[], 1, current_date - 1, 'efectivo')$$, 'Un encargado no registra pagos');
reset role;
\echo 'PRUEBAS DE CUENTAS POR PAGAR SUPERADAS'
