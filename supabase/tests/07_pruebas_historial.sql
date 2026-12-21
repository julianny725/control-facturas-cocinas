-- Pruebas del historial inalterable (Fase 10).
\set ON_ERROR_STOP on
set client_min_messages = notice;
reset role;

set role authenticated;
select pruebas.como('00000000-0000-0000-0000-00000000000a');
select pruebas.ok((select rota_en is null and filas > 50 from verificar_actividad()), 'La cadena de hashes del historial está íntegra');
update actividad set motivo = 'x';
select pruebas.ok((select count(*) from actividad where motivo = 'x') = 0, 'Nadie altera el historial desde la app');

select pruebas.como('00000000-0000-0000-0000-0000000000e1');
select pruebas.falla($$select * from verificar_actividad()$$, 'Un encargado no verifica el historial');
select pruebas.ok((select count(*) from actividad) = 0, 'Un encargado no ve el historial');

-- Simulación de manipulación directa en la base de datos (saltando los bloqueos): la verificación la detecta.
reset role;
alter table actividad disable trigger inalterable;
create temp table objetivo as select id, motivo from actividad order by id offset 5 limit 1;
create temp table borrada as select id from actividad order by id offset 7 limit 1;
create temp table siguiente as select id from actividad order by id offset 8 limit 1;
grant select on objetivo, borrada, siguiente to authenticated;
update actividad set motivo = 'alterado' where id = (select id from objetivo);
set role authenticated;
select pruebas.como('00000000-0000-0000-0000-00000000000a');
select pruebas.ok((select rota_en = (select id from objetivo) from verificar_actividad()), 'Una fila alterada directamente se detecta');
reset role;
update actividad a set motivo = o.motivo from objetivo o where a.id = o.id;
delete from actividad where id = (select id from borrada);
set role authenticated;
select pruebas.como('00000000-0000-0000-0000-00000000000a');
select pruebas.ok((select rota_en = (select id from siguiente) from verificar_actividad()), 'Una fila borrada directamente se detecta');
reset role;
alter table actividad enable trigger inalterable;
\echo 'PRUEBAS DE HISTORIAL SUPERADAS'
