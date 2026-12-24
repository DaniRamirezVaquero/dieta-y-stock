-- Fase 26 (issue 69), resto de la escritura del MCP: cambiar una comida del plan por otra opción de su bloque, añadir
-- y quitar stock a mano, mover stock de sitio y confirmar una comida con otros gramos. Como el resto de `mcp_*`: solo
-- service_role las ejecuta, actúan como la persona del token (private.mcp_as), reutilizan las RPC de la app y auditan.

create function public.mcp_set_plan_choice(
  person uuid, hid uuid, on_date date, which_meal public.meal_type, option_id uuid, for_house boolean,
  leaves_batch boolean default false
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Madrid')::date;
begin
  perform private.mcp_as(person, hid);
  if on_date is null or which_meal is null or for_house is null then
    raise exception 'invalid_choice';
  end if;
  -- Ayer entra: de madrugada el día de la persona aún no ha cambiado.
  if on_date < today - 1 or on_date > today + 27 then
    raise exception 'out_of_range';
  end if;
  -- Como en la app: lo ya registrado no se cambia (de la casa, el registro de cualquiera; de uno, el suyo).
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
      case when leaves_batch
        then jsonb_build_array(jsonb_build_object('plan_date', on_date, 'meal', which_meal))
        else '[]'::jsonb end);
  else
    perform public.set_person_choices(hid, jsonb_build_array(jsonb_build_object(
      'plan_date', on_date, 'meal', which_meal, 'user_id', person, 'option_id', option_id)));
  end if;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'cambiar_comida', jsonb_build_object(
    'date', on_date, 'meal', which_meal, 'option_id', option_id, 'para', case when for_house then 'casa' else 'yo' end));
end;
$$;

-- Alta a mano (no es una compra de la lista). Un alimento «hay / no hay» solo apunta que hay.
create function public.mcp_add_stock(person uuid, hid uuid, food uuid, grams numeric, loc public.storage_location)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  mode public.food_stock_mode;
begin
  perform private.mcp_as(person, hid);
  select f.stock_mode into mode from public.foods f where f.id = food and f.household_id = hid;
  if not found then
    raise exception 'invalid_food';
  end if;
  if mode = 'presence' then
    perform public.set_food_presence(hid, food, true, null);
  else
    perform public.add_stock(hid, jsonb_build_object('kind', 'entry', 'food_id', food, 'quantity', grams, 'location', loc));
  end if;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'anadir_stock', jsonb_build_object('food_id', food, 'grams', grams, 'location', loc));
end;
$$;

-- Quita stock: gastado (consume) o tirado (discard). grams nulo = todo; loc nulo = de cualquier sitio. Devuelve los
-- gramos que de verdad han salido. «Hay / no hay»: pasa a «no hay».
create function public.mcp_remove_stock(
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
  elsif reason = 'consume' and grams is not null and loc is null then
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

-- Mueve de sitio un alimento (grams nulo = todo lo de ese sitio) o un plato preparado (entero). Devuelve lo movido:
-- gramos o raciones.
create function public.mcp_move_stock(
  person uuid, hid uuid, food uuid, dish uuid, from_location public.storage_location,
  to_location public.storage_location, grams numeric
) returns numeric
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  remaining numeric := round(grams, 2);
  take numeric;
  moved numeric := 0;
begin
  perform private.mcp_as(person, hid);
  if (food is null) = (dish is null) or from_location is null or to_location is null or from_location = to_location
    or grams <= 0 or (dish is not null and grams is not null) then
    raise exception 'invalid_stock';
  end if;
  for r in
    select s.id, private.stock_quantity(hid, s.id) as qty from public.stock_items s
    where s.household_id = hid and s.location = from_location
      and (s.food_id = food or s.dish_id = dish)
    order by (s.opened_on is null), s.opened_on, s.created_at, s.id
  loop
    exit when remaining <= 0.005;
    continue when r.qty <= 0;
    take := least(r.qty, coalesce(remaining, r.qty));
    if dish is not null then
      perform public.move_stock(hid, r.id, to_location);
    else
      perform public.move_stock_part(hid, r.id, take, to_location);
    end if;
    moved := moved + take;
    remaining := remaining - take;
  end loop;
  if moved <= 0 then
    raise exception 'nothing_in_stock';
  end if;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'mover_stock', jsonb_build_object(
    'food_id', food, 'dish_id', dish, 'from', from_location, 'to', to_location, 'quantity', moved));
  return moved;
end;
$$;

revoke execute on function public.mcp_set_plan_choice(uuid, uuid, date, public.meal_type, uuid, boolean, boolean) from public, anon, authenticated;
revoke execute on function public.mcp_add_stock(uuid, uuid, uuid, numeric, public.storage_location) from public, anon, authenticated;
revoke execute on function public.mcp_remove_stock(uuid, uuid, uuid, numeric, public.stock_movement_kind, public.storage_location) from public, anon, authenticated;
revoke execute on function public.mcp_move_stock(uuid, uuid, uuid, uuid, public.storage_location, public.storage_location, numeric) from public, anon, authenticated;
grant execute on function public.mcp_set_plan_choice(uuid, uuid, date, public.meal_type, uuid, boolean, boolean) to service_role;
grant execute on function public.mcp_add_stock(uuid, uuid, uuid, numeric, public.storage_location) to service_role;
grant execute on function public.mcp_remove_stock(uuid, uuid, uuid, numeric, public.stock_movement_kind, public.storage_location) to service_role;
grant execute on function public.mcp_move_stock(uuid, uuid, uuid, uuid, public.storage_location, public.storage_location, numeric) to service_role;

