-- =====================================================================
-- Fase 8: suplidores e inteligencia de precios
-- Los precios solo se registran desde facturas APROBADAS y solo cuando la
-- unidad de la línea coincide con la unidad del producto (no se convierten
-- unidades por cuenta propia).
-- =====================================================================

-- ---------- Texto y unidades normalizadas ----------
create or replace function app.normalizar(t text) returns text language sql immutable as $$
  select nullif(trim(regexp_replace(translate(lower(coalesce(t, '')), 'áéíóúüñ', 'aeiouun'), '[^a-z0-9]+', ' ', 'g')), '')
$$;

create or replace function app.unidad(t text) returns text language sql immutable as $$
  select case
    when u is null then null
    when u in ('lb', 'lbs', 'libra', 'libras') then 'lb'
    when u in ('kg', 'kgs', 'kilo', 'kilos', 'kilogramo', 'kilogramos') then 'kg'
    when u in ('gl', 'gal', 'galon', 'galones') then 'galón'
    when u in ('u', 'un', 'und', 'unid', 'unidad', 'unidades', 'ud', 'pza', 'pieza', 'piezas', 'ea') then 'unidad'
    when u in ('cj', 'caja', 'cajas', 'cja') then 'caja'
    when u in ('paq', 'paquete', 'paquetes', 'pqt', 'pq') then 'paquete'
    when u in ('saco', 'sacos', 'sc') then 'saco'
    when u in ('docena', 'docenas', 'dz', 'doc') then 'docena'
    when u in ('lt', 'l', 'litro', 'litros') then 'litro'
    when u in ('fardo', 'fardos') then 'fardo'
    when u in ('botella', 'botellas', 'bot') then 'botella'
    when u in ('lata', 'latas') then 'lata'
    else u end
  from (select app.normalizar(t) as u) x
$$;

-- ---------- Catálogo de productos de referencia ----------
create table public.productos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  unidad text not null,                       -- unidad normalizada (lb, kg, galón, unidad, caja…)
  alias text[] not null default '{}',         -- palabras con las que aparece en las facturas
  categoria_id uuid references public.categorias_gastos(id),
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);
alter table public.productos enable row level security;
alter table public.productos force row level security;
create trigger sin_borrado before delete on public.productos for each row execute function app.tg_prohibir();
create trigger auditar after insert or update on public.productos for each row execute function app.tg_auditar();
create policy leer on public.productos for select to authenticated using (app.es_personal_administrativo());
create policy crear on public.productos for insert to authenticated with check (app.tiene_permiso('proveedores.gestionar') or app.tiene_permiso('categorias.gestionar'));
create policy editar on public.productos for update to authenticated using (app.tiene_permiso('proveedores.gestionar') or app.tiene_permiso('categorias.gestionar'));
grant select, insert, update on public.productos to authenticated, service_role;

-- Producto que corresponde a la descripción de una línea (el alias más largo que aparezca gana)
create or replace function app.producto_de(p_descripcion text) returns public.productos
language sql stable security definer set search_path = public, extensions as $$
  select p.* from public.productos p, unnest(array_append(p.alias, p.nombre)) a
   where p.activo and app.normalizar(a) is not null
     and (' ' || app.normalizar(p_descripcion) || ' ') like ('% ' || app.normalizar(a) || ' %')
   order by length(app.normalizar(a)) desc
   limit 1
$$;

