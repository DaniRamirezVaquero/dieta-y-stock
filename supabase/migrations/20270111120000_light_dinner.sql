-- Issue 169: cena ligera al compensar un exceso. Las opciones propias de cena pueden marcarse «Sirve como cena ligera»
-- (se proponen primero) y `lightened_meals` pasa a devolver también lo que se cena en su lugar, sin cifras ni motivo.
-- Compatible hacia atrás: una columna con valor por defecto y una columna más al final de la función (el cliente viejo
-- la ignora). Las RPC de opciones propias no cambian: la marca se escribe con un update (RLS de la casa).

alter table public.own_options
  add column light_dinner boolean not null default false,
  add constraint own_options_light_dinner_meal check (not light_dinner or meal = 'dinner');

-- Cambiar las columnas devueltas obliga a recrearla.
drop function public.lightened_meals(uuid, date, date);
create function public.lightened_meals(hid uuid, from_date date, to_date date)
returns table (user_id uuid, plan_date date, meal text, option_id text, dropped boolean, lines jsonb, light jsonb)
language sql stable security definer set search_path = '' as $$
  select c.user_id, c.plan_date, m.value->>'meal', m.value->>'optionId', coalesce(m.value->'dropped' = 'true'::jsonb, false),
    coalesce((
      select jsonb_agg(jsonb_build_object('ingredientId', l.value->'ingredientId', 'foodId', l.value->'foodId',
        'grams', l.value->'grams', 'units', l.value->'units'))
      from jsonb_array_elements(case when jsonb_typeof(m.value->'lines') = 'array' then m.value->'lines' else '[]' end) l
    ), '[]'),
    case when jsonb_typeof(m.value->'light') = 'object' then jsonb_build_object(
      'name', m.value->'light'->'name',
      'items', coalesce((
        select jsonb_agg(jsonb_build_object('foodId', i.value->'foodId', 'grams', i.value->'grams', 'units', i.value->'units'))
        from jsonb_array_elements(
          case when jsonb_typeof(m.value->'light'->'items') = 'array' then m.value->'light'->'items' else '[]' end) i
      ), '[]'))
    end
  from public.day_compensations c
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(c.compensation->'meals') = 'array' then c.compensation->'meals' else '[]' end) m
  where private.is_household_member(hid)
    and c.household_id = hid
    and c.user_id <> (select auth.uid())
    and c.plan_date between from_date and to_date;
$$;
revoke execute on function public.lightened_meals(uuid, date, date) from public, anon;
grant execute on function public.lightened_meals(uuid, date, date) to authenticated, service_role;
