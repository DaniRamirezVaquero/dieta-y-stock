-- «Dura en casa» (#280): los alimentos «hay / no hay» usan `foods.open_days` como días hasta revisarlos, contados desde
-- `food_presence.changed_at`.

-- set_food_presence admite la fecha anterior, para que «Deshacer» la devuelva. Nunca en el futuro.
drop function public.set_food_presence(uuid, uuid, boolean, date);

create function public.set_food_presence(
  hid uuid, food uuid, present boolean, week date default null, since timestamptz default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if present is null or (week is not null and (not present or extract(isodow from week) <> 1)) then
    raise exception 'invalid_presence';
  end if;
  perform 1 from public.foods f where f.id = food and f.household_id = hid and f.stock_mode = 'presence';
  if not found then
    raise exception 'invalid_presence';
  end if;
  insert into public.food_presence (household_id, food_id, in_stock, list_week, changed_at, changed_by)
  values (hid, food, present, week, least(coalesce(since, now()), now()), (select auth.uid()))
  on conflict (household_id, food_id) do update
    set in_stock = excluded.in_stock, list_week = excluded.list_week,
        changed_at = excluded.changed_at, changed_by = excluded.changed_by;
end;
$$;
revoke execute on function public.set_food_presence(uuid, uuid, boolean, date, timestamptz) from public, anon;
grant execute on function public.set_food_presence(uuid, uuid, boolean, date, timestamptz) to authenticated;

-- En «hay / no hay» los días no dependen de que sea un envase que se abre.
drop trigger foods_not_opened_no_days on public.foods;
create trigger foods_not_opened_no_days
before insert or update on public.foods
for each row when (new.opens is false and new.open_days is not null and new.stock_mode <> 'presence')
execute function private.drop_open_days();

-- `food_is_loose` (como `isLooseFood`): en «hay / no hay» los días no dicen nada de abrir.
do $migration$
declare
  old constant text := 'f.open_days is null and f.open_unit_id is null';
  definition text := pg_get_functiondef('private.food_is_loose(uuid, uuid)'::regprocedure);
begin
  if strpos(definition, old) = 0 then
    raise exception 'no se encuentra el formato en food_is_loose';
  end if;
  execute replace(definition, old, '(f.open_days is null or f.stock_mode = ''presence'') and f.open_unit_id is null');
end;
$migration$;

-- Deshacer una comida devuelve el «hay» con la fecha que tenía (no cuenta como compra); el aviso «Falta» deja de dar
-- por cubierto lo pasado de días, como la lista de la compra (`presenceAge.ts`).
do $migration$
declare
  patch record;
  definition text;
begin
  for patch in
    select * from (values
      ('private.confirm_meal_core(uuid, date, public.meal_type, jsonb, jsonb, jsonb, jsonb, uuid)',
       $a$'list_week', prev.list_week, 'changed_at', stamp));$a$,
       $b$'list_week', prev.list_week, 'changed_at', stamp, 'prev_changed_at', prev.changed_at));$b$),
      -- Devolver una fecha anterior (deshacer) no es una compra: no borra lo añadido a mano a la lista.
      ('private.presence_purchase_clears_extras()',
       $a$if new.in_stock and new.list_week is not null then$a$,
       $b$if new.in_stock and new.list_week is not null and (tg_op = 'INSERT' or new.changed_at >= old.changed_at) then$b$),
      ('private.restore_finished(uuid, jsonb)',
       $a$changed_at = now(), changed_by = null$a$,
       $b$changed_at = coalesce((e->>'prev_changed_at')::timestamptz, now()), changed_by = null$b$),
      ('private.missing_items(uuid, public.meal_needs[], public.meal_needs[])',
       $a$when 'presence' then pr.in_stock is false$a$,
       $b$when 'presence' then pr.in_stock is false
        or coalesce(pr.in_stock and (pr.changed_at at time zone 'Europe/Madrid')::date + f.open_days < current_date, false)$b$)
    ) as p(target, old, new)
  loop
    definition := pg_get_functiondef(patch.target::regprocedure);
    if strpos(definition, patch.old) = 0 then
      raise exception 'no se encuentra el texto a cambiar en %', patch.target;
    end if;
    execute replace(definition, patch.old, patch.new);
  end loop;
end;
$migration$;

-- Días por defecto para los frescos que ya hay (solo los que no tienen); la tabla, como `proposeHomeDays`.
with named as (
  select f.id, translate(lower(trim(f.name)), 'áéíóúüñ', 'aeiouun') as name
  from public.foods f
  where f.stock_mode = 'presence' and not f.is_household and not f.is_pantry_staple and f.open_days is null
    and f.default_location <> 'freezer' and (f.default_store = 'greengrocer' or f.default_location = 'fridge')
)
update public.foods f
set open_days = case
  when n.name ~ '^(lechuga|canonigo|rucula|espinaca|brote|champinon|seta|fresa|freson|frambuesa|arandano|cereza)(s|es)?( |$)' then 4
  when n.name ~ '^platano(s)?( |$)' then 5
  when n.name ~ '^(cebolla|cebolleta|ajo|patata|boniato)(s)?( |$)' then 30
  when n.name ~ '^(mandarina|naranja|manzana|limon|lima|zanahoria|puerro|col|repollo|calabaza)(s|es)?( |$)' then 14
  else 7
end
from named n
where f.id = n.id;
