-- Issue 114: papel de un alimento suelto (proteína o hidrato principal) en las opciones propias de comidas ligeras.
-- Con papel, los gramos los calcula la app; sin él (null) es el «Fijo» de siempre, con cantidad opcional.
-- Compatible hacia atrás: la columna admite null y el cliente viejo no manda `main_role`.

alter table public.own_option_items add column main_role text;
alter table public.own_option_items add constraint own_option_items_main_role check (
  main_role is null or (main_role in ('main_protein', 'main_carb')
    and food_id is not null and amount is null and unit_id is null));

alter table public.diet_option_items add column main_role text;
alter table public.diet_option_items add constraint diet_option_items_main_role check (
  main_role is null or (main_role in ('main_protein', 'main_carb')
    and food_id is not null and amount is null and unit_id is null));

-- Las funciones que validan, insertan o copian esas filas (la última definición de cada una, más `main_role`).
create or replace function private.check_own_items(hid uuid, items jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items) not between 1 and 12 then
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
       -- El papel solo va en un alimento y sin cantidad: la calcula la app.
       or (nullif(i->>'main_role', '') is not null
           and ((i->>'main_role') not in ('main_protein', 'main_carb') or nullif(i->>'food_id', '') is null
                or nullif(i->>'amount', '') is not null or nullif(i->>'unit_id', '') is not null))
       or (nullif(i->>'unit_id', '') is not null
           and (nullif(i->>'amount', '') is null
                or not exists (select 1 from public.food_units u
                               where u.food_id = (i->>'food_id')::uuid and u.id = (i->>'unit_id')::uuid)))
  ) then
    raise exception 'invalid_option';
  end if;
end;
$$;

create or replace function private.insert_own_items(hid uuid, own_id uuid, items jsonb) returns void
language sql security invoker set search_path = '' as $$
  insert into public.own_option_items (household_id, option_id, dish_id, food_id, amount, unit_id, main_role, position)
  select hid, own_id, nullif(i.item->>'dish_id', '')::uuid, nullif(i.item->>'food_id', '')::uuid,
    nullif(i.item->>'amount', '')::numeric, nullif(i.item->>'unit_id', '')::uuid,
    nullif(i.item->>'main_role', ''), (i.ord - 1)::smallint
  from jsonb_array_elements(items) with ordinality as i(item, ord);
$$;

create or replace function private.materialize_own_option(hid uuid, own_id uuid, diet_ref uuid, only_slot uuid, whole boolean)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  src record;
  target record;
  row_id uuid;
  result uuid;
begin
  select o.meal, o.name, o.description into src
  from public.own_options o where o.household_id = hid and o.id = own_id;
  if not found then
    raise exception 'not_found';
  end if;

  for target in
    select s.id from public.diet_slots s
    where s.household_id = hid and s.diet_id = diet_ref and s.meal = src.meal and not s.is_free
      and (whole or s.id = only_slot)
  loop
    select o.id into row_id from public.diet_options o
    where o.household_id = hid and o.slot_id = target.id and o.own_option_id = own_id;
    if row_id is null then
      insert into public.diet_options (household_id, slot_id, position, name, description, selected, is_own, own_option_id)
      values (hid, target.id,
        (select coalesce(max(o.position), -1) + 1 from public.diet_options o
         where o.household_id = hid and o.slot_id = target.id),
        src.name, src.description, true, true, own_id)
      returning id into row_id;

      insert into public.diet_option_items (household_id, option_id, dish_id, food_id, amount, unit_id, main_role,
        position)
      select hid, row_id, i.dish_id, i.food_id, i.amount, i.unit_id, i.main_role, i.position
      from public.own_option_items i where i.household_id = hid and i.option_id = own_id;
    end if;
    if target.id = only_slot then
      result := row_id;
    end if;
  end loop;
  return result;
end;
$$;

