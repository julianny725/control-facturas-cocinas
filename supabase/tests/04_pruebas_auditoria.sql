-- Pruebas de auditoría (Fase 7). Reutiliza usuarios, cocinas y el envío 30…a1 (Soy de Villa) de las pruebas anteriores.
\set ON_ERROR_STOP on
set client_min_messages = notice;
reset role;

update empresas set rnc = '130000018' where razon_social = 'Soy de Villa';
update empresas set rnc = '130000026' where razon_social = 'Grupo Verneti';

-- Seis documentos y facturas de prueba (como servidor)
insert into documentos (id, envio_id, cocina_id, ruta_storage, nombre_original, tipo_mime, tamano_bytes, sha256)
select ('40000000-0000-0000-0000-0000000000d' || n)::uuid, e.id, e.cocina_id, e.cocina_id || '/2026/' || e.id || '/aud' || n || '.jpg', 'aud' || n || '.jpg', 'image/jpeg', 1000, repeat(n::text, 64)
from envios e, generate_series(1, 6) n where e.id = '30000000-0000-0000-0000-0000000000a1';

create function pruebas.factura(n int, rnc_prov text, rnc_comp text, ncf text, emision date, total numeric) returns uuid language sql as $$
  insert into facturas (id, documento_id, cocina_id, periodo_id, rnc_proveedor, rnc_comprador, ncf, fecha_emision, total_ocr)
  select ('80000000-0000-0000-0000-0000000000d' || n)::uuid, d.id, d.cocina_id, e.periodo_id, rnc_prov, rnc_comp, ncf, emision, total
  from documentos d join envios e on e.id = d.envio_id where d.id = ('40000000-0000-0000-0000-0000000000d' || n)::uuid
  returning id
$$;
create function pruebas.codigos(f uuid) returns text[] language sql as $$
  select array(select x->>'codigo' from auditorias_ia a, jsonb_array_elements(a.hallazgos) x
               where a.factura_id = f and a.creado_en = (select max(creado_en) from auditorias_ia where factura_id = f))
$$;
create function pruebas.ultima(f uuid) returns auditorias_ia language sql as $$
  select * from auditorias_ia where factura_id = f order by creado_en desc limit 1
$$;

select pruebas.ok(pruebas.factura(1, '101000092', '130000018', 'B0100000500', current_date, 1180) is not null, 'Factura de prueba');
select pruebas.ok(pruebas.factura(2, '101000082', '130000026', 'B0100000600', current_date, 500) is not null, 'Factura de prueba');
select pruebas.ok(pruebas.factura(3, '101000092', '130000018', 'B0100000500', current_date, 999) is not null, 'Factura de prueba');
select pruebas.ok(pruebas.factura(4, '101000074', '130000018', 'B0100000700', current_date + 5, 300) is not null, 'Factura de prueba');
select pruebas.ok(pruebas.factura(5, '130000018', '130000018', 'B0200000800', current_date, 200) is not null, 'Factura de prueba');
select pruebas.ok(pruebas.factura(6, '101000066', null, null, current_date - 90, null) is not null, 'Factura de prueba');
select pruebas.ok(bool_and(app.auditar_factura(id) is not null), 'Se auditan las seis facturas') from (select id from facturas where id::text like '80000000-0000-0000-0000-0000000000d%' order by id) x;

