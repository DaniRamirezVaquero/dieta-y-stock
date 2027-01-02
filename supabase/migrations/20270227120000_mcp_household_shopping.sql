-- MCP: productos de casa y ajustes de la compra (issue 475, B y C). Como el resto de `mcp_*`: solo service_role,
-- actúan como la persona del token, reutilizan las RPC de la app (y, donde la app escribe en la tabla, hacen lo mismo)
-- y auditan sin texto libre.

create function public.mcp_household_item(
  person uuid, hid uuid, action text, food uuid, item_name text, unit text, store text, product text, qty numeric
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  target uuid := food;
begin
  perform private.mcp_as(person, hid);
  if action = 'crear' then
    target := public.create_household_item(hid, item_name, unit, store, product, qty);
  else
    if not exists (select 1 from public.foods f where f.id = food and f.household_id = hid and f.is_household) then
      raise exception 'invalid_item';
    end if;
    if action = 'pedir' then
      if qty is not null then
        perform public.set_household_quantity(hid, food, qty);
      end if;
      perform public.set_food_presence(hid, food, false, null);
    elsif action = 'cantidad' then
      -- Nulo = sin cantidad recordada.
      perform public.set_household_quantity(hid, food, qty);
    elsif action = 'borrar' then
      delete from public.foods f where f.id = food and f.household_id = hid and f.is_household;
    else
      raise exception 'invalid_item';
    end if;
  end if;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'producto_de_casa', jsonb_build_object('action', action, 'food_id', target, 'qty', qty));
  return target;
end;
$$;

-- «Quitar lo añadido», «Esta vez no» (y deshacerlo) y el equivalente de casa. Devuelve cuántas filas ha tocado.
create function public.mcp_adjust_shopping(
  person uuid, hid uuid, action text, food uuid, week date, use_food uuid, grams numeric
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  touched integer := 0;
begin
  perform private.mcp_as(person, hid);
  if not exists (select 1 from public.foods f where f.id = food and f.household_id = hid) then
    raise exception 'invalid_food';
  end if;
  if action = 'quitar_extra' then
    if week is null then
      raise exception 'invalid_item';
    end if;
    delete from public.shopping_extras e where e.household_id = hid and e.food_id = food and e.list_week <= week;
    get diagnostics touched = row_count;
  elsif action = 'esta_vez_no' then
    insert into public.shopping_skips (household_id, food_id, list_week, created_by)
    values (hid, food, week, person)
    on conflict do nothing;
    get diagnostics touched = row_count;
  elsif action = 'volver_a_pedir' then
    delete from public.shopping_skips s where s.household_id = hid and s.food_id = food and s.list_week = week;
    get diagnostics touched = row_count;
  elsif action in ('usar_equivalente', 'no_usar_equivalente') then
    if use_food is null or use_food = food or grams is null or grams < 0
      or not exists (select 1 from public.foods f where f.id = use_food and f.household_id = hid) then
      raise exception 'invalid_item';
    end if;
    perform public.set_food_swap(hid, food, use_food, action = 'usar_equivalente', grams);
    touched := 1;
  else
    raise exception 'invalid_item';
  end if;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'ajustar_compra', jsonb_build_object('action', action, 'food_id', food, 'week', week));
  return touched;
end;
$$;

-- Margen de la compra de la casa. Devuelve el de antes.
create function public.mcp_set_margin(person uuid, hid uuid, pct integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  before integer;
begin
  perform private.mcp_as(person, hid);
  select h.shopping_margin_pct into before from public.households h where h.id = hid;
  perform public.set_shopping_margin(hid, pct);
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'margen_compra', jsonb_build_object('before', before, 'after', pct));
  return before;
end;
$$;

revoke execute on function public.mcp_household_item(uuid, uuid, text, uuid, text, text, text, text, numeric) from public, anon, authenticated;
revoke execute on function public.mcp_adjust_shopping(uuid, uuid, text, uuid, date, uuid, numeric) from public, anon, authenticated;
revoke execute on function public.mcp_set_margin(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.mcp_household_item(uuid, uuid, text, uuid, text, text, text, text, numeric) to service_role;
grant execute on function public.mcp_adjust_shopping(uuid, uuid, text, uuid, date, uuid, numeric) to service_role;
grant execute on function public.mcp_set_margin(uuid, uuid, integer) to service_role;
