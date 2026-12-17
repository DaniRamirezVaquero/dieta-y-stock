-- Fase 23: opciones propias. Una opción creada desde «Plan» (no importada) se guarda como cualquier otra en
-- diet_options/diet_option_items, ya marcada (selected) y con is_own. Dato compartido de la casa → la escribe
-- cualquier miembro (RLS de diets.sql, sin cambios).

alter table public.diet_options add column is_own boolean not null default false;

-- Añade una opción propia al bloque `slot` y, con all_days, a todos los bloques no libres de esa comida en la
-- dieta (el de «todos los días» y los de un día concreto). items: [{dish_id | food_id,
-- amount?, unit_id?}], de 1 a 12; un plato no lleva cantidad (la calcula la app) y un alimento puede ir sin ella.
-- Todo o nada. Devuelve el id de la opción creada en `slot`.
create function public.add_own_option(
  hid uuid, slot uuid, all_days boolean, name text, description text, items jsonb
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  target record;
  diet_ref uuid;
  meal_ref public.meal_type;
  free_ref boolean;
  clean_name text := trim(coalesce(name, ''));
  clean_description text := nullif(trim(coalesce(description, '')), '');
  new_id uuid;
  result uuid;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;

  select s.diet_id, s.meal, s.is_free into diet_ref, meal_ref, free_ref
  from public.diet_slots s where s.household_id = hid and s.id = slot;
  if not found then
    raise exception 'not_found';
  end if;
  -- Como set_diet_choices: dos cambios de la misma dieta se hacen en orden.
  perform 1 from public.diets d where d.household_id = hid and d.id = diet_ref for update;

  if free_ref or char_length(clean_name) not between 1 and 120
     or char_length(coalesce(clean_description, '')) > 500
     or jsonb_typeof(items) is distinct from 'array'
     or jsonb_array_length(items) not between 1 and 12 then
    raise exception 'invalid_option';
  end if;
  begin
    perform count(nullif(i->>'dish_id', '')::uuid) + count(nullif(i->>'food_id', '')::uuid)
      + count(nullif(i->>'amount', '')::numeric) + count(nullif(i->>'unit_id', '')::uuid)
    from jsonb_array_elements(items) i;
  exception when others then
    raise exception 'invalid_option';
  end;

  if exists (
    select 1 from jsonb_array_elements(items) i
    where jsonb_typeof(i) is distinct from 'object'
       -- Exactamente uno de los dos.
       or (nullif(i->>'dish_id', '') is null) = (nullif(i->>'food_id', '') is null)
       or (nullif(i->>'dish_id', '') is not null
           and (nullif(i->>'amount', '') is not null or nullif(i->>'unit_id', '') is not null
                or not exists (select 1 from public.dishes d
                               where d.household_id = hid and d.id = (i->>'dish_id')::uuid)))
       or (nullif(i->>'food_id', '') is not null
           and not exists (select 1 from public.foods f
                           where f.household_id = hid and f.id = (i->>'food_id')::uuid))
       or (nullif(i->>'amount', '') is not null
           and (i->>'amount')::numeric not between 0.01 and 9999.99)
       or (nullif(i->>'unit_id', '') is not null
           and (nullif(i->>'amount', '') is null
                or not exists (select 1 from public.food_units u
                               where u.food_id = (i->>'food_id')::uuid and u.id = (i->>'unit_id')::uuid)))
  ) then
    raise exception 'invalid_option';
  end if;

  for target in
    select s.id from public.diet_slots s
    where s.household_id = hid and s.diet_id = diet_ref and not s.is_free
      and (s.id = slot or (all_days and s.meal = meal_ref))
  loop
    insert into public.diet_options (household_id, slot_id, position, name, description, selected, is_own)
    values (hid, target.id,
      (select coalesce(max(o.position), -1) + 1 from public.diet_options o
       where o.household_id = hid and o.slot_id = target.id),
      clean_name, clean_description, true, true)
    returning id into new_id;

    insert into public.diet_option_items (household_id, option_id, dish_id, food_id, amount, unit_id, position)
    select hid, new_id, nullif(i.item->>'dish_id', '')::uuid, nullif(i.item->>'food_id', '')::uuid,
      nullif(i.item->>'amount', '')::numeric, nullif(i.item->>'unit_id', '')::uuid, (i.ord - 1)::smallint
    from jsonb_array_elements(items) with ordinality as i(item, ord);

    if target.id = slot then
      result := new_id;
    end if;
  end loop;

  return result;
end;
$$;
revoke execute on function public.add_own_option(uuid, uuid, boolean, text, text, jsonb) from public, anon;
grant execute on function public.add_own_option(uuid, uuid, boolean, text, text, jsonb) to authenticated;
