-- Pruebas del renglón de Betaagro.
\set ON_ERROR_STOP on
set client_min_messages = notice;
reset role;
create temp table b as select (select id from cocinas where codigo = 'BTA') bta, (select id from cocinas where codigo = 'SDV') sdv, (select id from cocinas where codigo = 'VRN') vrn,
  (select id from categorias_gastos where nombre = 'Carnes') carnes, (select id from categorias_gastos where nombre = 'Arroz y granos') arroz, (select id from categorias_gastos where nombre = 'Vegetales') vegetales;
grant select on b to authenticated, service_role;
select pruebas.ok((select count(*) = 1 from cocinas where tipo = 'empresa') and (select count(*) = 6 from cocinas where tipo = 'cocina' and codigo in ('SDV','VRN','HLT','NSP','ONG','GBC')), 'Betaagro es empresa y las seis siguen siendo cocinas');
select pruebas.ok((select count(*) = 6 from categorias_gastos c join empresas e on e.id = c.solo_empresa_id where e.rnc = '132697571'), 'Las seis categorías van solo a Betaagro');

set role service_role;
insert into subidas_facturas (id, subido_por, ruta_temporal, nombre_original, tipo_mime, tamano_bytes, sha256, estado)
select ('d1000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-00000000000a', 'b/' || n, n || '.jpg', 'image/jpeg', 10, 'huella-b' || n, 'leyendo' from generate_series(1, 7) n;
select registrar_subida('d1000000-0000-0000-0000-000000000001', bta, bta || '/x/1.jpg') from b;
select registrar_subida(('d1000000-0000-0000-0000-00000000000' || n)::uuid, sdv, sdv || '/x/' || n || '.jpg') from b, generate_series(2, 7) n;
reset role;
update documentos set destino = 'caja_chica' where id = 'd1000000-0000-0000-0000-000000000007';
set role service_role;
insert into facturas (id, documento_id, cocina_id, estado, semaforo, rnc_comprador, razon_social_comprador, categoria_id, fecha_emision)
select ('d1000000-0000-0000-0000-0000000000f' || n)::uuid, ('d1000000-0000-0000-0000-00000000000' || n)::uuid, case when n = 1 then bta else sdv end, 'pendiente_revision', 'amarillo', rnc, nombre,
       case c when 'carnes' then carnes when 'arroz' then arroz end, current_date - 5
  from b, (values (1, '132697571', 'BETAAGRO SRL', 'carnes'), (2, '131302963', 'Soy de Villa', 'carnes'), (3, '131302963', 'Soy de Villa', 'arroz'),
                  (4, null, 'Beta Agro, S.R.L.', 'carnes'), (5, null, null, 'carnes'), (6, '131302963', 'Soy de Villa', 'arroz'), (7, '131302963', 'Soy de Villa', 'carnes')) v(n, rnc, nombre, c);
insert into detalle_facturas (factura_id, linea, descripcion, subtotal, categoria_id) select 'd1000000-0000-0000-0000-0000000000f6', 1, 'Tomate', 100, vegetales from b;
select auditar_factura_servidor(('d1000000-0000-0000-0000-0000000000f' || n)::uuid) is not null from generate_series(1, 7) n;
reset role;
create function pg_temp.regla(n int) returns text language sql as $$
  select coalesce((select x->>'gravedad' from auditoria_vigente a, jsonb_array_elements(a.hallazgos) x where a.factura_id = ('d1000000-0000-0000-0000-0000000000f' || n)::uuid and x->>'codigo' = 'categoria_otra_empresa'), 'no') $$;
create function pg_temp.avisos(n int) returns bigint language sql as $$
  select count(*) from alertas where factura_id = ('d1000000-0000-0000-0000-0000000000f' || n)::uuid and tipo = 'Compra que debe ir a Betaagro' $$;
select pruebas.ok((select hallazgos @> '[{"codigo":"rnc_comprador_ok"}]' from auditoria_vigente where factura_id = 'd1000000-0000-0000-0000-0000000000f1') and pg_temp.regla(1) = 'no', 'Carne a nombre de Betaagro: RNC correcto y sin alerta');
select pruebas.ok(pg_temp.regla(2) = 'alta' and pg_temp.avisos(2) = 1, 'Carne a nombre de otra empresa: una alerta');
select pruebas.ok((select x->>'mensaje' like 'Es una compra de carnes a nombre de Soy de Villa. Esas compras van solo a nombre de %' from auditoria_vigente a, jsonb_array_elements(a.hallazgos) x where a.factura_id = 'd1000000-0000-0000-0000-0000000000f2' and x->>'codigo' = 'categoria_otra_empresa'), 'La alerta dice a nombre de quién vino y de quién debe ser');
select pruebas.ok(pg_temp.regla(3) = 'no', 'Arroz a nombre de una cocina: sin alerta');
select pruebas.ok(pg_temp.regla(4) = 'no', 'Reconoce a Betaagro por el nombre cuando falta el RNC');
select pruebas.ok(pg_temp.regla(5) = 'no', 'Sin comprador leído no se acusa a nadie');
select pruebas.ok(pg_temp.regla(6) = 'media' and pg_temp.avisos(6) = 0, 'Compra mixta con vegetales: se señala, sin alerta');

select pruebas.ok(pg_temp.regla(7) = 'no' and pg_temp.avisos(7) = 0, 'Carne enviada por un encargado: va a su caja chica, sin alerta');
set role authenticated;
select pruebas.como('00000000-0000-0000-0000-00000000000a');
select anotar_cocina_compra('d1000000-0000-0000-0000-000000000001', vrn) from b;
select pruebas.ok((select cocina_id = (select vrn from b) and anotado_por is not null from compras_cocina), 'Administración anota para qué cocina fue');
select anotar_cocina_compra('d1000000-0000-0000-0000-000000000001', null);
select pruebas.ok((select cocina_id is null from compras_cocina), 'Y puede quitarlo');
select pruebas.falla($$select anotar_cocina_compra('d1000000-0000-0000-0000-000000000003', (select vrn from b))$$, 'No se anota en facturas de una cocina');
select pruebas.falla($$select anotar_cocina_compra('d1000000-0000-0000-0000-000000000001', (select bta from b))$$, 'Betaagro no es una cocina');
select pruebas.falla($$update compras_cocina set cocina_id = null$$, 'La anotación solo cambia por su función');
select clasificar_factura('d1000000-0000-0000-0000-0000000000f3', vegetales, '[]', 'eran vegetales') from b;
select pruebas.como('00000000-0000-0000-0000-0000000000e1');
select pruebas.ok((select count(*) = 0 from compras_cocina) and (select count(*) = 0 from cocinas where codigo = 'BTA'), 'Un encargado no ve Betaagro');
select pruebas.falla($$select anotar_cocina_compra('d1000000-0000-0000-0000-000000000001', (select sdv from b))$$, 'Un encargado no anota');
reset role;
select pruebas.ok(pg_temp.avisos(3) = 1, 'Al reclasificarla como vegetales sale la alerta');
\echo 'PRUEBAS DE BETAAGRO SUPERADAS'
