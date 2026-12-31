-- Pruebas del cierre y la reposición. Cocina HLT con su propio encargado, sin facturas de otras pruebas.
\set ON_ERROR_STOP on
set client_min_messages = notice;
reset role;
insert into auth.users values ('00000000-0000-0000-0000-0000000000c2', 'cierre@prueba.local');
insert into usuarios (id, nombre_completo, rol_id) values ('00000000-0000-0000-0000-0000000000c2', 'Encargado Cierre', 'encargado_cocina');
insert into encargados (id, usuario_id, cocina_id, nombre_completo, estado_acceso)
select '10000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000c2', id, 'Encargado Cierre', 'activo' from cocinas where codigo = 'HLT';
create temp table q as select (select id from cocinas where codigo = 'HLT') k, (now() at time zone 'America/Santo_Domingo')::date hoy;
grant select on q to authenticated;
create function pruebas.cierre(n int) returns cierres_caja_resultado language sql as $$ select * from cierres_caja_resultado where id = ('ca000000-0000-0000-0000-00000000000' || n)::uuid $$;
create function pruebas.saldo2() returns numeric language sql as $$ select saldo from saldos_caja where cocina_id = (select k from q) $$;
-- n = número de factura, hace = cuántas horas atrás se recibió, r = a cuál reemplaza
create function pruebas.factura(n int, hace interval, total numeric, r int default null) returns void language plpgsql as $$
declare u text := lpad(n::text, 3, '0');
begin
  insert into envios (id, cocina_id, encargado_id) select ('be000000-0000-0000-0000-000000000' || u)::uuid, k, '10000000-0000-0000-0000-0000000000c2' from q;
  -- La fecha de recepción no se puede cambiar: solo aquí se simula el paso del tiempo
  set local session_replication_role = replica;
  update envios set recibido_en = now() - hace where id = ('be000000-0000-0000-0000-000000000' || u)::uuid;
  set local session_replication_role = origin;
  insert into documentos (id, envio_id, cocina_id, ruta_storage, nombre_original, tipo_mime, tamano_bytes, sha256)
  select ('bd000000-0000-0000-0000-000000000' || u)::uuid, ('be000000-0000-0000-0000-000000000' || u)::uuid, k, 'cierre/' || n, 'f.jpg', 'image/jpeg', 1, 'cierre' || n from q;
  if total is not null then
    insert into facturas (id, documento_id, cocina_id, estado, total_ocr, reemplaza_factura_id)
    select ('bf000000-0000-0000-0000-000000000' || u)::uuid, ('bd000000-0000-0000-0000-000000000' || u)::uuid, k, 'pendiente_revision', total,
           case when r is not null then ('bf000000-0000-0000-0000-000000000' || lpad(r::text, 3, '0'))::uuid end from q;
  end if;
end $$;
grant execute on all functions in schema pruebas to authenticated;
set role authenticated;

select pruebas.como('00000000-0000-0000-0000-0000000000c2');
select pruebas.falla($$select enviar_cierre_caja('ca000000-0000-0000-0000-000000000001', 5, (select k from q) || '/1.jpg')$$, 'Sin caja no hay cierre');
select pruebas.como('00000000-0000-0000-0000-00000000000a');
select mover_caja((select k from q), 'entrega', 5000, (select hoy from q) - 3);
select pruebas.ok((select aviso = 1000 from saldos_caja where cocina_id = (select k from q)), 'Sin fijarlo, el aviso es la quinta parte del fondo');
select pruebas.falla($$select configurar_caja((select k from q), 5000, 5000)$$, 'El aviso debe ser menor que el fondo');
select configurar_caja((select k from q), 5000, 1500);
select pruebas.ok((select aviso = 1500 and fondo = 5000 from saldos_caja where cocina_id = (select k from q)), 'Se fija el monto del aviso');
reset role;
select pruebas.factura(1, '5 hours', 1200);
select pruebas.factura(2, '4 hours', null);
set role authenticated;

select pruebas.como('00000000-0000-0000-0000-0000000000c2');
select pruebas.falla($$select configurar_caja((select k from q), 5000, 1)$$, 'El encargado no cambia el aviso');
select pruebas.falla($$select enviar_cierre_caja('ca000000-0000-0000-0000-000000000001', 3500, null)$$, 'El conteo lleva foto');
select pruebas.falla($$select enviar_cierre_caja('ca000000-0000-0000-0000-000000000001', 3500, 'otra-cocina/1.jpg')$$, 'La foto es de su cocina');
select pruebas.falla($$select enviar_cierre_caja('ca000000-0000-0000-0000-000000000001', -1, (select k from q) || '/1.jpg')$$, 'El conteo no es negativo');
select enviar_cierre_caja('ca000000-0000-0000-0000-000000000001', 3500, (select k from q) || '/1.jpg', ' todo ');
select enviar_cierre_caja('ca000000-0000-0000-0000-000000000001', 9999, (select k from q) || '/9.jpg');
select pruebas.ok((select count(*) = 1 and min(contado) = 3500 from cierres_caja), 'Repetir el envío no guarda dos conteos');
select pruebas.ok((pruebas.cierre(1)).esperado = 3800 and (pruebas.cierre(1)).pendientes = 1, 'Lo esperado sale de las facturas; una sin leer queda pendiente');
select pruebas.falla($$select revisar_cierre_caja('ca000000-0000-0000-0000-000000000001', 3800, false)$$, 'El encargado no revisa su cierre');
select pruebas.falla($$update cierres_caja set contado = 1$$, 'Un cierre no se edita');
select pruebas.falla($$delete from cierres_caja$$, 'Un cierre no se borra');
select pruebas.falla($$insert into cierres_caja (id, cocina_id, encargado_id, contado) values (gen_random_uuid(), (select k from q), '10000000-0000-0000-0000-0000000000c2', 0)$$, 'Un cierre no se inserta por fuera');

