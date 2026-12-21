-- Pruebas de lectura OCR y corrección manual (Fase 6). Reutiliza usuarios y documentos de 01 y 02.
\set ON_ERROR_STOP on
set client_min_messages = notice;
reset role;
insert into documentos (id, envio_id, cocina_id, ruta_storage, nombre_original, tipo_mime, tamano_bytes, sha256)
select '40000000-0000-0000-0000-0000000000c1', id, cocina_id, cocina_id || '/2026/' || id || '/ocr1.jpg', 'ocr1.jpg', 'image/jpeg', 90000, repeat('c', 64)
from envios where id = '30000000-0000-0000-0000-0000000000a1';

-- ---------- Reserva de lecturas (solo el servidor) ----------
select pruebas.ok(reservar_lectura('40000000-0000-0000-0000-0000000000c1', 'claude-opus-5-5') is not null, 'El servidor reserva un documento para leerlo');
select pruebas.ok(reservar_lectura('40000000-0000-0000-0000-0000000000c1', 'claude-opus-5-5') is null, 'No se leen dos veces a la vez el mismo documento');
update lecturas_ocr set estado = 'con_errores', error = 'prueba', terminado_en = now() where documento_id = '40000000-0000-0000-0000-0000000000c1';
select pruebas.ok(reservar_lectura('40000000-0000-0000-0000-0000000000c1', 'claude-opus-5-5') is not null, 'Tras un error se puede reintentar');
update lecturas_ocr set estado = 'con_errores', terminado_en = now() where documento_id = '40000000-0000-0000-0000-0000000000c1' and estado = 'procesando';
select pruebas.ok(reservar_lectura('40000000-0000-0000-0000-0000000000c1', 'claude-opus-5-5') is not null, 'Tercer intento automático');
update lecturas_ocr set estado = 'con_errores', terminado_en = now() where documento_id = '40000000-0000-0000-0000-0000000000c1' and estado = 'procesando';
select pruebas.ok(reservar_lectura('40000000-0000-0000-0000-0000000000c1', 'claude-opus-5-5') is null, 'Los reintentos automáticos se detienen después de 3');
select pruebas.ok(reservar_lectura('40000000-0000-0000-0000-0000000000c1', 'claude-opus-5-5', '00000000-0000-0000-0000-00000000000a') is not null, 'Un usuario puede pedir otra lectura manualmente');

-- Factura creada por el servidor a partir de la lectura
insert into facturas (id, documento_id, cocina_id, ncf, rnc_proveedor, total_ocr, datos_ocr)
select '80000000-0000-0000-0000-000000000001', id, cocina_id, 'B0100000001', '101010101', 1000.00,
       '{"campos": {"ncf": {"valor": "B0100000001", "confianza": 90}, "total_ocr": {"valor": 1000, "confianza": 95}}, "lineas": [{"descripcion": "Arroz", "cantidad": 2}]}'
from documentos where id = '40000000-0000-0000-0000-0000000000c1';
insert into detalle_facturas (factura_id, linea, descripcion, cantidad, precio_unitario, subtotal) values ('80000000-0000-0000-0000-000000000001', 1, 'Arroz', 2, 500, 1000);
update lecturas_ocr set estado = 'procesado', terminado_en = now() where documento_id = '40000000-0000-0000-0000-0000000000c1' and estado = 'procesando';
select pruebas.ok(reservar_lectura('40000000-0000-0000-0000-0000000000c1', 'claude-opus-5-5', '00000000-0000-0000-0000-00000000000a') is null, 'Un documento que ya tiene factura no se vuelve a leer');
select pruebas.falla($$insert into facturas (documento_id, cocina_id) select documento_id, cocina_id from facturas where id = '80000000-0000-0000-0000-000000000001'$$, 'Un documento no produce dos facturas');

set role authenticated;
select pruebas.como('00000000-0000-0000-0000-00000000000a');
select pruebas.falla($$select reservar_lectura('40000000-0000-0000-0000-0000000000c1', 'x')$$, 'Los usuarios no pueden reservar lecturas directamente');
select pruebas.ok((select count(*) from lecturas_ocr where documento_id = '40000000-0000-0000-0000-0000000000c1') = 4, 'Administración ve el historial de lecturas');
delete from lecturas_ocr;
select pruebas.ok((select count(*) from lecturas_ocr) = 4, 'El historial de lecturas no se borra');

