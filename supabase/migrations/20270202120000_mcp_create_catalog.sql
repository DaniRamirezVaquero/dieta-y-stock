-- Issue 285: crear alimentos, platos y opciones propias por el MCP y asignarlas al plan. Como el resto de `mcp_*`:
-- solo service_role las ejecuta, actúan como la persona del token (private.mcp_as), reutilizan las RPC de la app
-- (save_food, save_dish, create_own_option, save_plan/set_person_choices) y auditan en mcp_audit.
-- Idempotencia: buscar antes por nombre normalizado (private.own_name_key, la misma normalización que las opciones
-- propias) bajo un bloqueo de transacción por casa y tipo, así reintentar tras un timeout devuelve lo ya creado en
-- vez de duplicarlo. No se crea ninguna tabla ni índice nuevo: la casa puede tener nombres que solo difieren en
-- tildes creados desde la app y un índice único nuevo podría no poder crearse en producción.

-- La búsqueda de Mercadona del MCP va con la clave de la función: necesita poder ejecutar la RPC de lectura.
grant execute on function public.search_mercadona_products(text, int) to service_role;

-- Crear un alimento de catálogo. Devuelve {created, id, name} o, sin escribir nada, {created: false, duplicate: true,
-- id, name} si ya hay uno con ese nombre normalizado, o {created: false, product_linked: true, ...} si el producto de
-- Mercadona ya es el preferido de otro alimento y no se ha dicho expresamente que se vincule también.
create function public.mcp_create_food(
  person uuid, hid uuid, food jsonb, units jsonb, allow_linked boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  existing record;
  linked record;
  product_id text := nullif(trim(food->>'mercadona_product_id'), '');
  fid uuid;
begin
  perform private.mcp_as(person, hid);
  if jsonb_typeof(food) is distinct from 'object' or nullif(trim(food->>'name'), '') is null
    or food->>'id' is not null or jsonb_typeof(coalesce(units, '[]')) is distinct from 'array' then
    raise exception 'invalid_food';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(hid::text || ':mcp_create_food', 0));

  select f.id, f.name into existing from public.foods f
  where f.household_id = hid and private.own_name_key(f.name) = private.own_name_key(food->>'name')
  order by f.created_at limit 1;
  if found then
    return jsonb_build_object('created', false, 'duplicate', true, 'id', existing.id, 'name', existing.name);
  end if;

  if product_id is not null then
    if not exists (select 1 from public.mercadona_products p where p.id = product_id and p.published) then
      raise exception 'product_not_found';
    end if;
    select f.id, f.name into linked from public.foods f
    where f.household_id = hid and f.mercadona_product_id = product_id
    order by f.created_at limit 1;
    if found and not coalesce(allow_linked, false) then
      return jsonb_build_object('created', false, 'product_linked', true,
        'linked_food_id', linked.id, 'linked_food_name', linked.name, 'product_id', product_id);
    end if;
  end if;

  fid := public.save_food(hid, food, coalesce(units, '[]'::jsonb));
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'crear_alimento', jsonb_build_object(
    'food_id', fid, 'name', trim(food->>'name'), 'mercadona_product_id', product_id));
  return jsonb_build_object('created', true, 'id', fid, 'name', trim(food->>'name'));
end;
$$;

-- Crear un plato de biblioteca. Los ingredientes ya existen en el catálogo (si falta uno se crea antes, con su propia
-- confirmación): aquí se comprueba que son de la casa y que la unidad es de ese alimento.
create function public.mcp_create_dish(person uuid, hid uuid, dish jsonb, ingredients jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  existing record;
  did uuid;
begin
  perform private.mcp_as(person, hid);
  if jsonb_typeof(dish) is distinct from 'object' or nullif(trim(dish->>'name'), '') is null
    or dish->>'id' is not null or jsonb_typeof(ingredients) is distinct from 'array'
    or jsonb_array_length(ingredients) = 0 then
    raise exception 'invalid_dish';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(hid::text || ':mcp_create_dish', 0));

  select d.id, d.name into existing from public.dishes d
  where d.household_id = hid and private.own_name_key(d.name) = private.own_name_key(dish->>'name')
  order by d.created_at limit 1;
  if found then
    return jsonb_build_object('created', false, 'duplicate', true, 'id', existing.id, 'name', existing.name);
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

  did := public.save_dish(hid, dish, ingredients);
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'crear_plato', jsonb_build_object(
    'dish_id', did, 'name', trim(dish->>'name'),
    'food_ids', (select jsonb_agg(i->>'food_id') from jsonb_array_elements(ingredients) i)));
  return jsonb_build_object('created', true, 'id', did, 'name', trim(dish->>'name'));
end;
$$;

