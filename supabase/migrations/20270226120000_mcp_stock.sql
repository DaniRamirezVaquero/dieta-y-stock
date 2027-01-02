-- MCP: stock (issue 475, A). Guardar un plato preparado, quitar raciones y corregir un envase (cantidad, abierto y
-- días). Como el resto de `mcp_*`: solo service_role, actúan como la persona del token, reutilizan las RPC de la app
-- y auditan sin texto libre.

create function public.mcp_add_prepared(person uuid, hid uuid, dish uuid, servings integer, loc public.storage_location)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  item uuid;
begin
  perform private.mcp_as(person, hid);
  if not exists (select 1 from public.dishes d where d.id = dish and d.household_id = hid) then
    raise exception 'invalid_dish';
  end if;
  if servings is null or servings < 1 or servings > 100 or loc is null then
    raise exception 'invalid_stock';
  end if;
  item := public.add_stock(hid, jsonb_build_object('kind', 'cooked', 'dish_id', dish, 'quantity', servings, 'location', loc));
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'guardar_plato_preparado', jsonb_build_object('dish_id', dish, 'servings', servings, 'location', loc));
  return item;
end;
$$;

-- Quita raciones de un plato preparado: primero lo más antiguo. servings nulo = todas; loc nulo = de cualquier sitio.
create function public.mcp_remove_dish_stock(
  person uuid, hid uuid, dish uuid, servings integer, reason public.stock_movement_kind, loc public.storage_location
) returns numeric
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  remaining numeric := servings;
  take numeric;
  removed numeric := 0;
begin
  perform private.mcp_as(person, hid);
  if reason is null or reason not in ('consume', 'discard') or servings < 1 then
    raise exception 'invalid_stock';
  end if;
  for r in
    select s.id, private.stock_quantity(hid, s.id) as qty from public.stock_items s
    where s.household_id = hid and s.dish_id = dish and (loc is null or s.location = loc)
    order by (s.location = 'freezer'), s.created_at, s.id
  loop
    exit when remaining <= 0;
    continue when r.qty <= 0;
    take := least(r.qty, coalesce(remaining, r.qty));
    perform public.set_stock_quantity(hid, r.id, r.qty - take, reason);
    removed := removed + take;
    remaining := remaining - take;
  end loop;
  if removed <= 0 then
    raise exception 'nothing_in_stock';
  end if;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'quitar_stock', jsonb_build_object('dish_id', dish, 'servings', removed, 'reason', reason, 'location', loc));
  return removed;
end;
$$;

-- «Corregir» de la ficha del envase, todo o nada: cantidad exacta, abierto o cerrado y días que lleva abierto.
-- Lo nulo no se toca. Devuelve el envase que queda abierto (al abrir puede separarse una unidad de un lote).
create function public.mcp_fix_stock(person uuid, hid uuid, item uuid, quantity numeric, opened boolean, days integer)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  r public.stock_items;
  target uuid := item;
  is_open boolean;
begin
  perform private.mcp_as(person, hid);
  if (quantity is null and opened is null and days is null) or quantity <= 0 or days < 0 or days > 3660 then
    raise exception 'invalid_stock';
  end if;
  r := private.locked_stock_item(hid, item);
  if private.stock_quantity(hid, item) <= 0 then
    raise exception 'not_found';
  end if;
  if r.dish_id is not null and (opened is not null or days is not null) then
    raise exception 'invalid_stock';
  end if;
  if (opened or days is not null) and r.food_id is not null and private.food_is_loose(hid, r.food_id) then
    raise exception 'loose_food';
  end if;
  is_open := coalesce(opened, r.opened_on is not null);
  if days is not null and not is_open then
    raise exception 'not_open';
  end if;

  if quantity is not null then
    perform public.set_stock_quantity(hid, item, quantity, 'adjust');
  end if;
  if opened is false and r.opened_on is not null then
    perform public.close_stock(hid, item);
  elsif opened and r.opened_on is null then
    target := public.open_stock(hid, item);
  end if;
  if days is not null then
    perform public.set_stock_opened_on(hid, target, (now() at time zone 'Europe/Madrid')::date - days);
  end if;

  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'corregir_envase', jsonb_build_object(
    'item_id', item, 'opened_item_id', target, 'quantity', quantity, 'opened', opened, 'days', days));
  return target;
end;
$$;

-- Quita stock: gastado (consume) o tirado (discard). grams nulo = todo; loc nulo = de cualquier sitio. Devuelve los
-- gramos que de verdad han salido. «Hay / no hay»: pasa a «no hay» y, como «No queda nada» en la app, vacía también
-- los envases que le queden (475).
create or replace function public.mcp_remove_stock(
  person uuid, hid uuid, food uuid, grams numeric, reason public.stock_movement_kind, loc public.storage_location
) returns numeric
language plpgsql security definer set search_path = '' as $$
declare
  mode public.food_stock_mode;
  r record;
  remaining numeric := round(grams, 2);
  take numeric;
  removed numeric := 0;
begin
  perform private.mcp_as(person, hid);
  if reason is null or reason not in ('consume', 'discard') or grams <= 0 then
    raise exception 'invalid_stock';
  end if;
  select f.stock_mode into mode from public.foods f where f.id = food and f.household_id = hid;
  if not found then
    raise exception 'invalid_food';
  end if;
  if mode = 'presence' then
    perform public.set_food_presence(hid, food, false, null);
  end if;
  if mode <> 'presence' and reason = 'consume' and grams is not null and loc is null then
    -- Lo mismo que «Usar» en la app: primero lo abierto y el congelador, lo último.
    removed := public.use_food_stock(hid, food, grams);
  else
    for r in
      select s.id, private.stock_quantity(hid, s.id) as qty from public.stock_items s
      where s.household_id = hid and s.food_id = food and (loc is null or s.location = loc)
      order by (s.location = 'freezer'), (s.opened_on is null), s.opened_on, s.created_at, s.id
    loop
      exit when remaining <= 0.005;
      continue when r.qty <= 0;
      take := least(r.qty, coalesce(remaining, r.qty));
      perform public.set_stock_quantity(hid, r.id, r.qty - take, reason);
      removed := removed + take;
      remaining := remaining - take;
    end loop;
  end if;
  if mode <> 'presence' and removed <= 0 then
    raise exception 'nothing_in_stock';
  end if;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'quitar_stock', jsonb_build_object(
    'food_id', food, 'grams', removed, 'reason', reason, 'location', loc));
  return removed;
end;
$$;

revoke execute on function public.mcp_add_prepared(uuid, uuid, uuid, integer, public.storage_location) from public, anon, authenticated;
revoke execute on function public.mcp_remove_dish_stock(uuid, uuid, uuid, integer, public.stock_movement_kind, public.storage_location) from public, anon, authenticated;
revoke execute on function public.mcp_fix_stock(uuid, uuid, uuid, numeric, boolean, integer) from public, anon, authenticated;
grant execute on function public.mcp_add_prepared(uuid, uuid, uuid, integer, public.storage_location) to service_role;
grant execute on function public.mcp_remove_dish_stock(uuid, uuid, uuid, integer, public.stock_movement_kind, public.storage_location) to service_role;
grant execute on function public.mcp_fix_stock(uuid, uuid, uuid, numeric, boolean, integer) to service_role;
