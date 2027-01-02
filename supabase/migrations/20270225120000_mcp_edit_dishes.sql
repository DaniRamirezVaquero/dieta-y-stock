-- Issue 474 (2/2): consultar, editar y borrar platos y opciones propias por el MCP. Como en los alimentos
-- (mcp_edit_food): solo service_role, como la persona del token, reutilizando las RPC de la app y con auditoría.

create function private.mcp_dish_version(hid uuid, did uuid) returns text
language sql stable security definer set search_path = '' as $$
  select md5(
    coalesce((select to_jsonb(d)::text from public.dishes d where d.household_id = hid and d.id = did), '')
    || coalesce((select jsonb_agg(to_jsonb(i) - 'id' order by i.position, i.food_id)::text from public.dish_ingredients i
                 where i.household_id = hid and i.dish_id = did), ''));
$$;
revoke execute on function private.mcp_dish_version(uuid, uuid) from public, anon, authenticated;

create function private.mcp_own_option_version(hid uuid, oid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select md5(
    coalesce((select to_jsonb(o)::text from public.own_options o where o.household_id = hid and o.id = oid), '')
    || coalesce((select jsonb_agg(to_jsonb(i) - 'id' order by i.position)::text from public.own_option_items i
                 where i.household_id = hid and i.option_id = oid), ''));
$$;
revoke execute on function private.mcp_own_option_version(uuid, uuid) from public, anon, authenticated;

-- Borrar un plato se lleva sus raciones guardadas y su historial; lo bloquean dietas, opciones propias y tandas.
create function public.mcp_dish_state(person uuid, hid uuid, did uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  dish_name text;
  lose jsonb;
  blockers jsonb;
begin
  if not exists (select 1 from public.household_members m where m.household_id = hid and m.user_id = person) then
    raise exception 'not_member';
  end if;
  select d.name into dish_name from public.dishes d where d.household_id = hid and d.id = did;
  if not found then
    raise exception 'not_found';
  end if;

  select jsonb_build_object(
    'servings', (select coalesce(sum(l.quantity), 0) from public.stock_levels l
      where l.household_id = hid and l.dish_id = did and l.quantity > 0),
    'stock_history', exists (select 1 from public.stock_items s where s.household_id = hid and s.dish_id = did)
  ) into lose;

  select jsonb_build_object(
    'diets', (select coalesce(jsonb_agg(distinct d.name order by d.name), '[]') from public.diet_option_items i
      join public.diet_options o on o.household_id = hid and o.id = i.option_id
      join public.diet_slots s on s.household_id = hid and s.id = o.slot_id
      join public.diets d on d.household_id = hid and d.id = s.diet_id
      -- También las que vienen de una opción propia: una dieta terminada conserva el plato aunque la opción ya no.
      where i.household_id = hid and i.dish_id = did),
    'own_options', (select coalesce(jsonb_agg(distinct o.name order by o.name), '[]') from public.own_option_items i
      join public.own_options o on o.household_id = hid and o.id = i.option_id
      where i.household_id = hid and i.dish_id = did),
    'batches', (select coalesce(jsonb_agg(distinct b.cook_on order by b.cook_on), '[]') from public.cooking_batches b
      where b.household_id = hid and b.dish_id = did)
  ) into blockers;

  return jsonb_build_object(
    'name', dish_name,
    'version', private.mcp_dish_version(hid, did),
    'lose', lose,
    'blockers', blockers,
    'key', md5(did::text || dish_name || lose::text || blockers::text));
end;
$$;

-- Borrar una opción propia la saca de las dietas vigentes y futuras y quita las elecciones futuras que la usan. La
-- bloquea ser la única opción de alguna comida de una dieta viva (las mismas condiciones que delete_own_option).
create function public.mcp_own_option_state(person uuid, hid uuid, oid uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  option_name text;
  today date := (now() at time zone 'Europe/Madrid')::date;
  lose jsonb;
  blockers jsonb;
begin
  if not exists (select 1 from public.household_members m where m.household_id = hid and m.user_id = person) then
    raise exception 'not_member';
  end if;
  select o.name into option_name from public.own_options o where o.household_id = hid and o.id = oid;
  if not found then
    raise exception 'not_found';
  end if;

  select jsonb_build_object(
    'diets', (select coalesce(jsonb_agg(distinct d.name order by d.name), '[]') from public.diet_options o
      join public.diet_slots s on s.household_id = hid and s.id = o.slot_id
      join public.diets d on d.household_id = hid and d.id = s.diet_id
      where o.household_id = hid and o.own_option_id = oid and private.diet_is_live(hid, d.id)),
    'future_choices',
      (select count(*) from public.plan_choices c join public.diet_options o on o.household_id = hid and o.id = c.option_id
        where c.household_id = hid and o.own_option_id = oid and c.plan_date > today)
      + (select count(*) from public.plan_person_choices c
        join public.diet_options o on o.household_id = hid and o.id = c.option_id
        where c.household_id = hid and o.own_option_id = oid and c.plan_date > today)
  ) into lose;

  select jsonb_build_object('only_option_in', coalesce(jsonb_agg(distinct d.name order by d.name), '[]'))
  into blockers
  from public.diet_options o
  join public.diet_slots s on s.household_id = hid and s.id = o.slot_id
  join public.diets d on d.household_id = hid and d.id = s.diet_id
  where o.household_id = hid and o.own_option_id = oid and private.diet_is_live(hid, d.id)
    and not exists (
      select 1 from public.diet_options other
      where other.household_id = hid and other.slot_id = o.slot_id and other.own_option_id is distinct from oid
        and not (other.is_own and other.own_option_id is null));

  return jsonb_build_object(
    'name', option_name,
    'version', private.mcp_own_option_version(hid, oid),
    'lose', lose,
    'blockers', blockers,
    'key', md5(oid::text || option_name || lose::text || blockers::text));
end;
$$;

create function public.mcp_edit_dish(
  person uuid, hid uuid, did uuid, expected_version text, dish jsonb, ingredients jsonb, detail jsonb default '{}'
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  before_name text;
  existing record;
begin
  perform private.mcp_as(person, hid);
  perform pg_advisory_xact_lock(hashtextextended(hid::text || ':mcp_create_dish', 0));
  select d.name into before_name from public.dishes d where d.household_id = hid and d.id = did for update;
  if not found then
    raise exception 'not_found';
  end if;
  if expected_version is distinct from private.mcp_dish_version(hid, did) then
    return jsonb_build_object('updated', false, 'changed', true);
  end if;
  if jsonb_typeof(dish) is distinct from 'object' or (dish->>'id')::uuid is distinct from did
    or nullif(trim(dish->>'name'), '') is null or jsonb_typeof(ingredients) is distinct from 'array'
    or jsonb_array_length(ingredients) = 0 then
    raise exception 'invalid_dish';
  end if;
  if private.own_name_key(dish->>'name') <> private.own_name_key(before_name) then
    select d.id, d.name into existing from public.dishes d
    where d.household_id = hid and d.id <> did and private.own_name_key(d.name) = private.own_name_key(dish->>'name')
    order by d.created_at limit 1;
    if found then
      return jsonb_build_object('updated', false, 'duplicate', true, 'name', existing.name);
    end if;
  end if;
  if exists (
    select 1 from jsonb_array_elements(ingredients) i
    where jsonb_typeof(i) is distinct from 'object'
      or not exists (select 1 from public.foods f
                     where f.household_id = hid and f.id = nullif(i->>'food_id', '')::uuid)
      or (nullif(i->>'unit_id', '') is not null and not exists (
            select 1 from public.food_units u
            where u.food_id = (i->>'food_id')::uuid and u.id = (i->>'unit_id')::uuid))
  ) or (select count(distinct i->>'food_id') from jsonb_array_elements(ingredients) i)
       <> jsonb_array_length(ingredients) then
    raise exception 'invalid_ingredient';
  end if;

  perform public.save_dish(hid, dish, ingredients);
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'editar_plato', jsonb_build_object('dish_id', did, 'name', before_name)
    || coalesce(mcp_edit_dish.detail, '{}'::jsonb));
  return jsonb_build_object('updated', true);
end;
$$;

create function public.mcp_delete_dish(person uuid, hid uuid, did uuid, state_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  state jsonb;
begin
  perform private.mcp_as(person, hid);
  perform 1 from public.dishes d where d.household_id = hid and d.id = did for update;
  if not found then
    raise exception 'not_found';
  end if;
  perform 1 from public.stock_items s where s.household_id = hid and s.dish_id = did for update;
  state := public.mcp_dish_state(person, hid, did);
  if state_key is distinct from state->>'key' then
    return jsonb_build_object('deleted', false, 'changed', true, 'state', state);
  end if;
  if exists (select 1 from jsonb_each(state->'blockers') b where b.value <> '[]'::jsonb) then
    return jsonb_build_object('deleted', false, 'blocked', true, 'state', state);
  end if;
  delete from public.dishes d where d.household_id = hid and d.id = did;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'borrar_plato', jsonb_build_object('dish_id', did, 'name', state->>'name', 'lost', state->'lose'));
  return jsonb_build_object('deleted', true);
end;
$$;

-- Editar una opción propia: la comida no cambia. En almuerzo y cena, como en el formulario, no entran alimentos
-- sueltos nuevos y siguen haciendo falta proteína e hidrato principales. `light_dinner` nulo = como estaba.
create function public.mcp_edit_own_option(
  person uuid, hid uuid, oid uuid, expected_version text, name text, description text, items jsonb,
  light_dinner boolean default null, detail jsonb default '{}'
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  current_row public.own_options%rowtype;
  existing record;
begin
  perform private.mcp_as(person, hid);
  perform pg_advisory_xact_lock(hashtextextended(hid::text || ':mcp_create_own_option', 0));
  select * into current_row from public.own_options o where o.household_id = hid and o.id = oid for update;
  if not found then
    raise exception 'not_found';
  end if;
  if expected_version is distinct from private.mcp_own_option_version(hid, oid) then
    return jsonb_build_object('updated', false, 'changed', true);
  end if;
  if nullif(trim(name), '') is null or jsonb_typeof(items) is distinct from 'array'
    or (coalesce(light_dinner, false) and current_row.meal <> 'dinner')
    or exists (select 1 from jsonb_array_elements(items) i where jsonb_typeof(i) is distinct from 'object') then
    raise exception 'invalid_option';
  end if;
  select o.id, o.name into existing from public.own_options o
  where o.household_id = hid and o.meal = current_row.meal and o.id <> oid
    and o.name_key = private.own_name_key(mcp_edit_own_option.name)
  limit 1;
  if found then
    return jsonb_build_object('updated', false, 'duplicate', true, 'name', existing.name);
  end if;

  if current_row.meal in ('lunch', 'dinner') then
    if exists (
        select 1 from jsonb_array_elements(items) i
        where nullif(i->>'food_id', '') is not null and not exists (
          select 1 from public.own_option_items old
          where old.household_id = hid and old.option_id = oid and old.food_id = (i->>'food_id')::uuid))
      or not exists (
        select 1 from jsonb_array_elements(items) i
        join public.dish_ingredients di on di.household_id = hid
          and di.dish_id = nullif(i->>'dish_id', '')::uuid and di.role = 'main_protein')
      or not exists (
        select 1 from jsonb_array_elements(items) i
        join public.dish_ingredients di on di.household_id = hid
          and di.dish_id = nullif(i->>'dish_id', '')::uuid and di.role = 'main_carb') then
      raise exception 'invalid_option';
    end if;
  end if;

  perform public.update_own_option(hid, oid, trim(name), coalesce(description, ''), items);
  if light_dinner is not null then
    update public.own_options o set light_dinner = mcp_edit_own_option.light_dinner
    where o.household_id = hid and o.id = oid;
  end if;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'editar_opcion_propia', jsonb_build_object('own_option_id', oid, 'name', current_row.name)
    || coalesce(mcp_edit_own_option.detail, '{}'::jsonb));
  return jsonb_build_object('updated', true);
end;
$$;

create function public.mcp_delete_own_option(person uuid, hid uuid, oid uuid, state_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  state jsonb;
begin
  perform private.mcp_as(person, hid);
  perform 1 from public.own_options o where o.household_id = hid and o.id = oid for update;
  if not found then
    raise exception 'not_found';
  end if;
  state := public.mcp_own_option_state(person, hid, oid);
  if state_key is distinct from state->>'key' then
    return jsonb_build_object('deleted', false, 'changed', true, 'state', state);
  end if;
  if exists (select 1 from jsonb_each(state->'blockers') b where b.value <> '[]'::jsonb) then
    return jsonb_build_object('deleted', false, 'blocked', true, 'state', state);
  end if;
  perform public.delete_own_option(hid, oid);
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'borrar_opcion_propia',
    jsonb_build_object('own_option_id', oid, 'name', state->>'name', 'lost', state->'lose'));
  return jsonb_build_object('deleted', true);
end;
$$;

revoke execute on function public.mcp_dish_state(uuid, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.mcp_own_option_state(uuid, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.mcp_edit_dish(uuid, uuid, uuid, text, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
revoke execute on function public.mcp_delete_dish(uuid, uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.mcp_edit_own_option(uuid, uuid, uuid, text, text, text, jsonb, boolean, jsonb)
  from public, anon, authenticated;
revoke execute on function public.mcp_delete_own_option(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.mcp_dish_state(uuid, uuid, uuid) to service_role;
grant execute on function public.mcp_own_option_state(uuid, uuid, uuid) to service_role;
grant execute on function public.mcp_edit_dish(uuid, uuid, uuid, text, jsonb, jsonb, jsonb) to service_role;
grant execute on function public.mcp_delete_dish(uuid, uuid, uuid, text) to service_role;
grant execute on function public.mcp_edit_own_option(uuid, uuid, uuid, text, text, text, jsonb, boolean, jsonb)
  to service_role;
grant execute on function public.mcp_delete_own_option(uuid, uuid, uuid, text) to service_role;
