-- =====================================================================
-- Fase 7: auditoría de RNC, fechas, NCF y duplicados
-- Reglas deterministas. El resultado es una RECOMENDACIÓN guardada en
-- auditorias_ia; el estado de la factura solo lo cambia administración.
-- La validación de RNC/NCF es de FORMATO y de coherencia interna:
-- no equivale a una consulta a la DGII.
-- =====================================================================

-- Tipo de comprobante según el prefijo del NCF (Norma General 06-2018 y e-CF)
create or replace function app.tipo_ncf(v text) returns text language sql immutable as $$
  select case left(v, 3)
    when 'B01' then 'Crédito fiscal' when 'B02' then 'Consumo' when 'B03' then 'Nota de débito'
    when 'B04' then 'Nota de crédito' when 'B11' then 'Comprobante de compras' when 'B12' then 'Registro único de ingresos'
    when 'B13' then 'Gastos menores' when 'B14' then 'Regímenes especiales' when 'B15' then 'Gubernamental'
    when 'B16' then 'Exportaciones' when 'B17' then 'Pagos al exterior'
    when 'E31' then 'Crédito fiscal electrónico' when 'E32' then 'Consumo electrónico' when 'E33' then 'Nota de débito electrónica'
    when 'E34' then 'Nota de crédito electrónica' when 'E41' then 'Compras electrónico' when 'E43' then 'Gastos menores electrónico'
    when 'E44' then 'Regímenes especiales electrónico' when 'E45' then 'Gubernamental electrónico'
    when 'E46' then 'Exportaciones electrónico' when 'E47' then 'Pagos al exterior electrónico'
    else null end
$$;

-- Ejecuta todas las reglas sobre una factura y guarda el resultado. Devuelve el id de la auditoría.
create or replace function app.auditar_factura(p_factura uuid) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  f public.facturas;
  env public.envios;
  per public.periodos_semanales;
  h jsonb := '[]'::jsonb;
  emp record;
  autorizadas int; con_rnc int;
  otra record;
  recibido_local date;
  sem app.semaforo; sugerido app.estado_documento; expl text; nuevo uuid;
  previos jsonb;
  base numeric;
