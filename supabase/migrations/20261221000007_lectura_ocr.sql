-- =====================================================================
-- Fase 6: lectura de facturas (OCR) y corrección manual con evidencia
-- =====================================================================

-- Un documento produce como máximo una factura.
create unique index facturas_un_documento on public.facturas (documento_id);

-- Si la factura viene de una foto de corrección, enlaza la factura anterior.
alter table public.facturas add column reemplaza_factura_id uuid references public.facturas(id);

-- Las líneas no se borran: se anulan dejando rastro.
alter table public.detalle_facturas add column anulada boolean not null default false;
alter table public.detalle_facturas add column confianza numeric(5,2) check (confianza between 0 and 100);

-- ---------- Intentos de lectura ----------
create type app.estado_lectura as enum ('procesando', 'procesado', 'ilegible', 'con_errores', 'omitido');

create table public.lecturas_ocr (
  id uuid primary key default gen_random_uuid(),
  documento_id uuid not null references public.documentos(id),
  cocina_id uuid not null references public.cocinas(id),
  estado app.estado_lectura not null default 'procesando',
  motor text not null,                         -- modelo o servicio que leyó el documento
  intento integer not null,
  error text,
  tokens_entrada integer,
  tokens_salida integer,
  solicitado_por uuid references public.usuarios(id),  -- null = automático
  iniciado_en timestamptz not null default now(),
  terminado_en timestamptz
);
create index on public.lecturas_ocr (documento_id, iniciado_en desc);
-- Nunca dos lecturas simultáneas del mismo documento
create unique index lecturas_una_en_curso on public.lecturas_ocr (documento_id) where estado = 'procesando';

alter table public.lecturas_ocr enable row level security;
alter table public.lecturas_ocr force row level security;
create trigger sin_borrado before delete on public.lecturas_ocr for each row execute function app.tg_prohibir();
create policy leer on public.lecturas_ocr for select to authenticated
  using (app.es_personal_administrativo() and app.puede_ver_cocina(cocina_id));
-- Solo el servidor (service_role) inserta o actualiza lecturas.

-- Reserva un documento para leerlo. Devuelve null si ya tiene factura, si otra
-- lectura está en curso o si se agotaron los intentos automáticos.
create or replace function public.reservar_lectura(p_documento uuid, p_motor text, p_usuario uuid default null, p_max_intentos int default 3)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare d public.documentos; n int; nuevo uuid;
begin
  select * into d from public.documentos where id = p_documento;
  if not found then return null; end if;
  if exists (select 1 from public.facturas where documento_id = p_documento) then return null; end if;
  -- Lecturas colgadas (más de 15 minutos) se cierran como error
  update public.lecturas_ocr set estado = 'con_errores', error = 'Tiempo de lectura agotado', terminado_en = now()
   where documento_id = p_documento and estado = 'procesando' and iniciado_en < now() - interval '15 minutes';
  select count(*) into n from public.lecturas_ocr where documento_id = p_documento;
  if p_usuario is null and n >= p_max_intentos then return null; end if;
  begin
    insert into public.lecturas_ocr (documento_id, cocina_id, motor, intento, solicitado_por)
    values (p_documento, d.cocina_id, p_motor, n + 1, p_usuario) returning id into nuevo;
  exception when unique_violation then
    return null;
  end;
  return nuevo;
end $$;
revoke all on function public.reservar_lectura(uuid, text, uuid, int) from public, anon, authenticated;
grant execute on function public.reservar_lectura(uuid, text, uuid, int) to service_role;

-- ---------- Correcciones manuales ----------
create table public.correcciones_factura (
  id uuid primary key default gen_random_uuid(),
  factura_id uuid not null references public.facturas(id),
  campo text not null,
  linea integer,                              -- null = encabezado
  valor_ocr text,                             -- lo que leyó el OCR (si existe)
  valor_anterior text,
  valor_nuevo text,
  motivo text not null check (length(trim(motivo)) > 0),
  usuario_id uuid not null default auth.uid() references public.usuarios(id),
  creado_en timestamptz not null default now()
);
create index on public.correcciones_factura (factura_id, creado_en);
alter table public.correcciones_factura enable row level security;
alter table public.correcciones_factura force row level security;
create trigger inalterable before update or delete on public.correcciones_factura for each row execute function app.tg_prohibir();
create trigger auditar after insert on public.correcciones_factura for each row execute function app.tg_auditar();
create policy leer on public.correcciones_factura for select to authenticated
  using (app.es_personal_administrativo() and exists (select 1 from public.facturas f where f.id = factura_id and app.puede_ver_cocina(f.cocina_id)));

-- Validación de FORMATO (no consulta a la DGII)
create or replace function app.formato_rnc_valido(v text) returns boolean language sql immutable as $$
  select v is null or v ~ '^([0-9]{9}|[0-9]{11})$'
$$;
create or replace function app.formato_ncf_valido(v text) returns boolean language sql immutable as $$
  select v is null or v ~ '^(B[0-9]{10}|E[0-9]{12})$'
$$;

-- Única vía para corregir los datos leídos. Deja una fila por cada campo cambiado.
-- p_campos: {"ncf": "B0100000123", "total_ocr": 1500.00, ...}
-- p_lineas: [{"linea": 1, "cantidad": 2, ...}, {"linea": 7, "descripcion": "nueva", ...}]
create or replace function public.corregir_factura(p_factura uuid, p_campos jsonb, p_lineas jsonb, p_motivo text)
returns integer language plpgsql security definer set search_path = public, extensions as $$
declare
  f public.facturas;
  campos_texto constant text[] := array['nombre_proveedor','razon_social_proveedor','rnc_proveedor','razon_social_comprador','rnc_comprador','ncf','numero_factura','tipo_comprobante'];
  campos_fecha constant text[] := array['fecha_emision','fecha_vencimiento'];
  campos_num constant text[] := array['subtotal','descuentos','itbis','total_ocr'];
  campos_linea constant text[] := array['descripcion','unidad','cantidad','precio_unitario','descuento','itbis','subtotal','anulada'];
  k text; v jsonb; anterior text; nuevo text; tipo text; cambios int := 0;
  l jsonb; num int; existe public.detalle_facturas;