-- Confirmar y corregir admiten otros gramos: el registro queda «adjusted», como al cambiarlos en la app.
create or replace function private.mcp_build_meal_people(
  person uuid, hid uuid, estado text, people jsonb, lines jsonb, cooked jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p jsonb;
  who text;
  pid uuid;
  other uuid;
  others int;
  txt text;
  k numeric;
  pr numeric;
  ca numeric;
  fa numeric;
  seen text[] := '{}';
  built jsonb := '[]';
  audit_people jsonb := '[]';
begin
  if estado is null or estado not in ('comida', 'saltada', 'fuera')
    or jsonb_typeof(people) is distinct from 'array' or jsonb_array_length(people) not between 1 and 2
    or jsonb_typeof(coalesce(lines, '[]')) is distinct from 'array' then
    raise exception 'invalid_confirmation';
  end if;
  -- Solo «comida» saca del stock; saltada y fuera no llevan líneas ni tanda.
  if estado <> 'comida' and (jsonb_array_length(coalesce(lines, '[]')) > 0 or cooked is not null) then
    raise exception 'invalid_confirmation';
  end if;

  begin
    for p in select * from jsonb_array_elements(people) loop
      if jsonb_typeof(p) is distinct from 'object' then
        raise exception 'invalid_confirmation';
      end if;
      who := p->>'quien';
      if who is null or who not in ('yo', 'otra') or who = any(seen) then
        raise exception 'invalid_confirmation';
      end if;
      seen := seen || who;

      if who = 'yo' then
        pid := person;
      else
        select count(*), min(m.user_id::text)::uuid into others, other
        from public.household_members m
        where m.household_id = hid and m.user_id <> person;
        if others <> 1 then
          raise exception 'no_other_person';
        end if;
        pid := other;
      end if;

      k := round(nullif(p->>'kcal', '')::numeric, 1);
      pr := round(nullif(p->>'protein', '')::numeric, 1);
      ca := round(nullif(p->>'carbs', '')::numeric, 1);
      fa := round(nullif(p->>'fat', '')::numeric, 1);
      txt := nullif(trim(p->>'texto'), '');

      if estado = 'fuera' then
        if txt is null or char_length(txt) > 500
          or jsonb_typeof(p->'kcal') is distinct from 'number'
          or jsonb_typeof(p->'protein') is distinct from 'number'
          or jsonb_typeof(p->'carbs') is distinct from 'number'
          or jsonb_typeof(p->'fat') is distinct from 'number'
          or k <= 0 or k > 5000 or pr < 0 or pr > 400 or ca < 0 or ca > 700 or fa < 0 or fa > 400 then
          raise exception 'invalid_confirmation';
        end if;
        built := built || jsonb_build_array(jsonb_build_object(
          'user_id', pid, 'status', 'away', 'away_size', 'normal', 'from_pot', false,
          'kcal', k, 'protein', pr, 'carbs', ca, 'fat', fa,
          'estimate_text', txt, 'estimate_source', 'agente'));
      elsif estado = 'saltada' then
        built := built || jsonb_build_array(jsonb_build_object(
          'user_id', pid, 'status', 'skipped', 'from_pot', false,
          'kcal', 0, 'protein', 0, 'carbs', 0, 'fat', 0));
      else
        -- Los cuatro macros juntos o ninguno (sin objetivo no hay macros que apuntar), en rango amplio: son los del
        -- plan, calculados por el mismo motor que la app.
        if (k is null) <> (pr is null) or (k is null) <> (ca is null) or (k is null) <> (fa is null)
          or k < 0 or k > 20000 or pr < 0 or pr > 20000 or ca < 0 or ca > 20000 or fa < 0 or fa > 20000
          or (p ? 'detail' and jsonb_typeof(p->'detail') is distinct from 'object') then
          raise exception 'invalid_confirmation';
        end if;
        built := built || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
          'user_id', pid,
          'status', case when (p->'adjusted') = 'true'::jsonb then 'adjusted' else 'eaten' end,
          'from_pot', coalesce((p->>'from_pot')::boolean, false),
          'kcal', k, 'protein', pr, 'carbs', ca, 'fat', fa,
          'detail', case when jsonb_typeof(p->'detail') = 'object' then p->'detail' end)));
      end if;
      audit_people := audit_people || jsonb_build_array(
        who || case when estado = 'comida' and (p->'adjusted') = 'true'::jsonb then ':ajustada' else '' end);
    end loop;
  exception
    when raise_exception then raise;
    when others then raise exception 'invalid_confirmation';
  end;

  return jsonb_build_object('built', built, 'audit_people', audit_people);
end;
$$;