begin
  select * into f from public.facturas where id = p_factura;
  if not found then return null; end if;
  select e.* into env from public.envios e join public.documentos d on d.envio_id = e.id where d.id = f.documento_id;
  select * into per from public.periodos_semanales where id = f.periodo_id;
  recibido_local := (coalesce(env.recibido_en, f.creado_en) at time zone 'America/Santo_Domingo')::date;

  -- ---------- RNC del comprador ----------
  select count(*), count(e.rnc) into autorizadas, con_rnc
    from public.rnc_autorizados r join public.empresas e on e.id = r.empresa_id
   where r.cocina_id = f.cocina_id and r.vigente_desde <= coalesce(f.fecha_emision, recibido_local)
     and (r.vigente_hasta is null or r.vigente_hasta >= coalesce(f.fecha_emision, recibido_local));
  if f.rnc_comprador is null then
    h := h || jsonb_build_object('codigo', 'rnc_comprador_falta', 'gravedad', 'media', 'grupo', 'rnc',
      'mensaje', 'No se leyó el RNC del comprador; no se puede confirmar que la factura sea a nombre de la empresa autorizada.');
  elsif con_rnc = 0 then
    h := h || jsonb_build_object('codigo', 'rnc_empresa_sin_configurar', 'gravedad', 'media', 'grupo', 'rnc',
      'mensaje', 'La empresa autorizada para esta cocina todavía no tiene RNC registrado en Configuración; no se puede comparar el RNC ' || f.rnc_comprador || '.');
  else
    select e.razon_social, r.es_excepcion, r.justificacion into emp
      from public.rnc_autorizados r join public.empresas e on e.id = r.empresa_id
     where r.cocina_id = f.cocina_id and e.rnc = f.rnc_comprador and r.vigente_desde <= coalesce(f.fecha_emision, recibido_local)
       and (r.vigente_hasta is null or r.vigente_hasta >= coalesce(f.fecha_emision, recibido_local))
     limit 1;
    if not found then
      select e.razon_social into emp from public.empresas e where e.rnc = f.rnc_comprador limit 1;
      h := h || jsonb_build_object('codigo', 'rnc_comprador_no_autorizado', 'gravedad', 'alta', 'grupo', 'rnc',
        'mensaje', 'El RNC del comprador (' || f.rnc_comprador || ') no está autorizado para esta cocina'
          || coalesce(' (pertenece a ' || emp.razon_social || ', autorizada para otra cocina)', '') || '.');
    elsif emp.es_excepcion then
      h := h || jsonb_build_object('codigo', 'rnc_comprador_excepcion', 'gravedad', 'baja', 'grupo', 'rnc',
        'mensaje', 'Comprador autorizado por excepción (' || emp.razon_social || '): ' || coalesce(emp.justificacion, '') || '.');
    else
      h := h || jsonb_build_object('codigo', 'rnc_comprador_ok', 'gravedad', 'ok', 'grupo', 'rnc',
        'mensaje', 'El RNC del comprador coincide con ' || emp.razon_social || ', autorizada para esta cocina (verificación de formato y registro interno, no consulta a la DGII).');
    end if;
  end if;

  -- ---------- RNC del suplidor ----------
  if f.rnc_proveedor is null then
    h := h || jsonb_build_object('codigo', 'rnc_proveedor_falta', 'gravedad', 'media', 'grupo', 'rnc', 'mensaje', 'No se leyó el RNC del suplidor.');
  else
    if f.rnc_proveedor = f.rnc_comprador then
      h := h || jsonb_build_object('codigo', 'rnc_iguales', 'gravedad', 'alta', 'grupo', 'rnc',
        'mensaje', 'El RNC del suplidor y el del comprador son el mismo (' || f.rnc_proveedor || '): probablemente se confundieron.');
    end if;
    if exists (select 1 from public.empresas e where e.rnc = f.rnc_proveedor) then
      h := h || jsonb_build_object('codigo', 'rnc_proveedor_es_empresa', 'gravedad', 'alta', 'grupo', 'rnc',
        'mensaje', 'El RNC leído como suplidor pertenece a una de las empresas compradoras; verifique si se invirtieron.');
    end if;
    if f.proveedor_id is null then
      update public.facturas set proveedor_id = p.id from public.proveedores p where p.rnc = f.rnc_proveedor and facturas.id = f.id;
    end if;
    if not exists (select 1 from public.proveedores p where p.rnc = f.rnc_proveedor) then
      h := h || jsonb_build_object('codigo', 'proveedor_nuevo', 'gravedad', 'baja', 'grupo', 'rnc',
        'mensaje', 'Suplidor no registrado todavía (RNC ' || f.rnc_proveedor || ').');
    end if;
  end if;

  -- ---------- Fechas ----------
  if f.fecha_emision is null then
    h := h || jsonb_build_object('codigo', 'fecha_falta', 'gravedad', 'media', 'grupo', 'fecha', 'mensaje', 'No se leyó la fecha de emisión.');
  else
    if f.fecha_emision > recibido_local then
      h := h || jsonb_build_object('codigo', 'fecha_futura', 'gravedad', 'alta', 'grupo', 'fecha',
        'mensaje', 'La fecha de emisión (' || to_char(f.fecha_emision, 'DD/MM/YYYY') || ') es posterior a la recepción (' || to_char(recibido_local, 'DD/MM/YYYY') || ').');
    end if;
    if per.id is not null and f.fecha_emision < (per.apertura at time zone 'America/Santo_Domingo')::date then
      h := h || jsonb_build_object('codigo', 'fuera_del_corte', 'gravedad', 'media', 'grupo', 'fecha',
        'mensaje', 'Emitida el ' || to_char(f.fecha_emision, 'DD/MM/YYYY') || ', antes del período en que se recibió (desde ' || to_char(per.apertura at time zone 'America/Santo_Domingo', 'DD/MM/YYYY') || ').');
    end if;
    if recibido_local - f.fecha_emision > 60 then
      h := h || jsonb_build_object('codigo', 'fecha_antigua', 'gravedad', 'media', 'grupo', 'fecha',
        'mensaje', 'Factura con más de 60 días de emitida al momento de recibirla (' || (recibido_local - f.fecha_emision) || ' días).');
    end if;
    if f.fecha_vencimiento is not null and f.fecha_vencimiento < f.fecha_emision then
      h := h || jsonb_build_object('codigo', 'ncf_vencido', 'gravedad', 'alta', 'grupo', 'ncf',
        'mensaje', 'La fecha de vencimiento impresa (' || to_char(f.fecha_vencimiento, 'DD/MM/YYYY') || ') es anterior a la emisión: el comprobante pudo usarse vencido.');
    end if;
  end if;
  if env.fuera_de_plazo then
    h := h || jsonb_build_object('codigo', 'recibida_fuera_de_plazo', 'gravedad', 'media', 'grupo', 'fecha', 'mensaje', 'El encargado la envió después del cierre del período.');
  end if;

  -- ---------- NCF ----------
  if f.ncf is null then
    h := h || jsonb_build_object('codigo', 'ncf_falta', 'gravedad', 'media', 'grupo', 'ncf', 'mensaje', 'No se leyó el NCF.');
  else
    if app.tipo_ncf(f.ncf) is null then
      h := h || jsonb_build_object('codigo', 'ncf_tipo_desconocido', 'gravedad', 'media', 'grupo', 'ncf',
        'mensaje', 'El prefijo ' || left(f.ncf, 3) || ' no corresponde a un tipo de comprobante conocido.');
    elsif left(f.ncf, 3) in ('B02', 'E32') then
      h := h || jsonb_build_object('codigo', 'ncf_consumo', 'gravedad', 'media', 'grupo', 'ncf',
        'mensaje', 'Comprobante de consumo (' || left(f.ncf, 3) || '): no otorga crédito fiscal. Para compras de la empresa se espera crédito fiscal (B01/E31).');
    elsif left(f.ncf, 3) in ('B04', 'E34') then
      h := h || jsonb_build_object('codigo', 'ncf_nota_credito', 'gravedad', 'media', 'grupo', 'ncf',
        'mensaje', 'Es una nota de crédito: debe registrarse como nota de crédito, no como gasto.');
    else
      h := h || jsonb_build_object('codigo', 'ncf_tipo', 'gravedad', 'ok', 'grupo', 'ncf', 'mensaje', 'Tipo de comprobante: ' || app.tipo_ncf(f.ncf) || ' (según el prefijo).');
    end if;

    select x.codigo, x.cocina_id, x.rnc_proveedor into otra from public.facturas x
     where x.ncf = f.ncf and (x.creado_en, x.id) < (f.creado_en, f.id) and x.estado <> 'rechazada' and (x.rnc_proveedor = f.rnc_proveedor or f.rnc_proveedor is null or x.rnc_proveedor is null)
     order by x.creado_en limit 1;
    if found then
      h := h || jsonb_build_object('codigo', 'ncf_duplicado', 'gravedad', 'alta', 'grupo', 'duplicado', 'relacionada', otra.codigo,
        'mensaje', 'El NCF ' || f.ncf || ' ya está registrado en ' || otra.codigo || case when otra.cocina_id <> f.cocina_id then ' (de otra cocina)' else '' end || '.');
    else
      select x.codigo, x.rnc_proveedor into otra from public.facturas x
       where x.ncf = f.ncf and (x.creado_en, x.id) < (f.creado_en, f.id) and x.estado <> 'rechazada' limit 1;
      if found then
        h := h || jsonb_build_object('codigo', 'ncf_otro_suplidor', 'gravedad', 'media', 'grupo', 'duplicado', 'relacionada', otra.codigo,
          'mensaje', 'El mismo NCF aparece en ' || otra.codigo || ' con otro suplidor (RNC ' || coalesce(otra.rnc_proveedor, '—') || '); uno de los dos puede estar mal leído.');
      end if;
    end if;
  end if;

  -- ---------- Otros duplicados ----------
  -- (solo se marca la factura que llegó después; la primera conserva su lugar)
  if f.rnc_proveedor is not null and f.numero_factura is not null then
    select x.codigo into otra from public.facturas x
     where x.rnc_proveedor = f.rnc_proveedor and x.numero_factura = f.numero_factura and (x.creado_en, x.id) < (f.creado_en, f.id) and x.estado <> 'rechazada' limit 1;
    if found then
      h := h || jsonb_build_object('codigo', 'numero_duplicado', 'gravedad', 'alta', 'grupo', 'duplicado', 'relacionada', otra.codigo,
        'mensaje', 'El mismo suplidor ya tiene la factura número ' || f.numero_factura || ' registrada en ' || otra.codigo || '.');
    end if;
  end if;
  if f.rnc_proveedor is not null and f.total_ocr is not null and f.fecha_emision is not null then
    select x.codigo into otra from public.facturas x
     where x.rnc_proveedor = f.rnc_proveedor and x.total_ocr = f.total_ocr and abs(x.fecha_emision - f.fecha_emision) <= 3
       and (x.creado_en, x.id) < (f.creado_en, f.id) and x.estado <> 'rechazada' and x.ncf is distinct from f.ncf and x.cocina_id = f.cocina_id limit 1;
    if found then
      h := h || jsonb_build_object('codigo', 'monto_similar', 'gravedad', 'media', 'grupo', 'duplicado', 'relacionada', otra.codigo,
        'mensaje', 'Mismo suplidor, mismo total y fecha cercana que ' || otra.codigo || ': confirme que no sea la misma compra.');
    end if;
  end if;
  if f.datos_ocr ? 'duplicado_de' then
    h := h || jsonb_build_object('codigo', 'archivo_identico', 'gravedad', 'alta', 'grupo', 'duplicado', 'mensaje', 'El archivo es idéntico a otro ya recibido.');
  end if;

  -- ---------- Montos ----------
  if f.total_ocr is null then
    h := h || jsonb_build_object('codigo', 'total_falta', 'gravedad', 'media', 'grupo', 'monto', 'mensaje', 'No se leyó el total.');
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(f.datos_ocr->'verificaciones', '[]')) v where v->>'resultado' = 'no_coincide') then
    h := h || jsonb_build_object('codigo', 'montos_no_cuadran', 'gravedad', 'media', 'grupo', 'monto', 'mensaje', 'Los montos leídos no cuadran entre sí (ver comparación de valores).');
  end if;
  base := coalesce(f.subtotal, 0) - coalesce(f.descuentos, 0);
  if f.itbis is not null and base > 0 and f.itbis > round(base * 0.18, 2) + 1 then
    h := h || jsonb_build_object('codigo', 'itbis_alto', 'gravedad', 'media', 'grupo', 'monto',
      'mensaje', 'El ITBIS (' || f.itbis || ') supera el 18 % de la base gravable (' || base || ').');
  end if;

  -- ---------- Resultado ----------
  sem := case when exists (select 1 from jsonb_array_elements(h) x where x->>'gravedad' = 'alta') then 'rojo'
              when exists (select 1 from jsonb_array_elements(h) x where x->>'gravedad' = 'media') then 'amarillo'
              else 'verde' end;
  sugerido := case
    when f.estado = 'documento_ilegible' then 'documento_ilegible'
    when exists (select 1 from jsonb_array_elements(h) x where x->>'codigo' in ('ncf_duplicado', 'numero_duplicado', 'archivo_identico')) then 'posible_duplicado'
    when exists (select 1 from jsonb_array_elements(h) x where x->>'codigo' in ('rnc_comprador_no_autorizado', 'rnc_iguales', 'rnc_proveedor_es_empresa')) then 'rnc_no_coincide'
    when exists (select 1 from jsonb_array_elements(h) x where x->>'codigo' in ('rnc_comprador_falta', 'rnc_proveedor_falta', 'ncf_falta', 'fecha_falta', 'total_falta')) then 'datos_incompletos'
    when exists (select 1 from jsonb_array_elements(h) x where x->>'codigo' = 'fuera_del_corte') then 'fuera_del_corte'
    when sem = 'verde' then 'aprobada'
    else 'pendiente_revision' end;
  expl := case sugerido
    when 'aprobada' then 'Sin hallazgos: se recomienda aprobar después de revisar la foto. La aprobación la da administración.'
    when 'posible_duplicado' then 'Se recomienda revisar como posible duplicado antes de cualquier aprobación.'
    when 'rnc_no_coincide' then 'Se recomienda no aprobar hasta aclarar el RNC del comprador o del suplidor.'
    when 'datos_incompletos' then 'Faltan datos fiscales: se recomienda completarlos mirando la foto o pedir una foto nueva.'
    when 'fuera_del_corte' then 'La factura corresponde a un período anterior: se recomienda revisar si se acepta en este corte.'
    when 'documento_ilegible' then 'El documento es ilegible: se recomienda pedir una foto nueva.'
    else 'Hay observaciones que conviene revisar antes de aprobar.' end;

  select a.hallazgos into previos from public.auditorias_ia a where a.factura_id = f.id order by a.creado_en desc limit 1;
  insert into public.auditorias_ia (factura_id, modelo, semaforo, estado_sugerido, hallazgos, explicacion)
  values (f.id, 'reglas-v1', sem, sugerido, h, expl) returning id into nuevo;

  -- Alertas solo para hallazgos graves nuevos (no se repiten en cada re-auditoría)
  insert into public.alertas (tipo, prioridad, cocina_id, encargado_id, factura_id, documento_id, motivo, accion_recomendada)
  select case x->>'grupo' when 'duplicado' then 'Posible duplicado' when 'rnc' then 'RNC no coincide' when 'ncf' then 'NCF observado' else 'Fecha inconsistente' end,
         'alta', f.cocina_id, env.encargado_id, f.id, f.documento_id, f.codigo || ': ' || (x->>'mensaje'), 'Revisar la factura en Auditoría antes de aprobar.'
    from jsonb_array_elements(h) x
   where x->>'gravedad' = 'alta' and x->>'codigo' <> 'archivo_identico'
     and not exists (select 1 from jsonb_array_elements(coalesce(previos, '[]')) p where p->>'codigo' = x->>'codigo');

  -- El semáforo visible se actualiza mientras no haya decisión final (el estado no se toca)
  if f.estado not in ('aprobada', 'rechazada') then
    begin
      update public.facturas set semaforo = sem where id = f.id and semaforo is distinct from sem;
    exception when insufficient_privilege then null;  -- período cerrado: se conserva el semáforo anterior
    end;
  end if;
  return nuevo;
