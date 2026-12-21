-- =====================================================================
-- FASE 2 · Funciones operativas con evidencia obligatoria
-- =====================================================================

-- Cambiar el estado de una alerta (revisar, justificar, resolver, escalar) dejando el motivo en el historial
create or replace function public.gestionar_alerta(p_alerta uuid, p_estado app.estado_alerta, p_motivo text default null)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare a public.alertas;
begin
  select * into a from public.alertas where id = p_alerta for update;
  if not found or (a.cocina_id is not null and not app.puede_ver_cocina(a.cocina_id)) then
    raise exception 'Alerta no encontrada.' using errcode = 'no_data_found';
  end if;
  if not app.tiene_permiso('alertas.gestionar') then
    raise exception 'No tiene permiso para gestionar alertas.' using errcode = 'insufficient_privilege';
  end if;
  if p_estado in ('justificada', 'resuelta', 'escalada') and coalesce(trim(p_motivo), '') = '' then
    raise exception 'Debe indicar el motivo.';
  end if;
  perform set_config('app.motivo', coalesce(p_motivo, ''), true);
  update public.alertas set estado = p_estado where id = p_alerta;
end $$;
revoke execute on function public.gestionar_alerta(uuid, app.estado_alerta, text) from anon, public;
grant execute on function public.gestionar_alerta(uuid, app.estado_alerta, text) to authenticated;