-- Después del conteo se lee la que faltaba, llega otra factura y otra foto de la primera
reset role;
insert into facturas (id, documento_id, cocina_id, estado, total_ocr) select 'bf000000-0000-0000-0000-000000000002', 'bd000000-0000-0000-0000-000000000002', k, 'pendiente_revision', 250 from q;
select pruebas.factura(3, '-1 minutes', 700);
select pruebas.factura(4, '-1 minutes', 1210, 1);
select pruebas.factura(5, '-2 minutes', 1220, 4);
set role authenticated;
select pruebas.como('00000000-0000-0000-0000-00000000000a');
select pruebas.ok(pruebas.saldo2() = 2830, 'El saldo de hoy incluye todo');
select pruebas.ok((pruebas.cierre(1)).esperado = 3530 and (pruebas.cierre(1)).pendientes = 0, 'El cierre cuenta lo de antes del conteo y las fotos nuevas de esas mismas facturas, no la factura posterior');
select pruebas.falla($$select revisar_cierre_caja('ca000000-0000-0000-0000-000000000001', 3800, true)$$, 'Si los números cambiaron, no se guarda a ciegas');
select revisar_cierre_caja('ca000000-0000-0000-0000-000000000001', 3530, true, 'Faltó menudo');
select pruebas.ok(pruebas.saldo2() = 2800 and exists (select 1 from movimientos_caja where tipo = 'faltante' and monto = 30 and cocina_id = (select k from q)), 'Ajustar deja la caja en lo contado');
select pruebas.falla($$select revisar_cierre_caja('ca000000-0000-0000-0000-000000000001', 3530, false)$$, 'No se revisa dos veces');
select decidir_factura('bf000000-0000-0000-0000-000000000002', 'rechazada', null, 'prueba');
select pruebas.ok((pruebas.cierre(1)).esperado = 3530, 'Un cierre revisado ya no cambia');
select pruebas.ok(pruebas.saldo2() = 3050, 'El saldo sí cambia');

-- Segundo cierre, sin ajustar
select pruebas.como('00000000-0000-0000-0000-0000000000c2');
reset role;
set session_replication_role = replica;
update envios set recibido_en = now() - interval '1 second' where id in ('be000000-0000-0000-0000-000000000003', 'be000000-0000-0000-0000-000000000004', 'be000000-0000-0000-0000-000000000005');
set session_replication_role = origin;
set role authenticated;
select enviar_cierre_caja('ca000000-0000-0000-0000-000000000002', 3100, (select k from q) || '/2.jpg');
select pruebas.como('00000000-0000-0000-0000-00000000000a');
select mover_caja((select k from q), 'entrega', 1950, (select hoy from q));
select pruebas.ok((pruebas.cierre(2)).esperado = 3050, 'Una entrega de después del conteo no cuenta en él');
select mover_caja((select k from q), 'entrega', 10, (select hoy from q) - 1);
select pruebas.ok((pruebas.cierre(2)).esperado = 3060, 'Una entrega de ayer anotada tarde sí cuenta');
select revisar_cierre_caja('ca000000-0000-0000-0000-000000000002', 3060, false);
select pruebas.ok(pruebas.saldo2() = 5010 and not (pruebas.cierre(2)).ajustado, 'Sin ajustar, la caja no cambia');
select pruebas.ok(exists (select 1 from actividad where entidad = 'cierres_caja' and accion = 'update'), 'La revisión queda en el historial');
select pruebas.como('00000000-0000-0000-0000-0000000000e2');
select pruebas.ok((select count(*) = 0 from cierres_caja) and (select count(*) = 0 from cierres_caja_resultado), 'Otra cocina no ve estos cierres');
select pruebas.como('00000000-0000-0000-0000-00000000000b');
select pruebas.falla($$select revisar_cierre_caja('ca000000-0000-0000-0000-000000000002', 3060, false)$$, 'El auditor no revisa cierres');
reset role;
set role service_role;
select pruebas.ok((select count(*) = 2 from cierres_caja_resultado), 'Los avisos automáticos pueden leer los cierres');
reset role;
\echo 'PRUEBAS DE CIERRE DE CAJA SUPERADAS'