-- ---------- Registro de precios al aprobar ----------
create or replace function app.tg_precios_al_aprobar() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  f public.facturas; l record; p public.productos; umbral jsonb; previo numeric; minimo record; aumento numeric; dif numeric;
begin
  if new.estado_nuevo <> 'aprobada' then return null; end if;
  select * into f from public.facturas where id = new.factura_id;
  if f.fecha_emision is null then return null; end if;
  select valor into umbral from public.configuraciones where clave = 'alertas_precio';
  for l in select * from public.detalle_facturas where factura_id = f.id and not anulada and precio_unitario is not null and precio_unitario > 0 loop
    p := app.producto_de(l.descripcion);
    continue when p.id is null or app.unidad(l.unidad) is distinct from p.unidad;
    continue when exists (select 1 from public.historial_precios h where h.detalle_id = l.id);

    -- Promedio de los 60 días anteriores en la misma cocina
    select avg(h.precio_unitario) into previo from public.historial_precios h
     where h.producto_normalizado = p.nombre and h.cocina_id = f.cocina_id and h.fecha between f.fecha_emision - 60 and f.fecha_emision;

    insert into public.historial_precios (producto_normalizado, unidad_normalizada, precio_unitario, proveedor_id, cocina_id, factura_id, detalle_id, fecha)
    values (p.nombre, p.unidad, l.precio_unitario, f.proveedor_id, f.cocina_id, f.id, l.id, f.fecha_emision);

    aumento := coalesce((umbral->>'aumento_porcentual')::numeric, 10);
    if previo is not null and previo > 0 and l.precio_unitario > previo * (1 + aumento / 100) then
      insert into public.alertas (tipo, prioridad, cocina_id, factura_id, documento_id, motivo, accion_recomendada)
      values ('Aumento de precio', 'media', f.cocina_id, f.id, f.documento_id,
        f.codigo || ': ' || p.nombre || ' a RD$' || round(l.precio_unitario, 2) || '/' || p.unidad || ', ' || round((l.precio_unitario / previo - 1) * 100, 1)
          || ' % más que el promedio de los últimos 60 días (RD$' || round(previo, 2) || ').',
        'Confirmar el precio con el suplidor o comparar con otros suplidores.');
    end if;

    -- Comparación con el precio más bajo pagado por otra cocina en los últimos 30 días
    dif := coalesce((umbral->>'diferencia_entre_cocinas')::numeric, 15);
    select h.precio_unitario, c.nombre into minimo from public.historial_precios h join public.cocinas c on c.id = h.cocina_id
     where h.producto_normalizado = p.nombre and h.cocina_id <> f.cocina_id and h.fecha between f.fecha_emision - 30 and f.fecha_emision
     order by h.precio_unitario limit 1;
    if minimo.precio_unitario is not null and l.precio_unitario > minimo.precio_unitario * (1 + dif / 100) then
      insert into public.alertas (tipo, prioridad, cocina_id, factura_id, documento_id, motivo, accion_recomendada)
      values ('Precio mayor que en otra cocina', 'baja', f.cocina_id, f.id, f.documento_id,
        f.codigo || ': ' || p.nombre || ' a RD$' || round(l.precio_unitario, 2) || '/' || p.unidad || '; ' || minimo.nombre
          || ' pagó RD$' || round(minimo.precio_unitario, 2) || ' en los últimos 30 días.',
        'Revisar si conviene comprar al mismo suplidor o negociar el precio.');
    end if;
  end loop;
  return null;
end $$;
create trigger precios after insert on public.aprobaciones for each row execute function app.tg_precios_al_aprobar();

-- ---------- Suplidores ----------
-- Al registrar un suplidor se enlazan sus facturas existentes por RNC.
create or replace function app.tg_enlazar_proveedor() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare r record;
begin
  if new.rnc is null then return null; end if;
  for r in select id from public.facturas where rnc_proveedor = new.rnc and proveedor_id is null loop
    begin
      update public.facturas set proveedor_id = new.id where id = r.id;
    exception when insufficient_privilege then null;  -- período cerrado: se deja como estaba
    end;
  end loop;
  return null;
end $$;
create trigger enlazar_facturas after insert or update of rnc on public.proveedores for each row execute function app.tg_enlazar_proveedor();

-- Formato de RNC con dígito verificador (algoritmo público de la DGII; cédulas de 11 dígitos con módulo 10).
-- Sirve para detectar lecturas erróneas; no confirma que el contribuyente exista.
create or replace function app.rnc_digito_valido(v text) returns boolean language plpgsql immutable as $$
declare pesos int[]; s int := 0; m int; d int; i int; x int;
begin
  if v is null then return null; end if;
  if v ~ '^[0-9]{9}$' then
    pesos := array[7,9,8,6,5,4,3,2];
    for i in 1..8 loop s := s + substr(v, i, 1)::int * pesos[i]; end loop;
    m := s % 11;
    d := case when m = 0 then 2 when m = 1 then 1 else 11 - m end;
    return d = substr(v, 9, 1)::int;
  elsif v ~ '^[0-9]{11}$' then
    for i in 1..10 loop
      x := substr(v, i, 1)::int * (case when i % 2 = 1 then 1 else 2 end);
      s := s + (x / 10) + (x % 10);
    end loop;
    return (10 - s % 10) % 10 = substr(v, 11, 1)::int;
  end if;
  return false;
end $$;

-- La auditoría incorpora el dígito verificador (misma función de la Fase 7 con una regla más)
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

grant execute on all functions in schema app to service_role;
