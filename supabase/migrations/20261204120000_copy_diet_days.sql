-- Fase 27: «Copiar de…» en la ficha de la dieta. Copia bloques de un día a otro de la misma dieta como bloques
-- propios (independientes): opciones con su selected/is_own y elementos con alt_group/selected. Dato compartido de
-- la casa → cualquier miembro (RLS de diets.sql, sin cambios). Todo o nada. Devuelve cuántos bloques ha creado.
-- copies: [{meal, from_week, from_weekday, to_week, to_weekday}], de 1 a 56.
-- Si diet_options o diet_option_items ganan una columna, hay que copiarla aquí.

create function public.copy_diet_days(hid uuid, diet uuid, copies jsonb) returns integer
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
      select o.id, o.position, o.name, o.description, o.selected, o.is_own from public.diet_options o
      where o.household_id = hid and o.slot_id = source_slot.id
      order by o.position
    loop
      insert into public.diet_options (household_id, slot_id, position, name, description, selected, is_own)
      values (hid, new_slot, opt.position, opt.name, opt.description, opt.selected, opt.is_own)
      returning id into new_option;

      insert into public.diet_option_items
        (household_id, option_id, dish_id, food_id, amount, unit_id, position, alt_group, selected)
      select hid, new_option, i.dish_id, i.food_id, i.amount, i.unit_id, i.position, i.alt_group, i.selected
      from public.diet_option_items i
      where i.household_id = hid and i.option_id = opt.id;
    end loop;
    created := created + 1;
  end loop;
  return created;
end;
$$;
revoke execute on function public.copy_diet_days(uuid, uuid, jsonb) from public, anon;
grant execute on function public.copy_diet_days(uuid, uuid, jsonb) to authenticated;
