-- MCP: sustituir un alimento en la dieta vigente e importar un ticket ya revisado (issue 475, D y E).

-- La regla de cantidades al cambiar un alimento por otro, en un solo sitio (la usan replace_diet_food y
-- mcp_replace_in_diet): si la unidad del viejo existe en el nuevo (mismo nombre) se queda; si no, pasa a gramos.
create function private.swapped_unit(unit uuid, to_food uuid) returns uuid
language sql stable set search_path = '' as $$
  select tu.id from public.food_units fu
  join public.food_units tu on tu.food_id = to_food and lower(tu.name) = lower(fu.name)
  where fu.id = unit limit 1;
$$;

create function private.swapped_amount(amount numeric, unit uuid, to_food uuid) returns numeric
language sql stable set search_path = '' as $$
  select case
    when unit is null or amount is null or private.swapped_unit(unit, to_food) is not null then amount
    else round(amount * (select fu.grams from public.food_units fu where fu.id = unit), 2)
  end;
$$;

-- Mismo comportamiento que antes (su última versión, en own_options_house), con la regla de arriba.
create or replace function public.replace_diet_food(hid uuid, from_food uuid, to_food uuid) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  changed integer := 0;
  n integer;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if from_food = to_food
    or not exists (select 1 from public.foods f where f.id = from_food and f.household_id = hid)
    or not exists (select 1 from public.foods f where f.id = to_food and f.household_id = hid and not f.is_household) then
    raise exception 'not_found';
  end if;

  -- Fase 67: las opciones propias de la casa llevan el mismo cambio (las filas de las dietas salen en el de abajo).
  update public.own_option_items i set
    food_id = to_food,
    unit_id = private.swapped_unit(i.unit_id, to_food),
    amount = private.swapped_amount(i.amount, i.unit_id, to_food)
  where i.household_id = hid and i.food_id = from_food;

  update public.diet_option_items i set
    food_id = to_food,
    unit_id = private.swapped_unit(i.unit_id, to_food),
    amount = private.swapped_amount(i.amount, i.unit_id, to_food)
  where i.household_id = hid and i.food_id = from_food;
  get diagnostics n = row_count;
  changed := changed + n;

  begin
    update public.dish_ingredients i set
      food_id = to_food,
      unit_id = private.swapped_unit(i.unit_id, to_food),
      amount = private.swapped_amount(i.amount, i.unit_id, to_food)
    where i.household_id = hid and i.food_id = from_food;
    get diagnostics n = row_count;
    changed := changed + n;
  exception when unique_violation then
    -- Un plato que ya lleva el alimento nuevo: no se puede juntar sin decidir qué cantidad queda.
    raise exception 'food_in_dish';
  end;

  update public.diets d set
    breakfast_coffee_food_id = case when d.breakfast_coffee_food_id = from_food then to_food else d.breakfast_coffee_food_id end,
    breakfast_milk_food_id = case when d.breakfast_milk_food_id = from_food then to_food else d.breakfast_milk_food_id end
  where d.household_id = hid and (d.breakfast_coffee_food_id = from_food or d.breakfast_milk_food_id = from_food);
  get diagnostics n = row_count;
  changed := changed + n;

  return changed;
end;
$$;