end $$;

-- Para el servidor (después de cada lectura)
create or replace function public.auditar_factura_servidor(p_factura uuid) returns uuid
language sql security definer set search_path = public, extensions as $$ select app.auditar_factura(p_factura) $$;
revoke all on function public.auditar_factura_servidor(uuid) from public, anon, authenticated;
grant execute on function public.auditar_factura_servidor(uuid) to service_role;

-- Para administración: re-auditar una o todas las facturas sin decisión final
create or replace function public.reauditar(p_factura uuid default null) returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare n int := 0; r record;
begin
  if not app.tiene_permiso('facturas.revisar') then
    raise exception 'No tiene permiso para auditar facturas.' using errcode = 'insufficient_privilege';
  end if;
  for r in select id from public.facturas
            where (p_factura is null or id = p_factura) and estado not in ('aprobada', 'rechazada') and app.puede_ver_cocina(cocina_id) loop
    perform app.auditar_factura(r.id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.reauditar(uuid) from public, anon;
grant execute on function public.reauditar(uuid) to authenticated;

-- Cada corrección vuelve a auditar la factura: corregir_factura() termina tocando actualizado_en una sola vez.
create or replace function app.tg_reauditar() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform app.auditar_factura(new.id);
  return null;
end $$;
create trigger reauditar after update of actualizado_en on public.facturas
  for each row execute function app.tg_reauditar();  -- solo cuando la sentencia asigna actualizado_en

-- Última auditoría de cada factura (respeta los permisos de quien consulta)
create view public.auditoria_vigente with (security_invoker = true) as
select distinct on (a.factura_id) a.id, a.factura_id, a.semaforo, a.estado_sugerido, a.hallazgos, a.explicacion, a.modelo, a.creado_en
from public.auditorias_ia a
order by a.factura_id, a.creado_en desc;
grant select on public.auditoria_vigente to authenticated;
create index if not exists auditorias_ia_factura_fecha on public.auditorias_ia (factura_id, creado_en desc);
