-- =====================================================================
-- Pescados, frutas y víveres también van solo a nombre de Betaagro
-- (con carnes, pollo y vegetales). Cambia además el texto de la alerta, que ya no es solo de carnes y vegetales.
-- Necesita betaagro.sql. Se puede correr más de una vez sin dañar nada.
-- =====================================================================
do $$
declare v_empresa uuid; f text; c text[]; cambios constant text[][] := array[
  ['''. Las carnes y los vegetales van solo a nombre de '' || solo.razon_social', '''. Esas compras van solo a nombre de '' || rtrim(solo.razon_social, ''.'')'],
  ['''Carnes o vegetales a otra empresa''', '''Compra que debe ir a Betaagro''']];
begin
  select empresa_id into v_empresa from public.cocinas where codigo = 'BTA';
  if v_empresa is null then raise exception 'Primero corra betaagro.sql.'; end if;
  update public.categorias_gastos set solo_empresa_id = v_empresa
   where nombre in ('Carnes', 'Pollo', 'Vegetales', 'Pescados', 'Frutas', 'Víveres') and solo_empresa_id is distinct from v_empresa;

  f := pg_get_functiondef('app.auditar_factura(uuid)'::regprocedure);
  foreach c slice 1 in array cambios loop
    if strpos(f, c[1]) > 0 then f := replace(f, c[1], c[2]);
    elsif strpos(f, c[2]) = 0 then raise exception 'La auditoría no es la esperada: corra betaagro.sql otra vez y después este archivo.'; end if;
  end loop;
  execute f;
end $$;
