-- Pruebas de recepción (Fases 3-5). Se ejecuta después de 01 (reutiliza sus usuarios).
\set ON_ERROR_STOP on
set client_min_messages = notice;

-- Período vigente: lunes 00:00 a domingo 23:59 (hora RD)
select pruebas.ok((select to_char(apertura at time zone 'America/Santo_Domingo', 'ID HH24:MI') = '1 00:00' and to_char(cierre at time zone 'America/Santo_Domingo', 'ID HH24:MI') = '7 23:59' from periodo_actual('2026-12-23 15:00-04')), 'El período vigente va de lunes 00:00 a domingo 23:59');
select pruebas.ok((select (apertura at time zone 'America/Santo_Domingo')::date = '2026-12-21' from periodo_actual('2026-12-23 15:00-04')), 'Un miércoles pertenece a la semana que empezó el lunes');
select pruebas.ok((select (apertura at time zone 'America/Santo_Domingo')::date = '2026-12-14' from periodo_actual('2026-12-20 23:58-04')), 'El domingo 23:58 todavía pertenece a la semana anterior');
select pruebas.ok((select count(*) from periodos_semanales where cocina_id is null and (apertura at time zone 'America/Santo_Domingo')::date = '2026-12-21') = 1, 'El período no se duplica al consultarlo varias veces');

update configuraciones set valor = '{"dia_inicio":"sábado","hora_inicio":"12:00","dia_cierre":"viernes","hora_limite":"18:00"}' where clave = 'corte_semanal';
select pruebas.ok((select to_char(apertura at time zone 'America/Santo_Domingo', 'YYYY-MM-DD HH24:MI') = '2026-12-19 12:00' and to_char(cierre at time zone 'America/Santo_Domingo', 'YYYY-MM-DD HH24:MI') = '2026-12-25 18:00' from periodo_actual('2026-12-23 09:00-04')), 'El calendario configurable (sábado 12:00 a viernes 18:00) se respeta');
update configuraciones set valor = '{"dia_inicio":"lunes","hora_inicio":"00:00","dia_cierre":"domingo","hora_limite":"23:59"}' where clave = 'corte_semanal';

-- Envíos: período automático
set role authenticated;
select pruebas.como('00000000-0000-0000-0000-0000000000e1');
insert into envios (id, cocina_id, encargado_id) select '30000000-0000-0000-0000-0000000000a1', id, '10000000-0000-0000-0000-0000000000e1' from cocinas where codigo = 'SDV';
select pruebas.ok((select periodo_id is not null and not fuera_de_plazo from envios where id = '30000000-0000-0000-0000-0000000000a1'), 'Cada envío se asigna al período vigente y a tiempo');

-- Observaciones
reset role;
insert into observaciones (id, cocina_id, encargado_id, documento_id, autor_id, texto, solicita_correccion)
select '70000000-0000-0000-0000-000000000001', cocina_id, '10000000-0000-0000-0000-0000000000e1', '40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'La foto está cortada, envíe la factura completa.', true
from documentos where id = '40000000-0000-0000-0000-000000000001';
set role authenticated;

select pruebas.como('00000000-0000-0000-0000-0000000000e1');
select pruebas.ok((select count(*) from observaciones) = 1, 'El encargado ve la observación dirigida a él');
insert into observaciones (cocina_id, encargado_id, respuesta_a, texto)
select cocina_id, encargado_id, id, 'Enviada de nuevo' from observaciones where id = '70000000-0000-0000-0000-000000000001';
select pruebas.ok((select count(*) from observaciones) = 2, 'El encargado responde la observación');
select pruebas.falla($$insert into observaciones (cocina_id, encargado_id, texto) select cocina_id, encargado_id, 'nueva' from observaciones limit 1$$, 'El encargado no crea observaciones nuevas, solo responde');
update observaciones set leida_en = now() where id = '70000000-0000-0000-0000-000000000001';
select pruebas.ok((select leida_en is not null from observaciones where id = '70000000-0000-0000-0000-000000000001'), 'El encargado marca la observación como leída');
select pruebas.falla($$update observaciones set texto = 'otro' where id = '70000000-0000-0000-0000-000000000001'$$, 'Nadie puede cambiar el texto de una observación');

select pruebas.como('00000000-0000-0000-0000-0000000000e2');
select pruebas.ok((select count(*) from observaciones) = 0, 'Otro encargado no ve observaciones ajenas');

select pruebas.como('00000000-0000-0000-0000-00000000000a');
insert into observaciones (cocina_id, encargado_id, texto) select cocina_id, '10000000-0000-0000-0000-0000000000e1', 'Gracias, recibido.' from encargados where id = '10000000-0000-0000-0000-0000000000e1';
select pruebas.ok((select count(*) from observaciones) = 3, 'Administración escribe observaciones');

reset role;
select 'PRUEBAS DE RECEPCIÓN SUPERADAS' as resultado;
