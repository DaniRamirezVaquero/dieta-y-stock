-- Issue 474 (1/2): consultar, editar y borrar alimentos por el MCP. Como el resto de `mcp_*`: solo service_role las
-- ejecuta, actúan como la persona del token, reutilizan las RPC de la app y auditan en mcp_audit.

-- Huella de la ficha (fila, unidades y productos): lo que la herramienta leyó frente a lo que hay al escribir.
create function private.mcp_food_version(hid uuid, fid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select md5(
    coalesce((select to_jsonb(f)::text from public.foods f where f.household_id = hid and f.id = fid), '')
    || coalesce((select jsonb_agg(to_jsonb(u) order by u.id)::text from public.food_units u
                 where u.household_id = hid and u.food_id = fid), '')
    || coalesce((select jsonb_agg(p.product_id order by p.product_id)::text from public.food_products p
                 where p.household_id = hid and p.food_id = fid), ''));
$$;
revoke execute on function private.mcp_food_version(uuid, uuid) from public, anon, authenticated;

-- Qué se pierde y qué bloquea borrar un alimento, con una clave de ese estado. Es `stable` para poder pedirse por GET.
-- De la otra persona solo se dice que alguien de la casa lo tiene en sus ajustes: ni cuál ni cuáles.
create function public.mcp_food_state(person uuid, hid uuid, fid uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  food_name text;
  lose jsonb;
  blockers jsonb;
begin
  if not exists (select 1 from public.household_members m where m.household_id = hid and m.user_id = person) then
    raise exception 'not_member';
  end if;
  select f.name into food_name from public.foods f where f.household_id = hid and f.id = fid and not f.is_household;
  if not found then
    raise exception 'not_found';
  end if;

  select jsonb_build_object(
    'stock_packs', (select count(*) from public.stock_levels l
      where l.household_id = hid and l.food_id = fid and l.quantity > 0),
    'stock_grams', (select coalesce(sum(l.quantity), 0) from public.stock_levels l
      where l.household_id = hid and l.food_id = fid and l.quantity > 0),
    'stock_history', exists (select 1 from public.stock_items s where s.household_id = hid and s.food_id = fid),
    'shopping_extras', (select count(*) from public.shopping_extras e where e.household_id = hid and e.food_id = fid),
    'meal_additions', (select count(*) from public.meal_additions a where a.household_id = hid and a.food_id = fid),
    'receipt_aliases', (select count(*) from public.receipt_aliases r where r.household_id = hid and r.food_id = fid),
    'own_exclusion', exists (select 1 from public.food_exclusions x
      where x.household_id = hid and x.food_id = fid and x.user_id = person),
    'own_shake', exists (select 1 from public.person_profiles p
      where p.household_id = hid and p.shake_food_id = fid and p.user_id = person),
    'other_settings', exists (select 1 from public.food_exclusions x
        where x.household_id = hid and x.food_id = fid and x.user_id <> person)
      or exists (select 1 from public.person_profiles p
        where p.household_id = hid and p.shake_food_id = fid and p.user_id <> person)
  ) into lose;

  select jsonb_build_object(
    'dishes', (select coalesce(jsonb_agg(distinct d.name order by d.name), '[]') from public.dish_ingredients i
      join public.dishes d on d.household_id = hid and d.id = i.dish_id
      where i.household_id = hid and i.food_id = fid),
    -- Las filas que materializa una opción propia se dicen en own_options.
    'diets', (select coalesce(jsonb_agg(distinct d.name order by d.name), '[]') from public.diet_option_items i
      join public.diet_options o on o.household_id = hid and o.id = i.option_id
      join public.diet_slots s on s.household_id = hid and s.id = o.slot_id
      join public.diets d on d.household_id = hid and d.id = s.diet_id
      where i.household_id = hid and i.food_id = fid and o.own_option_id is null),
    'own_options', (select coalesce(jsonb_agg(distinct o.name order by o.name), '[]') from public.own_option_items i
      join public.own_options o on o.household_id = hid and o.id = i.option_id
      where i.household_id = hid and i.food_id = fid),
    'breakfast', (select coalesce(jsonb_agg(d.name order by d.name), '[]') from public.diets d
      where d.household_id = hid and (d.breakfast_coffee_food_id = fid or d.breakfast_milk_food_id = fid)),
    'own_extras', (select coalesce(jsonb_agg(distinct e.plan_date order by e.plan_date), '[]')
      from public.extra_meal_items i
      join public.extra_meals e on e.household_id = hid and e.id = i.extra_meal_id
      where i.household_id = hid and i.food_id = fid and i.user_id = person),
    'other_extras', exists (select 1 from public.extra_meal_items i
      where i.household_id = hid and i.food_id = fid and i.user_id <> person),
    'own_substitute_for', (select coalesce(jsonb_agg(f.name order by f.name), '[]') from public.food_exclusions x
      join public.foods f on f.household_id = hid and f.id = x.food_id
      where x.household_id = hid and x.substitute_food_id = fid and x.user_id = person),
    'other_substitute', exists (select 1 from public.food_exclusions x
      where x.household_id = hid and x.substitute_food_id = fid and x.user_id <> person)
  ) into blockers;

  return jsonb_build_object(
    'name', food_name,
    'version', private.mcp_food_version(hid, fid),
    'lose', lose,
    'blockers', blockers,
    'key', md5(food_name || lose::text || blockers::text));
end;
$$;

-- Editar la ficha, sus productos, sus equivalentes y la presencia: todo o nada. `food` nulo = la ficha no cambia.
create function public.mcp_edit_food(
  person uuid, hid uuid, fid uuid, expected_version text, food jsonb default null, units jsonb default null,
  add_products text[] default '{}', remove_products text[] default '{}', join_food uuid default null,
  leave_group boolean default false, allow_linked boolean default false, detail jsonb default '{}'
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  before public.foods%rowtype;
  existing record;
  linked record;
  new_product text := nullif(trim(food->>'mercadona_product_id'), '');
begin
  perform private.mcp_as(person, hid);
  -- El mismo bloqueo que al crear: dos nombres iguales no entran a la vez.
  perform pg_advisory_xact_lock(hashtextextended(hid::text || ':mcp_create_food', 0));
  select * into before from public.foods f where f.household_id = hid and f.id = fid and not f.is_household for update;
  if not found then
    raise exception 'not_found';
  end if;
  if expected_version is distinct from private.mcp_food_version(hid, fid) then
    return jsonb_build_object('updated', false, 'changed', true);
  end if;

  if food is not null then
    if jsonb_typeof(food) is distinct from 'object' or (food->>'id')::uuid is distinct from fid
      or nullif(trim(food->>'name'), '') is null or jsonb_typeof(units) is distinct from 'array' then
      raise exception 'invalid_food';
    end if;
    if private.own_name_key(food->>'name') <> private.own_name_key(before.name) then
      select f.id, f.name into existing from public.foods f
      where f.household_id = hid and f.id <> fid and private.own_name_key(f.name) = private.own_name_key(food->>'name')
      order by f.created_at limit 1;
      if found then
        return jsonb_build_object('updated', false, 'duplicate', true, 'name', existing.name);
      end if;
    end if;
    if new_product is not null and new_product is distinct from before.mercadona_product_id then
      if not exists (select 1 from public.mercadona_products p where p.id = new_product and p.published) then
        raise exception 'product_not_found';
      end if;
      select f.id, f.name into linked from public.foods f
      where f.household_id = hid and f.id <> fid and f.mercadona_product_id = new_product
      order by f.created_at limit 1;
      if found and not coalesce(allow_linked, false) then
        return jsonb_build_object('updated', false, 'product_linked', true, 'linked_food_name', linked.name);
      end if;
      -- El que pasa a ser el preferido deja de estar entre los que «también sirven».
      delete from public.food_products p where p.household_id = hid and p.food_id = fid and p.product_id = new_product;
    end if;
    perform public.save_food(hid, food, units);
    -- Como markPresentIfStocked: pasar a «hay / no hay» con envases en casa deja apuntado que hay.
    if before.stock_mode <> 'presence'
      and (select f.stock_mode from public.foods f where f.id = fid) = 'presence'
      and exists (select 1 from public.stock_levels l
                  where l.household_id = hid and l.food_id = fid and l.quantity > 0) then
      perform public.set_food_presence(hid, fid, true);
    end if;
  end if;

  delete from public.food_products p
  where p.household_id = hid and p.food_id = fid and p.product_id = any (coalesce(remove_products, '{}'));
  if coalesce(array_length(add_products, 1), 0) > 0 then
    if exists (select 1 from unnest(add_products) a
               where not exists (select 1 from public.mercadona_products p where p.id = a and p.published)) then
      raise exception 'product_not_found';
    end if;
    insert into public.food_products (household_id, food_id, product_id)
    select hid, fid, a from unnest(add_products) a
    on conflict do nothing;
  end if;

  if coalesce(leave_group, false) then
    perform public.leave_food_group(hid, fid);
  elsif join_food is not null then
    if not exists (select 1 from public.foods f where f.household_id = hid and f.id = join_food and not f.is_household) then
      raise exception 'not_found';
    end if;
    perform public.join_food_group(hid, fid, join_food);
  end if;

  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'editar_alimento', jsonb_build_object('food_id', fid, 'name', before.name)
    || coalesce(mcp_edit_food.detail, '{}'::jsonb));
  return jsonb_build_object('updated', true);
end;
$$;

-- Borrar: solo si la clave sigue siendo la del estado enseñado y nada lo bloquea.
create function public.mcp_delete_food(person uuid, hid uuid, fid uuid, state_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  state jsonb;
begin
  perform private.mcp_as(person, hid);
  -- Con la fila y sus envases bloqueados no entran referencias ni movimientos nuevos hasta el final.
  perform 1 from public.foods f where f.household_id = hid and f.id = fid and not f.is_household for update;
  if not found then
    raise exception 'not_found';
  end if;
  perform 1 from public.stock_items s where s.household_id = hid and s.food_id = fid for update;
  state := public.mcp_food_state(person, hid, fid);
  if state_key is distinct from state->>'key' then
    return jsonb_build_object('deleted', false, 'changed', true, 'state', state);
  end if;
  if exists (select 1 from jsonb_each(state->'blockers') b
             where b.value not in ('[]'::jsonb, 'false'::jsonb)) then
    return jsonb_build_object('deleted', false, 'blocked', true, 'state', state);
  end if;
  delete from public.foods f where f.household_id = hid and f.id = fid;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'borrar_alimento', jsonb_build_object('food_id', fid, 'name', state->>'name', 'lost', state->'lose'));
  return jsonb_build_object('deleted', true);
end;
$$;

revoke execute on function public.mcp_food_state(uuid, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.mcp_edit_food(uuid, uuid, uuid, text, jsonb, jsonb, text[], text[], uuid, boolean, boolean, jsonb)
  from public, anon, authenticated;
revoke execute on function public.mcp_delete_food(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.mcp_food_state(uuid, uuid, uuid) to service_role;
grant execute on function public.mcp_edit_food(uuid, uuid, uuid, text, jsonb, jsonb, text[], text[], uuid, boolean, boolean, jsonb)
  to service_role;
grant execute on function public.mcp_delete_food(uuid, uuid, uuid, text) to service_role;
