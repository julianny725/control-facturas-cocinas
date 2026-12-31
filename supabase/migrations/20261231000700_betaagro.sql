-- =====================================================================
-- Renglón propio de Betaagro
-- - Betaagro (RNC 132-69757-1) entra como «empresa»: tiene sus facturas aparte de las seis cocinas.
-- - compras_cocina: para qué cocina fue cada compra de Betaagro (opcional).
-- - Carnes, pollo y vegetales van solo a nombre de Betaagro: si vienen a nombre de otra empresa, sale una alerta.
--   Se guarda en categorias_gastos.solo_empresa_id. La alerta no bloquea nada.
-- Necesita subir-facturas.sql. Se puede correr más de una vez sin dañar nada.
-- =====================================================================

alter table public.cocinas add column if not exists tipo text not null default 'cocina' check (tipo in ('cocina', 'empresa'));
alter table public.categorias_gastos add column if not exists solo_empresa_id uuid references public.empresas(id);

do $$
declare v_empresa uuid; v_cocina uuid;
begin
  select id into v_empresa from public.empresas where rnc = '132697571';
  if v_empresa is null then
    select id into v_empresa from public.empresas where rnc is null and lower(razon_social) like 'betaagro%' limit 1;
    if v_empresa is null then
      insert into public.empresas (razon_social, nombre_comercial, rnc) values ('BETAAGRO S.R.L.', 'Betaagro', '132697571') returning id into v_empresa;
    else
      update public.empresas set rnc = '132697571' where id = v_empresa;
    end if;
  end if;
  insert into public.cocinas (codigo, nombre, provincia, empresa_id, tipo)
  values ('BTA', 'Betaagro', 'Compra para las cocinas', v_empresa, 'empresa') on conflict (codigo) do nothing;
  select id into v_cocina from public.cocinas where codigo = 'BTA';
  if not exists (select 1 from public.rnc_autorizados where cocina_id = v_cocina and empresa_id = v_empresa) then
    insert into public.rnc_autorizados (cocina_id, empresa_id, vigente_desde) values (v_cocina, v_empresa, '2020-01-01');
  end if;
  update public.categorias_gastos set solo_empresa_id = v_empresa
   where nombre in ('Carnes', 'Pollo', 'Vegetales') and solo_empresa_id is distinct from v_empresa;
end $$;

-- ---------- Para qué cocina fue cada compra ----------
create table if not exists public.compras_cocina (
  documento_id uuid primary key references public.documentos(id),
  cocina_id uuid references public.cocinas(id),          -- null: se quitó la anotación
  anotado_por uuid references public.usuarios(id),
  anotado_en timestamptz not null default now()
);
create index if not exists compras_cocina_cocina on public.compras_cocina (cocina_id);
alter table public.compras_cocina enable row level security;
alter table public.compras_cocina force row level security;
drop trigger if exists sin_borrado on public.compras_cocina;
create trigger sin_borrado before delete on public.compras_cocina for each row execute function app.tg_prohibir();
drop trigger if exists auditar on public.compras_cocina;
create trigger auditar after insert or update on public.compras_cocina for each row execute function app.tg_auditar();
drop policy if exists leer on public.compras_cocina;
create policy leer on public.compras_cocina for select to authenticated
  using (app.es_personal_administrativo() and exists (select 1 from public.documentos d where d.id = documento_id));
revoke all on public.compras_cocina from anon, authenticated, service_role;
grant select on public.compras_cocina to authenticated;
grant select, insert, update on public.compras_cocina to service_role;  -- al subir la tanda ya con su cocina

-- Vale también en semanas cerradas: no cambia ningún dato fiscal ni monto.
create or replace function public.anotar_cocina_compra(p_documento uuid, p_cocina uuid)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_dueno uuid;
begin
  if not app.es_personal_administrativo() or not (app.tiene_permiso('documentos.recibir') or app.tiene_permiso('facturas.corregir')) then
    raise exception 'No tiene permiso para anotar la cocina.' using errcode = 'insufficient_privilege';
  end if;
  select d.cocina_id into v_dueno from public.documentos d join public.cocinas c on c.id = d.cocina_id where d.id = p_documento and c.tipo = 'empresa';
  if not found or not app.puede_ver_cocina(v_dueno) then
    raise exception 'Solo se anota la cocina en las compras de Betaagro.';
  end if;
  if p_cocina is not null and not exists (select 1 from public.cocinas where id = p_cocina and activa and tipo = 'cocina') then raise exception 'Cocina no encontrada.'; end if;
  insert into public.compras_cocina (documento_id, cocina_id, anotado_por) values (p_documento, p_cocina, auth.uid())
  on conflict (documento_id) do update set cocina_id = excluded.cocina_id, anotado_por = excluded.anotado_por, anotado_en = now()
   where compras_cocina.cocina_id is distinct from excluded.cocina_id;
