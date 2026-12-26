-- Lo abierto y caducado no cuenta como que hay (cohesión, lote 2): el aviso «Falta» mira lo mismo que la lista de la
-- compra y el Plan. El congelador no se estropea; el día límite aún cuenta. El resto de la función, como estaba.
do $migration$
declare
  old constant text := $a$select coalesce(sum(l.quantity), 0) as total
    from public.stock_levels l where l.household_id = hid and l.food_id = t.fid$a$;
  new constant text := $b$select coalesce(sum(l.quantity), 0) as total
    from public.stock_levels l where l.household_id = hid and l.food_id = t.fid
      and not coalesce(l.location <> 'freezer' and l.opened_on + f.open_days < current_date, false)$b$;
  definition text := pg_get_functiondef('private.missing_items(uuid, public.meal_needs[], public.meal_needs[])'::regprocedure);
begin
  if strpos(definition, old) = 0 then
    raise exception 'no se encuentra el total del stock en missing_items';
  end if;
  execute replace(definition, old, new);
end;
$migration$;
