-- Mejora 79: el contramuslo deshuesado va por gramos. Con ración por unidades de 150 g y tope de 250 g, el plato se
-- quedaba clavado en una. La unidad «ud» sigue (referencia de compra); solo se quita como unidad de ración en los
-- datos de load_history_catalog. No toca ningún alimento ya guardado. Se sustituye el texto exacto dentro de la
-- función para no copiar sus datos enteros; si no lo encuentra, la migración falla.
do $migration$
declare
  old_text constant text := $old$"units":[{"name":"ud","grams":150.0}],"portion":{"unit":"ud"},"purchase":{"step_g":100}$old$;
  new_text constant text := $new$"units":[{"name":"ud","grams":150.0}],"purchase":{"step_g":100}$new$;
  definition text := pg_get_functiondef('public.load_history_catalog(uuid)'::regprocedure);
  start_at integer := strpos(definition, '{"name":"Contramuslo de pollo","category"');
  found_at integer;
begin
  found_at := strpos(substr(definition, start_at), old_text);
  -- El hallazgo tiene que ser el del propio contramuslo, no el de un alimento posterior.
  if start_at = 0 or found_at = 0 or found_at > 300 then
    raise exception 'no se encuentra la ración del contramuslo en load_history_catalog';
  end if;
  execute overlay(definition placing new_text from start_at + found_at - 1 for length(old_text));
end;
$migration$;