end $$;
revoke all on function public.anotar_cocina_compra(uuid, uuid) from public, anon;
grant execute on function public.anotar_cocina_compra(uuid, uuid) to authenticated;

-- ---------- Alerta: carnes o vegetales a nombre de otra empresa ----------
-- Misma auditoría de siempre, con una regla más.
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
  solo record; de_ella boolean; clave text;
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

  -- ---------- Categorías que solo compra una empresa (carnes y vegetales: Betaagro) ----------
  select c.nombre as categoria, e.razon_social, e.rnc, c.id = f.categoria_id as principal into solo
    from public.categorias_gastos c join public.empresas e on e.id = c.solo_empresa_id
   where c.id = f.categoria_id or exists (select 1 from public.detalle_facturas l where l.factura_id = f.id and l.categoria_id = c.id and not coalesce(l.anulada, false))
   order by (c.id = f.categoria_id) desc nulls last, c.orden limit 1;
  if found and (f.rnc_comprador is not null or f.razon_social_comprador is not null) then
    clave := regexp_replace(regexp_replace(lower(solo.razon_social), '[^a-z]', '', 'g'), '(srl|sas|sa|eirl)$', '');
    de_ella := f.rnc_comprador is not distinct from solo.rnc
      or strpos(regexp_replace(lower(coalesce(f.razon_social_comprador, '')), '[^a-z]', '', 'g'), clave) > 0;
    if not de_ella then
      h := h || jsonb_build_object('codigo', 'categoria_otra_empresa', 'gravedad', case when solo.principal then 'alta' else 'media' end, 'grupo', 'rnc',
        'mensaje', case when solo.principal then 'Es una compra de ' || lower(solo.categoria) else 'Tiene productos de ' || lower(solo.categoria) end
          || ' a nombre de ' || coalesce(f.razon_social_comprador, 'RNC ' || f.rnc_comprador) || '. Las carnes y los vegetales van solo a nombre de ' || solo.razon_social || '.');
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

  -- Dígito verificador (detecta RNC mal leídos; no consulta a la DGII)
  if f.rnc_proveedor is not null and not app.rnc_digito_valido(f.rnc_proveedor) then
    h := h || jsonb_build_object('codigo', 'rnc_proveedor_digito', 'gravedad', 'media', 'grupo', 'rnc',
      'mensaje', 'El RNC del suplidor (' || f.rnc_proveedor || ') no cumple el dígito verificador: probablemente está mal leído o mal escrito.');
  end if;
  if f.rnc_comprador is not null and not app.rnc_digito_valido(f.rnc_comprador) then
    h := h || jsonb_build_object('codigo', 'rnc_comprador_digito', 'gravedad', 'media', 'grupo', 'rnc',
      'mensaje', 'El RNC del comprador (' || f.rnc_comprador || ') no cumple el dígito verificador: probablemente está mal leído o mal escrito.');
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
  select case when x->>'codigo' = 'categoria_otra_empresa' then 'Carnes o vegetales a otra empresa' else case x->>'grupo' when 'duplicado' then 'Posible duplicado' when 'rnc' then 'RNC no coincide' when 'ncf' then 'NCF observado' else 'Fecha inconsistente' end end,
         'alta', f.cocina_id, env.encargado_id, f.id, f.documento_id, f.codigo || ': ' || (x->>'mensaje'), 
         case when x->>'codigo' = 'categoria_otra_empresa' then 'Pedir al suplidor que la facture a nombre de la empresa correcta, o aprobarla si está de acuerdo.' else 'Revisar la factura en Auditoría antes de aprobar.' end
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

-- Si se cambia la categoría de una factura sin decidir, se revisa otra vez.
create or replace function app.tg_reauditar_categoria() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.estado not in ('aprobada', 'rechazada') then perform app.auditar_factura(new.id); end if;
  return null;
end $$;
drop trigger if exists reauditar_categoria on public.facturas;
create trigger reauditar_categoria after update of categoria_id on public.facturas
  for each row when (old.categoria_id is distinct from new.categoria_id) execute function app.tg_reauditar_categoria();

notify pgrst, 'reload schema';