-- Crear una opción propia de la casa (se materializa en las dietas vivas, como desde la app). Reglas del formulario
-- que SQL no exigía y el MCP sí: en almuerzo y cena, proteína e hidrato principales entre sus platos y ningún
-- alimento suelto nuevo; todo alimento suelto lleva cantidad explícita por ración (sin papel calculado).
create function public.mcp_create_own_option(
  person uuid, hid uuid, for_meal public.meal_type, name text, description text, items jsonb,
  light_dinner boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  existing record;
  created jsonb;
  row_ref uuid;
begin
  perform private.mcp_as(person, hid);
  if for_meal is null or nullif(trim(name), '') is null
    or jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items) not between 1 and 12
    or (coalesce(light_dinner, false) and for_meal <> 'dinner') then
    raise exception 'invalid_option';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(hid::text || ':mcp_create_own_option', 0));

  select o.id, o.name into existing from public.own_options o
  where o.household_id = hid and o.meal = for_meal and o.name_key = private.own_name_key(mcp_create_own_option.name)
  limit 1;
  if found then
    return jsonb_build_object('created', false, 'duplicate', true, 'id', existing.id, 'name', existing.name);
  end if;

  if exists (
    select 1 from jsonb_array_elements(items) i
    where jsonb_typeof(i) is distinct from 'object'
      or nullif(i->>'main_role', '') is not null
      or (nullif(i->>'food_id', '') is not null and nullif(i->>'amount', '') is null)
  ) then
    raise exception 'invalid_option';
  end if;

  if for_meal in ('lunch', 'dinner') then
    if exists (select 1 from jsonb_array_elements(items) i where nullif(i->>'food_id', '') is not null)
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

  created := public.create_own_option(hid, for_meal, trim(name), coalesce(description, ''), items);
  if coalesce(light_dinner, false) then
    update public.own_options o set light_dinner = true
    where o.household_id = hid and o.id = (created->>'id')::uuid;
  end if;
  -- Sin slot, create_own_option devuelve option_id nulo aunque materialice filas en las dietas vivas:
  -- la auditoría (y la respuesta) llevan una de esas filas, o nulo si no hay dieta viva donde ponerla.
  select o.id into row_ref from public.diet_options o
  where o.household_id = hid and o.own_option_id = (created->>'id')::uuid
  order by o.id limit 1;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'crear_opcion_propia', jsonb_build_object(
    'own_option_id', created->>'id', 'meal', for_meal, 'name', trim(name), 'option_id', row_ref));
  return jsonb_build_object('created', true, 'id', created->>'id', 'name', trim(name),
    'option_id', row_ref);
end;
$$;

-- El cuerpo compartido de cambiar_comida y asignar_opcion_propia: mismas reglas de plazo y de comida confirmada.
create function private.mcp_apply_plan_choice(
  person uuid, hid uuid, on_date date, which_meal public.meal_type, option_id uuid, for_house boolean,
  leaves_batch boolean, tool text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Madrid')::date;
begin
  perform private.mcp_as(person, hid);
  -- option_id nulo vale en cambiar_comida: es volver a la opción del turno.
  if on_date is null or which_meal is null or for_house is null then
    raise exception 'invalid_choice';
  end if;
  -- Ayer entra: de madrugada el día de la persona aún no ha cambiado.
  if on_date < today - 1 or on_date > today + 27 then
    raise exception 'out_of_range';
  end if;
  if exists (
    select 1 from public.meal_logs l
    where l.household_id = hid and l.plan_date = on_date and l.meal = which_meal
      and (for_house or l.user_id = person)
  ) then
    raise exception 'already_confirmed';
  end if;
  if for_house then
    perform public.save_plan(hid,
      jsonb_build_array(jsonb_build_object('plan_date', on_date, 'meal', which_meal, 'option_id', option_id)),
      case when coalesce(leaves_batch, false)
        then jsonb_build_array(jsonb_build_object('plan_date', on_date, 'meal', which_meal))
        else '[]'::jsonb end);
  else
    perform public.set_person_choices(hid, jsonb_build_array(jsonb_build_object(
      'plan_date', on_date, 'meal', which_meal, 'user_id', person, 'option_id', option_id)));
  end if;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, tool, jsonb_build_object(
    'date', on_date, 'meal', which_meal, 'option_id', option_id, 'para', case when for_house then 'casa' else 'yo' end));
end;
$$;
revoke execute on function private.mcp_apply_plan_choice(uuid, uuid, date, public.meal_type, uuid, boolean, boolean, text)
  from public, anon, authenticated;

create or replace function public.mcp_set_plan_choice(
  person uuid, hid uuid, on_date date, which_meal public.meal_type, option_id uuid, for_house boolean,
  leaves_batch boolean default false
) returns void
language sql security definer set search_path = '' as $$
  select private.mcp_apply_plan_choice(person, hid, on_date, which_meal, option_id, for_house, leaves_batch,
    'cambiar_comida');
$$;

-- Asignar una opción propia a una comida: la fila de la dieta tiene que venir de una opción propia de esa comida.
-- No mueve stock ni descongela: solo plan (macros, reservas y compra se recalculan al leer, como en la app).
create function public.mcp_assign_own_option(
  person uuid, hid uuid, on_date date, which_meal public.meal_type, option_id uuid, for_house boolean,
  leaves_batch boolean default false
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.mcp_as(person, hid);
  if not exists (
    select 1 from public.diet_options o
    join public.diet_slots s on s.household_id = hid and s.id = o.slot_id and s.meal = which_meal
    where o.household_id = hid and o.id = option_id and o.own_option_id is not null
  ) then
    raise exception 'invalid_choice';
  end if;
  perform private.mcp_apply_plan_choice(person, hid, on_date, which_meal, option_id, for_house, leaves_batch,
    'asignar_opcion_propia');
end;
$$;

revoke execute on function public.mcp_create_food(uuid, uuid, jsonb, jsonb, boolean) from public, anon, authenticated;
revoke execute on function public.mcp_create_dish(uuid, uuid, jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.mcp_create_own_option(uuid, uuid, public.meal_type, text, text, jsonb, boolean)
  from public, anon, authenticated;
revoke execute on function public.mcp_assign_own_option(uuid, uuid, date, public.meal_type, uuid, boolean, boolean)
  from public, anon, authenticated;
grant execute on function public.mcp_create_food(uuid, uuid, jsonb, jsonb, boolean) to service_role;
grant execute on function public.mcp_create_dish(uuid, uuid, jsonb, jsonb) to service_role;
grant execute on function public.mcp_create_own_option(uuid, uuid, public.meal_type, text, text, jsonb, boolean)
  to service_role;
grant execute on function public.mcp_assign_own_option(uuid, uuid, date, public.meal_type, uuid, boolean, boolean)
  to service_role;
