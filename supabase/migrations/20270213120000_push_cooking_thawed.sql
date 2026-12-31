-- #388: el aviso «antes de cocinar» incluye lo descongelado que entra en la comida (`thawed`, con su `thawed_on`) y
-- marca los platos preparados que salieron del congelador. Lo descongelado ya no sale además como abierto.
-- La fecha límite la calcula supabase/functions/_shared/notifications.ts. Se cambia solo esa consulta de claim_core;
-- si no está tal cual, la migración falla.
do $migration$
declare
  old constant text := $a$          select f.name,
            jsonb_build_object('type', 'opened', 'name', f.name, 'location', l.location::text, 'opened_on', l.opened_on,
              'open_days', f.open_days) as item
          from public.stock_levels l
          join public.foods f on f.household_id = l.household_id and f.id = l.food_id
          where l.household_id = p.household_id and l.food_id = any (n.food_ids)
            and l.opened_on is not null and l.location <> 'freezer' and f.open_days is not null
            and f.stock_mode <> 'presence' -- 39
          union all
          select d.name,
            jsonb_build_object('type', 'prepared', 'name', d.name, 'servings', sum(l.quantity), 'location', l.location::text)
          from public.stock_levels l
          join public.dishes d on d.household_id = l.household_id and d.id = l.dish_id
          where l.household_id = p.household_id and l.dish_id = any (n.dish_ids) and l.location <> 'freezer'
          group by d.name, l.location
$a$;
  new constant text := $b$          select f.name,
            jsonb_build_object('type', 'opened', 'name', f.name, 'location', l.location::text, 'opened_on', l.opened_on,
              'open_days', f.open_days) as item
          from public.stock_levels l
          join public.foods f on f.household_id = l.household_id and f.id = l.food_id
          where l.household_id = p.household_id and l.food_id = any (n.food_ids)
            and l.opened_on is not null and l.thawed_on is null and l.location <> 'freezer' and f.open_days is not null
            and f.stock_mode <> 'presence' -- 39
          union all
          select distinct f.name,
            jsonb_build_object('type', 'thawed', 'name', f.name, 'location', l.location::text, 'thawed_on', l.thawed_on,
              'opened_on', l.opened_on, 'open_days', f.open_days)
          from public.stock_levels l
          join public.foods f on f.household_id = l.household_id and f.id = l.food_id
          where l.household_id = p.household_id and l.food_id = any (n.food_ids)
            and l.thawed_on is not null and l.location <> 'freezer'
          union all
          select d.name,
            jsonb_build_object('type', 'prepared', 'name', d.name, 'servings', sum(l.quantity), 'location', l.location::text,
              'thawed_on', l.thawed_on)
          from public.stock_levels l
          join public.dishes d on d.household_id = l.household_id and d.id = l.dish_id
          where l.household_id = p.household_id and l.dish_id = any (n.dish_ids) and l.location <> 'freezer'
          group by d.name, l.location, l.thawed_on
$b$;
  definition text := pg_get_functiondef('private.claim_core(timestamptz)'::regprocedure);
begin
  if strpos(definition, old) = 0 then
    raise exception 'no se encuentra la consulta de «antes de cocinar» en claim_core';
  end if;
  execute replace(definition, old, new);
end;
$migration$;