-- ---------- Corrección manual ----------
update facturas set ncf = 'B0100000002' where id = '80000000-0000-0000-0000-000000000001';
select pruebas.ok((select ncf from facturas where id = '80000000-0000-0000-0000-000000000001') = 'B0100000001', 'No se corrige una factura por fuera de corregir_factura()');
select pruebas.falla($$select corregir_factura('80000000-0000-0000-0000-000000000001', '{"ncf": "B0100000002"}', null, '')$$, 'Corregir exige un motivo');
select pruebas.falla($$select corregir_factura('80000000-0000-0000-0000-000000000001', '{"ncf": "X123"}', null, 'foto')$$, 'Un NCF con formato inválido se rechaza');
select pruebas.falla($$select corregir_factura('80000000-0000-0000-0000-000000000001', '{"rnc_proveedor": "12345"}', null, 'foto')$$, 'Un RNC con formato inválido se rechaza');
select pruebas.falla($$select corregir_factura('80000000-0000-0000-0000-000000000001', '{"estado": "aprobada"}', null, 'foto')$$, 'El estado no se cambia corrigiendo datos');
select pruebas.ok(corregir_factura('80000000-0000-0000-0000-000000000001', '{"ncf": "b01 0000 0002", "total_ocr": 1180, "rnc_proveedor": "1-01-01010-1"}'::jsonb, null, 'Leído de la foto') = 2, 'La corrección cuenta solo los campos que cambiaron');
select pruebas.ok((select ncf = 'B0100000002' and total_ocr = 1180 from facturas where id = '80000000-0000-0000-0000-000000000001'), 'El NCF se normaliza y los valores se guardan');
select pruebas.ok((select count(*) = 2 and bool_and(motivo = 'Leído de la foto' and usuario_id = '00000000-0000-0000-0000-00000000000a') from correcciones_factura where factura_id = '80000000-0000-0000-0000-000000000001'), 'Cada cambio queda con su autor y motivo');
select pruebas.ok((select valor_ocr = 'B0100000001' and valor_anterior = 'B0100000001' and valor_nuevo = 'B0100000002' from correcciones_factura where campo = 'ncf'), 'Se conserva lo que leyó el OCR, el valor anterior y el nuevo');
select pruebas.ok(corregir_factura('80000000-0000-0000-0000-000000000001', null, '[{"linea": 1, "cantidad": 3}, {"linea": 2, "descripcion": "Habichuelas", "cantidad": 1, "precio_unitario": 180}]'::jsonb, 'Faltaba una línea') = 5, 'Se corrigen y agregan líneas del detalle');
select pruebas.ok((select count(*) from detalle_facturas where factura_id = '80000000-0000-0000-0000-000000000001') = 2, 'El detalle tiene dos líneas');
select pruebas.ok(corregir_factura('80000000-0000-0000-0000-000000000001', null, '[{"linea": 2, "anulada": true}]'::jsonb, 'Línea repetida') = 1, 'Una línea se anula sin borrarla');
delete from correcciones_factura;
update correcciones_factura set motivo = 'x';
select pruebas.ok((select count(*) = 8 and bool_and(motivo <> 'x') from correcciones_factura), 'Las correcciones no se borran ni se modifican');
reset role;
select pruebas.falla($$delete from correcciones_factura$$, 'Ni siquiera el servidor borra correcciones');
set role authenticated;

select pruebas.como('00000000-0000-0000-0000-00000000000b');
select pruebas.falla($$select corregir_factura('80000000-0000-0000-0000-000000000001', '{"ncf": "B0100000003"}', null, 'auditor')$$, 'El auditor (sin permiso de corrección) no corrige');

select pruebas.como('00000000-0000-0000-0000-0000000000e2');
select pruebas.falla($$select corregir_factura('80000000-0000-0000-0000-000000000001', '{"ncf": "B0100000003"}', null, 'otra cocina')$$, 'Un encargado no corrige facturas');
select pruebas.ok((select count(*) from correcciones_factura) = 0, 'Un encargado no ve correcciones');

select pruebas.como('00000000-0000-0000-0000-00000000000a');
select decidir_factura('80000000-0000-0000-0000-000000000001', 'aprobada', 1180, null);
select pruebas.falla($$select corregir_factura('80000000-0000-0000-0000-000000000001', '{"ncf": "B0100000004"}', null, 'tarde')$$, 'Una factura aprobada ya no se corrige');

reset role;
select 'PRUEBAS DE OCR SUPERADAS' as resultado;