begin
  select * into f from public.facturas where id = p_factura for update;
  if not found or not app.puede_ver_cocina(f.cocina_id) then
    raise exception 'Factura no encontrada.' using errcode = 'no_data_found';
  end if;
  if not app.tiene_permiso('facturas.corregir') then
    raise exception 'No tiene permiso para corregir facturas.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Indique el motivo de la corrección.'; end if;
  if f.estado in ('aprobada', 'rechazada') then
    raise exception 'La factura ya tiene una decisión final; no se puede corregir.' using errcode = 'insufficient_privilege';
  end if;

  for k, v in select * from jsonb_each(coalesce(p_campos, '{}'::jsonb)) loop
    if k = any(campos_texto) then tipo := 'text';
    elsif k = any(campos_fecha) then tipo := 'date';
    elsif k = any(campos_num) then tipo := 'numeric';
    elsif k = 'categoria_id' then tipo := 'uuid';
    else raise exception 'Campo no corregible: %', k;
    end if;
    nuevo := nullif(trim(v #>> '{}'), '');
    if k in ('rnc_proveedor', 'rnc_comprador') then nuevo := regexp_replace(nuevo, '[^0-9]', '', 'g'); nuevo := nullif(nuevo, '');
      if not app.formato_rnc_valido(nuevo) then raise exception 'El RNC debe tener 9 dígitos (o 11 si es cédula).'; end if;
    end if;
    if k = 'ncf' then nuevo := upper(regexp_replace(nuevo, '\s', '', 'g'));
      if not app.formato_ncf_valido(nuevo) then raise exception 'El NCF debe tener el formato B + 10 dígitos o E + 12 dígitos.'; end if;
    end if;
    if tipo = 'numeric' and nuevo is not null and nuevo::numeric < 0 and k <> 'descuentos' then
      raise exception 'El valor de % no puede ser negativo.', k;
    end if;
    if nuevo is not null then execute format('select (%L::%s)::text', nuevo, tipo) into nuevo; end if;
    execute format('select (%I)::text from public.facturas where id = $1', k) into anterior using p_factura;
    if anterior is distinct from nuevo then
      execute format('update public.facturas set %I = $1::%s where id = $2', k, tipo) using nuevo, p_factura;
      insert into public.correcciones_factura (factura_id, campo, valor_ocr, valor_anterior, valor_nuevo, motivo)
      values (p_factura, k, f.datos_ocr #>> array['campos', k, 'valor'], anterior, nuevo, p_motivo);
      cambios := cambios + 1;
    end if;
  end loop;

  for l in select * from jsonb_array_elements(coalesce(p_lineas, '[]'::jsonb)) loop
    num := (l->>'linea')::int;
    if num is null or num < 1 then raise exception 'Cada línea necesita su número.'; end if;
    select * into existe from public.detalle_facturas where factura_id = p_factura and linea = num;
    if not found then
      insert into public.detalle_facturas (factura_id, linea) values (p_factura, num);
      insert into public.correcciones_factura (factura_id, campo, linea, valor_anterior, valor_nuevo, motivo)
      values (p_factura, 'linea_agregada', num, null, 'nueva', p_motivo);
      cambios := cambios + 1;
    end if;
    for k, v in select * from jsonb_each(l - 'linea') loop
      if not k = any(campos_linea) then raise exception 'Campo de línea no corregible: %', k; end if;
      tipo := case when k in ('descripcion', 'unidad') then 'text' when k = 'anulada' then 'boolean' else 'numeric' end;
      nuevo := nullif(trim(v #>> '{}'), '');
      if nuevo is not null then execute format('select (%L::%s)::text', nuevo, tipo) into nuevo; end if;
      execute format('select (%I)::text from public.detalle_facturas where factura_id = $1 and linea = $2', k) into anterior using p_factura, num;
      if anterior is distinct from nuevo then
        execute format('update public.detalle_facturas set %I = $1::%s where factura_id = $2 and linea = $3', k, tipo) using nuevo, p_factura, num;
        insert into public.correcciones_factura (factura_id, campo, linea, valor_ocr, valor_anterior, valor_nuevo, motivo)
        values (p_factura, k, num, f.datos_ocr #>> array['lineas', (num - 1)::text, k], anterior, nuevo, p_motivo);
        cambios := cambios + 1;
      end if;
    end loop;
  end loop;

  -- Toca la factura para que se apliquen las reglas de período cerrado y quede en el historial
  update public.facturas set actualizado_en = now() where id = p_factura;
  return cambios;
end $$;
revoke all on function public.corregir_factura(uuid, jsonb, jsonb, text) from public, anon;
grant execute on function public.corregir_factura(uuid, jsonb, jsonb, text) to authenticated;

-- La corrección directa por UPDATE queda cerrada: solo mediante corregir_factura().
drop policy corregir on public.facturas;
drop policy corregir on public.detalle_facturas;

-- El personal administrativo necesita ver quién corrigió o decidió (nombre del usuario en el historial).
create policy leer_personal on public.usuarios for select to authenticated using (app.es_personal_administrativo());