select pruebas.ok((pruebas.ultima('80000000-0000-0000-0000-0000000000d1')).semaforo = 'verde' and (pruebas.ultima('80000000-0000-0000-0000-0000000000d1')).estado_sugerido = 'aprobada', 'Factura correcta: semáforo verde y se recomienda aprobar');
select pruebas.ok('rnc_comprador_ok' = any(pruebas.codigos('80000000-0000-0000-0000-0000000000d1')), 'El RNC del comprador coincide con la empresa autorizada');
select pruebas.ok((select estado = 'pendiente_revision' from facturas where id = '80000000-0000-0000-0000-0000000000d1'), 'La auditoría no aprueba: el estado sigue pendiente');
select pruebas.ok('rnc_comprador_no_autorizado' = any(pruebas.codigos('80000000-0000-0000-0000-0000000000d2')) and (pruebas.ultima('80000000-0000-0000-0000-0000000000d2')).estado_sugerido = 'rnc_no_coincide', 'RNC de otra empresa: no autorizado para esta cocina');
select pruebas.ok((select semaforo = 'rojo' from facturas where id = '80000000-0000-0000-0000-0000000000d2'), 'El semáforo visible pasa a rojo');
select pruebas.ok('ncf_duplicado' = any(pruebas.codigos('80000000-0000-0000-0000-0000000000d3')) and (pruebas.ultima('80000000-0000-0000-0000-0000000000d3')).estado_sugerido = 'posible_duplicado', 'NCF repetido del mismo suplidor: posible duplicado');
select pruebas.ok('fecha_futura' = any(pruebas.codigos('80000000-0000-0000-0000-0000000000d4')), 'Fecha de emisión posterior a la recepción');
select pruebas.ok(pruebas.codigos('80000000-0000-0000-0000-0000000000d5') @> array['rnc_iguales', 'rnc_proveedor_es_empresa', 'ncf_consumo'], 'RNC confundidos y comprobante de consumo');
select pruebas.ok(pruebas.codigos('80000000-0000-0000-0000-0000000000d6') @> array['rnc_comprador_falta', 'ncf_falta', 'total_falta', 'fecha_antigua', 'fuera_del_corte'] and (pruebas.ultima('80000000-0000-0000-0000-0000000000d6')).estado_sugerido = 'datos_incompletos', 'Datos faltantes y factura antigua');

select pruebas.ok((select count(*) from alertas where factura_id = '80000000-0000-0000-0000-0000000000d2') = 1, 'Un hallazgo grave genera una alerta');
select pruebas.ok(app.auditar_factura('80000000-0000-0000-0000-0000000000d2') is not null, 'Re-auditoría');
select pruebas.ok((select count(*) from alertas where factura_id = '80000000-0000-0000-0000-0000000000d2') = 1, 'Re-auditar no repite la alerta');

-- Empresa sin RNC registrado
update empresas set rnc = null where razon_social = 'Soy de Villa';
select pruebas.ok(app.auditar_factura('80000000-0000-0000-0000-0000000000d1') is not null, 'Re-auditoría');
select pruebas.ok('rnc_empresa_sin_configurar' = any(pruebas.codigos('80000000-0000-0000-0000-0000000000d1')) and (pruebas.ultima('80000000-0000-0000-0000-0000000000d1')).estado_sugerido = 'pendiente_revision', 'Sin RNC de la empresa no se recomienda aprobar');
update empresas set rnc = '130000018' where razon_social = 'Soy de Villa';

set role authenticated;
select pruebas.como('00000000-0000-0000-0000-00000000000a');
select pruebas.ok((select count(*) from auditorias_ia where factura_id = '80000000-0000-0000-0000-0000000000d4') = 1, 'Administración ve la auditoría');
select pruebas.ok(corregir_factura('80000000-0000-0000-0000-0000000000d4', jsonb_build_object('fecha_emision', current_date::text), null, 'Fecha mal leída') = 1, 'Corrección de la fecha');
select pruebas.ok((select count(*) from auditorias_ia where factura_id = '80000000-0000-0000-0000-0000000000d4') = 2 and not ('fecha_futura' = any(pruebas.codigos('80000000-0000-0000-0000-0000000000d4'))), 'Corregir vuelve a auditar una sola vez y el hallazgo desaparece');

select pruebas.como('00000000-0000-0000-0000-00000000000b');
select pruebas.ok(reauditar('80000000-0000-0000-0000-0000000000d1') = 0, 'El auditor limitado a Hiltan no audita facturas de Soy de Villa');
reset role;
delete from usuario_permisos where usuario_id = '00000000-0000-0000-0000-00000000000b' and permiso_id = 'cocinas.ver_todas';
set role authenticated;
select pruebas.ok(reauditar('80000000-0000-0000-0000-0000000000d1') = 1, 'El auditor con acceso a todas las cocinas vuelve a auditar');
select pruebas.falla($$select auditar_factura_servidor('80000000-0000-0000-0000-0000000000d1')$$, 'La función del servidor no la ejecutan los usuarios');

select pruebas.como('00000000-0000-0000-0000-0000000000e1');
select pruebas.falla($$select reauditar()$$, 'Un encargado no audita');
select pruebas.ok((select count(*) from auditorias_ia) = 0, 'Un encargado no ve las auditorías');

reset role;
select pruebas.falla($$delete from auditorias_ia$$, 'Las auditorías no se borran');
select 'PRUEBAS DE AUDITORÍA SUPERADAS' as resultado;