create or replace function private.sync_own_option(hid uuid, own_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.diet_options o set name = src.name, description = src.description
  from public.own_options src
  where src.household_id = hid and src.id = own_id and o.household_id = hid and o.own_option_id = own_id
    and exists (select 1 from public.diet_slots s
                where s.household_id = hid and s.id = o.slot_id and private.diet_is_live(hid, s.diet_id));

  delete from public.diet_option_items i using public.diet_options o
  where i.household_id = hid and o.household_id = hid and o.id = i.option_id and o.own_option_id = own_id
    and exists (select 1 from public.diet_slots s
                where s.household_id = hid and s.id = o.slot_id and private.diet_is_live(hid, s.diet_id));

  insert into public.diet_option_items (household_id, option_id, dish_id, food_id, amount, unit_id, main_role, position)
  select hid, o.id, i.dish_id, i.food_id, i.amount, i.unit_id, i.main_role, i.position
  from public.diet_options o
  join public.own_option_items i on i.household_id = hid and i.option_id = own_id
  where o.household_id = hid and o.own_option_id = own_id
    and exists (select 1 from public.diet_slots s
                where s.household_id = hid and s.id = o.slot_id and private.diet_is_live(hid, s.diet_id));
end;
$$;

create or replace function public.copy_diet_days(hid uuid, diet uuid, copies jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  weeks_ref smallint;
  c record;
  source_slot record;
  new_slot uuid;
  opt record;
  new_option uuid;
  created integer := 0;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  -- Como set_diet_choices: dos cambios de la misma dieta se hacen en orden.
  select d.rotation_weeks into weeks_ref from public.diets d where d.household_id = hid and d.id = diet for update;
  if not found then
    raise exception 'not_found';
  end if;
  if jsonb_typeof(copies) is distinct from 'array' or jsonb_array_length(copies) not between 1 and 56 then
    raise exception 'invalid_copy';
  end if;
  begin
    perform count((x->>'meal')::public.meal_type) + count((x->>'from_week')::smallint)
      + count((x->>'from_weekday')::smallint) + count((x->>'to_week')::smallint) + count((x->>'to_weekday')::smallint)
    from jsonb_array_elements(copies) x;
  exception when others then
    raise exception 'invalid_copy';
  end;

  for c in
    select (x->>'meal')::public.meal_type as meal,
           (x->>'from_week')::smallint as from_week, (x->>'from_weekday')::smallint as from_weekday,
           (x->>'to_week')::smallint as to_week, (x->>'to_weekday')::smallint as to_weekday
    from jsonb_array_elements(copies) x
  loop
    if c.to_week is null or c.to_weekday is null or c.to_week not between 1 and weeks_ref
       or c.to_weekday not between 1 and 7 then
      raise exception 'invalid_copy';
    end if;
    select s.id, s.is_free into source_slot from public.diet_slots s
    where s.household_id = hid and s.diet_id = diet and s.meal = c.meal
      and s.week = c.from_week and s.weekday = c.from_weekday;
    if not found then
      raise exception 'invalid_copy';
    end if;
    -- El destino no puede existir (tampoco creado por otra copia de esta llamada, ni ser el propio origen). Lo
    -- impide el índice único, pero así el error es 'invalid_copy' y no un 23505.
    if exists (
      select 1 from public.diet_slots s
      where s.household_id = hid and s.diet_id = diet and s.meal = c.meal
        and s.week = c.to_week and s.weekday = c.to_weekday
    ) then
      raise exception 'invalid_copy';
    end if;

    insert into public.diet_slots (household_id, diet_id, meal, week, weekday, is_free)
    values (hid, diet, c.meal, c.to_week, c.to_weekday, source_slot.is_free)
    returning id into new_slot;

    for opt in
      select o.id, o.position, o.name, o.description, o.selected, o.is_own, o.own_option_id from public.diet_options o
      where o.household_id = hid and o.slot_id = source_slot.id
      order by o.position
    loop
      insert into public.diet_options (household_id, slot_id, position, name, description, selected, is_own, own_option_id)
      values (hid, new_slot, opt.position, opt.name, opt.description, opt.selected, opt.is_own, opt.own_option_id)
      returning id into new_option;

      insert into public.diet_option_items
        (household_id, option_id, dish_id, food_id, amount, unit_id, main_role, position, alt_group,
         selected)
      select hid, new_option, i.dish_id, i.food_id, i.amount, i.unit_id, i.main_role, i.position, i.alt_group, i.selected
      from public.diet_option_items i
      where i.household_id = hid and i.option_id = opt.id;
    end loop;
    created := created + 1;
  end loop;
  return created;
end;
$$;