-- Solo la dieta vigente (la que se enseñó): sus elementos, café y leche, los ingredientes de los platos que usa (son de
-- la casa) y las opciones propias que estén en ella (original y todas sus copias, para que no queden distintas).
create function public.mcp_replace_in_diet(person uuid, hid uuid, diet uuid, from_food uuid, to_food uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  changed integer := 0;
  n integer;
  own_ids uuid[];
  dish_ids uuid[];
begin
  perform private.mcp_as(person, hid);
  if diet is distinct from (
    select d.id from public.diets d
    where d.household_id = hid and d.starts_on <= (now() at time zone 'Europe/Madrid')::date
    order by d.starts_on desc limit 1
  ) then
    raise exception 'diet_changed';
  end if;
  if from_food = to_food
    or not exists (select 1 from public.foods f where f.id = from_food and f.household_id = hid)
    or not exists (select 1 from public.foods f where f.id = to_food and f.household_id = hid and not f.is_household) then
    raise exception 'not_found';
  end if;

  select coalesce(array_agg(distinct o.own_option_id), '{}') into own_ids
  from public.diet_options o join public.diet_slots s on s.id = o.slot_id
  where s.diet_id = diet and s.household_id = hid and o.own_option_id is not null;

  select coalesce(array_agg(distinct i.dish_id), '{}') into dish_ids
  from public.diet_option_items i
  join public.diet_options o on o.id = i.option_id
  join public.diet_slots s on s.id = o.slot_id
  where s.diet_id = diet and s.household_id = hid and i.dish_id is not null;

  -- De las propias solo cambian las que llevan el alimento (en la casa o en sus copias de esta dieta).
  select coalesce(array_agg(x.id), '{}') into own_ids from unnest(own_ids) x(id)
  where exists (select 1 from public.own_option_items oi where oi.household_id = hid and oi.option_id = x.id and oi.food_id = from_food)
    or exists (
      select 1 from public.diet_option_items i join public.diet_options o on o.id = i.option_id
      join public.diet_slots s on s.id = o.slot_id
      where s.diet_id = diet and o.own_option_id = x.id and i.food_id = from_food);

  update public.diet_option_items i set
    food_id = to_food,
    unit_id = private.swapped_unit(i.unit_id, to_food),
    amount = private.swapped_amount(i.amount, i.unit_id, to_food)
  where i.household_id = hid and i.food_id = from_food and i.option_id in (
    select o.id from public.diet_options o join public.diet_slots s on s.id = o.slot_id
    where o.household_id = hid and (s.diet_id = diet or o.own_option_id = any (own_ids)));
  get diagnostics n = row_count;
  changed := changed + n;

  update public.own_option_items i set
    food_id = to_food,
    unit_id = private.swapped_unit(i.unit_id, to_food),
    amount = private.swapped_amount(i.amount, i.unit_id, to_food)
  where i.household_id = hid and i.food_id = from_food and i.option_id = any (own_ids);
  get diagnostics n = row_count;
  changed := changed + n;

  begin
    update public.dish_ingredients i set
      food_id = to_food,
      unit_id = private.swapped_unit(i.unit_id, to_food),
      amount = private.swapped_amount(i.amount, i.unit_id, to_food)
    where i.household_id = hid and i.food_id = from_food and i.dish_id = any (dish_ids);
    get diagnostics n = row_count;
    changed := changed + n;
  exception when unique_violation then
    raise exception 'food_in_dish';
  end;

  update public.diets d set
    breakfast_coffee_food_id = case when d.breakfast_coffee_food_id = from_food then to_food else d.breakfast_coffee_food_id end,
    breakfast_milk_food_id = case when d.breakfast_milk_food_id = from_food then to_food else d.breakfast_milk_food_id end
  where d.household_id = hid and d.id = diet
    and (d.breakfast_coffee_food_id = from_food or d.breakfast_milk_food_id = from_food);
  get diagnostics n = row_count;
  changed := changed + n;

  if changed = 0 then
    raise exception 'nothing_to_change';
  end if;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'sustituir_en_dieta', jsonb_build_object('diet_id', diet, 'from', from_food, 'to', to_food, 'changed', changed));
  return changed;
end;
$$;

-- import_receipt y, en la misma transacción, el «hay» de lo que va a ojo o es de casa (markReceiptPresence en la app).
-- La auditoría guarda cuántas líneas, ni el código ni las descripciones.
create function public.mcp_import_receipt(person uuid, hid uuid, receipt jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  week date;
  food uuid;
  total integer;
begin
  perform private.mcp_as(person, hid);
  perform public.import_receipt(hid, receipt);
  week := (receipt->>'list_week')::date;
  for food in
    select distinct (l->>'food_id')::uuid from jsonb_array_elements(receipt->'lines') l
    join public.foods f on f.id = (l->>'food_id')::uuid and f.household_id = hid and f.stock_mode = 'presence'
    where l->>'action' = 'stock'
  loop
    perform public.set_food_presence(hid, food, true, week);
  end loop;
  total := jsonb_array_length(receipt->'lines');
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'importar_ticket', jsonb_build_object('lines', total));
  return total;
end;
$$;

revoke execute on function public.mcp_replace_in_diet(uuid, uuid, uuid, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.mcp_import_receipt(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.mcp_replace_in_diet(uuid, uuid, uuid, uuid, uuid) to service_role;
grant execute on function public.mcp_import_receipt(uuid, uuid, jsonb) to service_role;

-- Las propuestas de productos para un ticket, por GET desde la función del MCP.
grant execute on function public.suggest_mercadona_products(text[], text) to service_role;
