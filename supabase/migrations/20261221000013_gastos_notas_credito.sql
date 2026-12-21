-- Fase 12: gastos, clasificación por categorías y notas de crédito.

-- ---------- Notas de crédito, devoluciones, anulaciones y ajustes ----------
alter table public.notas_credito
  add column if not exists motivo text,
  add column if not exists registrado_por uuid default auth.uid() references public.usuarios(id),
  add column if not exists decidido_por uuid references public.usuarios(id),
  add column if not exists decidido_en timestamptz,
  add column if not exists motivo_decision text;
create index if not exists notas_credito_factura on public.notas_credito (factura_original_id);

-- Al registrar: siempre entra pendiente, en la cocina de la factura original, con NCF válido y sin superar lo pendiente de acreditar.
create or replace function app.tg_nota_credito_validar() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  f public.facturas;
  base numeric;
  usado numeric;
begin
  select * into f from public.facturas where id = new.factura_original_id;
  if not found then raise exception 'La factura original no existe.'; end if;
  new.cocina_id := f.cocina_id;
  new.estado := 'pendiente_revision';
  new.registrado_por := coalesce(auth.uid(), new.registrado_por);
  new.decidido_por := null; new.decidido_en := null; new.motivo_decision := null;
  if new.ncf is not null then
    new.ncf := upper(regexp_replace(new.ncf, '\s', '', 'g'));
    if not app.formato_ncf_valido(new.ncf) then raise exception 'El NCF de la nota debe tener el formato B + 10 dígitos o E + 12 dígitos.'; end if;
  end if;
  if coalesce(trim(new.motivo), '') = '' then raise exception 'Indique el motivo de la nota de crédito.'; end if;
  base := coalesce(f.total_aprobado, f.total_ocr);
  if base is null then raise exception 'La factura original no tiene total; corríjala primero.'; end if;
  select coalesce(sum(monto), 0) into usado from public.notas_credito where factura_original_id = f.id and estado <> 'rechazada';
  if usado + new.monto > base then
    raise exception 'El crédito (RD$%) supera lo que queda por acreditar de la factura (RD$%).', new.monto, base - usado;
  end if;
  return new;
end $$;
drop trigger if exists validar on public.notas_credito;
create trigger validar before insert on public.notas_credito for each row execute function app.tg_nota_credito_validar();

-- Aprobar o rechazar una nota: requiere permiso de aprobación y que la factura original esté aprobada.
create or replace function public.decidir_nota_credito(p_nota uuid, p_estado app.estado_documento, p_motivo text default null)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  n public.notas_credito;
  f public.facturas;
  usado numeric;
begin
  select * into n from public.notas_credito where id = p_nota for update;
  if not found or not app.puede_ver_cocina(n.cocina_id) then raise exception 'Nota de crédito no encontrada.' using errcode = 'no_data_found'; end if;
  if not app.tiene_permiso('facturas.aprobar') then raise exception 'No tiene permiso para aprobar notas de crédito.' using errcode = 'insufficient_privilege'; end if;
  if p_estado not in ('aprobada', 'rechazada') then raise exception 'Solo se puede aprobar o rechazar.'; end if;
  if n.estado <> 'pendiente_revision' then raise exception 'Esta nota ya tiene una decisión final.' using errcode = 'insufficient_privilege'; end if;
  if p_estado = 'rechazada' and coalesce(trim(p_motivo), '') = '' then raise exception 'Indique el motivo del rechazo.'; end if;
  if p_estado = 'aprobada' then
    select * into f from public.facturas where id = n.factura_original_id;
    if f.estado <> 'aprobada' then raise exception 'Primero apruebe la factura original; el crédito se descuenta de su total aprobado.'; end if;
    select coalesce(sum(monto), 0) into usado from public.notas_credito where factura_original_id = f.id and estado = 'aprobada';
    if usado + n.monto > f.total_aprobado then
      raise exception 'Los créditos aprobados (RD$%) superarían el total aprobado de la factura (RD$%).', usado + n.monto, f.total_aprobado;
    end if;
  end if;
  perform set_config('app.motivo', coalesce(p_motivo, ''), true);
  update public.notas_credito set estado = p_estado, decidido_por = auth.uid(), decidido_en = now(), motivo_decision = nullif(trim(p_motivo), '') where id = p_nota;
end $$;
revoke execute on function public.decidir_nota_credito(uuid, app.estado_documento, text) from public, anon;
grant execute on function public.decidir_nota_credito(uuid, app.estado_documento, text) to authenticated;

-- ---------- Clasificación por categoría ----------
-- Cambiar la categoría no altera datos fiscales: se permite también en facturas aprobadas, con motivo e historial.
create or replace function public.clasificar_factura(p_factura uuid, p_categoria uuid, p_lineas jsonb, p_motivo text)
returns integer language plpgsql security definer set search_path = public, extensions as $$
declare
  f public.facturas;
  l jsonb; num int; nueva uuid; anterior uuid; cambios int := 0;
begin
  select * into f from public.facturas where id = p_factura for update;
  if not found or not app.puede_ver_cocina(f.cocina_id) then raise exception 'Factura no encontrada.' using errcode = 'no_data_found'; end if;
  if not (app.tiene_permiso('facturas.corregir') or app.tiene_permiso('categorias.gestionar')) then
    raise exception 'No tiene permiso para clasificar facturas.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Indique el motivo del cambio de categoría.'; end if;
  if p_categoria is not null and not exists (select 1 from public.categorias_gastos where id = p_categoria) then raise exception 'Categoría no válida.'; end if;
  if f.categoria_id is distinct from p_categoria then
    update public.facturas set categoria_id = p_categoria where id = p_factura;
    insert into public.correcciones_factura (factura_id, campo, valor_anterior, valor_nuevo, motivo)
    values (p_factura, 'categoria_id', f.categoria_id::text, p_categoria::text, p_motivo);
    cambios := cambios + 1;
  end if;
  for l in select * from jsonb_array_elements(coalesce(p_lineas, '[]'::jsonb)) loop
    num := (l->>'linea')::int;
    nueva := nullif(l->>'categoria_id', '')::uuid;
    if nueva is not null and not exists (select 1 from public.categorias_gastos where id = nueva) then raise exception 'Categoría no válida en la línea %.', num; end if;
    select categoria_id into anterior from public.detalle_facturas where factura_id = p_factura and linea = num;
    if not found then raise exception 'La línea % no existe.', num; end if;
    if anterior is distinct from nueva then
      update public.detalle_facturas set categoria_id = nueva where factura_id = p_factura and linea = num;
      insert into public.correcciones_factura (factura_id, campo, linea, valor_anterior, valor_nuevo, motivo)
      values (p_factura, 'categoria_id', num, anterior::text, nueva::text, p_motivo);
      cambios := cambios + 1;
    end if;
  end loop;
  return cambios;
end $$;
revoke execute on function public.clasificar_factura(uuid, uuid, jsonb, text) from public, anon;
grant execute on function public.clasificar_factura(uuid, uuid, jsonb, text) to authenticated;

-- Las categorías no se borran: se desactivan. Orden editable.
drop trigger if exists sin_borrado on public.categorias_gastos;
create trigger sin_borrado before delete on public.categorias_gastos for each row execute function app.tg_prohibir();

grant select, insert on public.notas_credito to authenticated;
grant all on public.notas_credito to service_role;
grant select, insert, update on public.categorias_gastos to authenticated;
