-- Fase 20: «Comí en casa, pero otra cosa». Estado nuevo `other`: lo comido no es la opción del plan, sino platos,
-- sobras o alimentos de casa que el cliente manda como líneas (mismo orden de salida que `eaten`). Los macros reales
-- los calcula el cliente y llegan en el log. `confirm_meal` solo cambia en que `other` también cuenta como «come»
-- (se compara como texto: el valor nuevo del enum no se puede usar en la transacción que lo añade). `resolve_meals`
-- no admite `other` porque gasta stock.
alter type public.meal_status add value if not exists 'other';

-- Confirma una comida. people: [{user_id, status, away_size?, kcal?, protein?, carbs?, fat?}] (1 o 2).
-- lines: [{food_id | dish_id, quantity}] lo que sale del stock (gramos, o raciones enteras de un plato).
-- cooked: {dish_id, servings, location} si se cocinó una tanda: las raciones que sobran entran como plato
-- preparado. Devuelve `missing`: lo que no había en casa.
create or replace function public.confirm_meal(
  hid uuid, on_date date, which_meal public.meal_type, people jsonb,
  lines jsonb default '[]', cooked jsonb default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  p jsonb;
  l jsonb;
  pid uuid;
  seen uuid[] := '{}';
  st public.meal_status;
  asz public.away_size;
  k numeric;
  pr numeric;
  ca numeric;
  fa numeric;
  someone_eats boolean := false;
  fid uuid;
  did uuid;
  qty numeric;
  got numeric;
  gaps jsonb := '[]';
  cook_dish uuid;
  cook_n numeric;
  cook_loc public.storage_location;
  item uuid;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  lines := coalesce(lines, '[]');
  -- Plazo de 7 días hacia atrás: igual que CONFIRM_MAX_DAYS_BACK en src/lib/pendingMeals.ts (si cambias uno, cambia el otro).
  if on_date is null or which_meal is null or on_date < current_date - 7 or on_date > current_date + 1
    or jsonb_typeof(people) is distinct from 'array' or jsonb_array_length(people) not between 1 and 2
    or jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) > 100 then
    raise exception 'invalid_confirmation';
  end if;

  begin
    insert into public.meal_confirmations (household_id, plan_date, meal, confirmed_by)
    values (hid, on_date, which_meal, uid);
  exception when unique_violation then
    raise exception 'already_confirmed';
  end;

  begin
    for p in select * from jsonb_array_elements(people) loop
      pid := (p->>'user_id')::uuid;
      st := (p->>'status')::public.meal_status;
      asz := nullif(p->>'away_size', '')::public.away_size;
      k := round(nullif(p->>'kcal', '')::numeric, 1);
      pr := round(nullif(p->>'protein', '')::numeric, 1);
      ca := round(nullif(p->>'carbs', '')::numeric, 1);
      fa := round(nullif(p->>'fat', '')::numeric, 1);
      if pid is null or st is null or pid = any(seen) or not exists (
        select 1 from public.household_members hm where hm.household_id = hid and hm.user_id = pid
      ) then
        raise exception 'invalid_confirmation';
      end if;
      seen := seen || pid;
      if st::text in ('eaten', 'adjusted', 'other') then
        someone_eats := true;
      end if;
      insert into public.meal_logs (household_id, plan_date, meal, user_id, status, away_size,
        kcal, protein_g, carbs_g, fat_g)
      values (hid, on_date, which_meal, pid, st, asz, k, pr, ca, fa);
    end loop;
  exception when others then
    raise exception 'invalid_confirmation';
  end;

  cooked := case when cooked = 'null'::jsonb then null else cooked end;
  if (jsonb_array_length(lines) > 0 or cooked is not null) and not someone_eats then
    raise exception 'invalid_confirmation';
  end if;

  for l in select * from jsonb_array_elements(lines) loop
    begin
      fid := nullif(l->>'food_id', '')::uuid;
      did := nullif(l->>'dish_id', '')::uuid;
      qty := round((l->>'quantity')::numeric, 2);
    exception when others then
      raise exception 'invalid_confirmation';
    end;
    if (fid is null) = (did is null) or qty is null or qty <= 0 then
      raise exception 'invalid_confirmation';
    end if;
    if fid is not null then
      if qty > 100000 then
        raise exception 'invalid_confirmation';
      end if;
      if not exists (select 1 from public.foods f where f.id = fid and f.household_id = hid) then
        raise exception 'not_found';
      end if;
      got := private.consume_food(hid, fid, qty, on_date, which_meal, uid);
    else
      if qty <> trunc(qty) or qty > 100 then
        raise exception 'invalid_confirmation';
      end if;
      if not exists (select 1 from public.dishes d where d.id = did and d.household_id = hid) then
        raise exception 'not_found';
      end if;
      got := private.consume_dish(hid, did, qty, on_date, which_meal, uid);
    end if;
    if got < qty - 0.005 then
      gaps := gaps || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'food_id', fid, 'dish_id', did, 'quantity', round(qty - got, 2))));
    end if;
  end loop;

  if cooked is not null then
    begin
      cook_dish := (cooked->>'dish_id')::uuid;
      cook_n := (cooked->>'servings')::numeric;
      cook_loc := (cooked->>'location')::public.storage_location;
    exception when others then
      raise exception 'invalid_confirmation';
    end;
    if cook_dish is null or cook_n is null or cook_loc is null or cook_n <> trunc(cook_n)
      or cook_n < 1 or cook_n > 100 or cook_loc not in ('fridge', 'freezer') then
      raise exception 'invalid_confirmation';
    end if;
    if not exists (
      select 1 from public.dishes d where d.id = cook_dish and d.household_id = hid and d.batch_friendly
    ) then
      raise exception 'not_found';
    end if;
    insert into public.stock_items (household_id, dish_id, location)
    values (hid, cook_dish, cook_loc) returning id into item;
    insert into public.stock_movements (household_id, item_id, kind, delta, to_location, user_id, plan_date, meal)
    values (hid, item, 'cooked', cook_n, cook_loc, uid, on_date, which_meal);
  end if;

  update public.meal_confirmations c set missing = gaps
  where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal;
  return gaps;
end;
$$;

revoke execute on function public.confirm_meal(uuid, date, public.meal_type, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.confirm_meal(uuid, date, public.meal_type, jsonb, jsonb, jsonb) to authenticated;
