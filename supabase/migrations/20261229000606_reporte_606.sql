-- Reporte 606 (DGII, Normas 07-2018 y 05-2019): datos que no vienen en la factura y que
-- completa administración o el contable (forma y fecha de pago, tipo de gasto, retenciones…).
-- No cambia la factura: se guardan aparte, con historial. Se puede ejecutar más de una vez.

create table if not exists public.datos_606 (
  id uuid primary key default gen_random_uuid(),
  factura_id uuid unique references public.facturas(id),
  nota_id uuid unique references public.notas_credito(id),
  cocina_id uuid not null references public.cocinas(id),
  tipo_gasto smallint check (tipo_gasto between 1 and 11),
  forma_pago smallint check (forma_pago between 1 and 7),
  fecha_pago date,
  ncf_modificado text,
  -- null = se usa lo leído de la factura
  monto_base numeric(14,2) check (monto_base >= 0),
  monto_servicios numeric(14,2) check (monto_servicios >= 0),
  itbis numeric(14,2) check (itbis >= 0),
  itbis_retenido numeric(14,2) check (itbis_retenido >= 0),
  itbis_proporcionalidad numeric(14,2) check (itbis_proporcionalidad >= 0),
  itbis_costo numeric(14,2) check (itbis_costo >= 0),
  isr_tipo smallint check (isr_tipo between 1 and 9),
  isr_monto numeric(14,2) check (isr_monto >= 0),
  isc numeric(14,2) check (isc >= 0),
  otros_impuestos numeric(14,2) check (otros_impuestos >= 0),
  propina numeric(14,2) check (propina >= 0),
  actualizado_por uuid references public.usuarios(id),
  actualizado_en timestamptz not null default now(),
  check (num_nonnulls(factura_id, nota_id) = 1)
);

alter table public.datos_606 enable row level security;
alter table public.datos_606 force row level security;
drop policy if exists leer on public.datos_606;
create policy leer on public.datos_606 for select to authenticated using (app.es_personal_administrativo() and app.puede_ver_cocina(cocina_id));
-- Solo se escribe con guardar_datos_606()
revoke all on public.datos_606 from anon, authenticated;
grant select on public.datos_606 to authenticated;
grant all on public.datos_606 to service_role;

drop trigger if exists auditar on public.datos_606;
create trigger auditar after insert or update or delete on public.datos_606 for each row execute function app.tg_auditar();
drop trigger if exists sin_borrado on public.datos_606;
create trigger sin_borrado before delete on public.datos_606 for each row execute function app.tg_prohibir();

-- Recibe [{factura_id | nota_id, campo: valor…}]. Solo cambia los campos enviados; null vuelve a lo leído.
create or replace function public.guardar_datos_606(p_filas jsonb)
returns integer language plpgsql security definer set search_path = public, extensions as $$
declare
  l jsonb; r public.datos_606; n int := 0;
  v_factura uuid; v_nota uuid; v_cocina uuid;
begin
  if not app.tiene_permiso('facturas.corregir') then
    raise exception 'No tiene permiso para completar el reporte 606.' using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(p_filas) is distinct from 'array' or jsonb_array_length(p_filas) > 2000 then raise exception 'Lista de cambios no válida.'; end if;
  for l in select * from jsonb_array_elements(p_filas) loop
    v_factura := nullif(l->>'factura_id', '')::uuid;
    v_nota := nullif(l->>'nota_id', '')::uuid;
    if num_nonnulls(v_factura, v_nota) <> 1 then raise exception 'Indique la factura o la nota de crédito.'; end if;
    if v_factura is not null then
      select cocina_id into v_cocina from public.facturas where id = v_factura;
    else
      select cocina_id into v_cocina from public.notas_credito where id = v_nota;
    end if;
    if not found or not app.puede_ver_cocina(v_cocina) then raise exception 'Factura no encontrada.' using errcode = 'no_data_found'; end if;

    insert into public.datos_606 (factura_id, nota_id, cocina_id, actualizado_por) values (v_factura, v_nota, v_cocina, auth.uid()) on conflict do nothing;
    select * into r from public.datos_606 where factura_id = v_factura or nota_id = v_nota for update;
    r := jsonb_populate_record(r, l - array['id', 'factura_id', 'nota_id', 'cocina_id', 'actualizado_por', 'actualizado_en']);
    r.ncf_modificado := nullif(upper(regexp_replace(coalesce(r.ncf_modificado, ''), '\s', '', 'g')), '');
    if r.ncf_modificado is not null and not app.formato_ncf_valido(r.ncf_modificado) then
      raise exception 'El NCF modificado debe tener el formato B + 10 dígitos o E + 12 dígitos.';
    end if;
    update public.datos_606 set
      tipo_gasto = r.tipo_gasto, forma_pago = r.forma_pago, fecha_pago = r.fecha_pago, ncf_modificado = r.ncf_modificado,
      monto_base = r.monto_base, monto_servicios = r.monto_servicios, itbis = r.itbis, itbis_retenido = r.itbis_retenido,
      itbis_proporcionalidad = r.itbis_proporcionalidad, itbis_costo = r.itbis_costo, isr_tipo = r.isr_tipo, isr_monto = r.isr_monto,
      isc = r.isc, otros_impuestos = r.otros_impuestos, propina = r.propina, actualizado_por = auth.uid(), actualizado_en = now()
    where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.guardar_datos_606(jsonb) from public, anon;
grant execute on function public.guardar_datos_606(jsonb) to authenticated;

notify pgrst, 'reload schema';
