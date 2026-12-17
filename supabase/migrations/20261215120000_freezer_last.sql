-- El congelador se gasta lo último. Hasta ahora cualquier envase abierto salía antes que uno cerrado, también el que
-- estaba congelado, aunque en la nevera hubiera de sobra. Orden nuevo: abierto de nevera o despensa → cerrado de
-- nevera → cerrado de despensa → abierto del congelador → cerrado del congelador. Solo cambian dos «order by»;
-- no se tocan datos.

-- private.consume_food: la de 20261205130000_meal_person_confirm.sql (confirmar comidas y «Usar»). Es el mismo orden
-- que src/lib/mealAllocation.ts: si cambias uno, cambia el otro.
create or replace function private.consume_food(
  hid uuid, food uuid, grams numeric, d date, m public.meal_type, uid uuid, owner uuid
) returns numeric
language plpgsql set search_path = '' as $$
declare
  r public.stock_items;
  remaining numeric := round(grams, 2);
  taken numeric := 0;
  qty numeric;
  take numeric;
  whole numeric;
  pack numeric;
  target uuid;
begin
  select fu.grams into pack
  from public.foods f
  join public.food_units fu on fu.id = f.purchase_unit_id and fu.food_id = f.id
  where f.id = food and f.household_id = hid;

  for r in
    select s.* from public.stock_items s
    where s.household_id = hid and s.food_id = food
    order by (s.location = 'freezer'), (s.opened_on is null), s.opened_on,
      case s.location when 'fridge' then 0 when 'pantry' then 1 else 2 end, s.created_at, s.id
    for update
  loop
    exit when remaining <= 0.005;
    qty := private.stock_quantity(hid, r.id);
    continue when qty <= 0;
    take := round(least(qty, remaining), 2);
    -- De un cerrado casi entero se saca todo: no queda un envase de 0,4 g.
    if r.opened_on is null and qty - take <= 0.5 then
      take := qty;
    end if;
    target := r.id;

    if r.opened_on is null and take < qty - 0.5 then
      if pack is not null and take >= pack - 0.5 then
        whole := floor((take + 0.5) / pack) * pack;
        insert into public.stock_movements (household_id, item_id, kind, delta, user_id, plan_date, meal, for_user)
        values (hid, r.id, 'consume', -whole, uid, d, m, owner);
        take := round(take - whole, 2);
        remaining := round(remaining - whole, 2);
        taken := taken + whole;
      end if;
      if take <= 0.5 then
        -- Resto despreciable (o nada): no se abre un envase por medio gramo.
        remaining := round(remaining - take, 2);
        taken := taken + take;
        continue;
      end if;
      target := private.open_stock_item(hid, r);
    end if;

    insert into public.stock_movements (household_id, item_id, kind, delta, user_id, plan_date, meal, for_user)
    values (hid, target, 'consume', -take, uid, d, m, owner);
    remaining := round(remaining - take, 2);
    taken := taken + take;
  end loop;
  return taken;
end;
$$;

-- private.confirm_meal_core: la de 20261212140000_meal_by_eye.sql; el «Se acabó» de un alimento por envase vacía antes
-- uno de fuera del congelador.
create or replace function private.confirm_meal_core(
  hid uuid, on_date date, which_meal public.meal_type, people jsonb,
  lines jsonb, cooked jsonb, finished jsonb, actor uuid
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p jsonb;
  l jsonb;
  pid uuid;
  seen uuid[] := '{}';
  eaters uuid[] := '{}';
  st public.meal_status;
  asz public.away_size;
  k numeric;
  pr numeric;
  ca numeric;
  fa numeric;
  eats boolean;
  pot_taken boolean;
  fid uuid;
  did uuid;
  owner uuid;
  qty numeric;
  got numeric;
  gaps jsonb := '[]';
  cook_dish uuid;
  cook_n numeric;
  cook_loc public.storage_location;
  item uuid;
  fin jsonb := '[]';
  fid_p uuid;
  prev public.food_presence;
  mode_p public.food_stock_mode; -- 35b C
  pack_id uuid; -- 35b C
  pack_qty numeric; -- 35b C
  stamp timestamptz := clock_timestamp();
begin
  lines := coalesce(lines, '[]');
  cooked := case when cooked = 'null'::jsonb then null else cooked end;
  finished := coalesce(finished, '[]');
  -- Plazo de 7 días hacia atrás: igual que CONFIRM_MAX_DAYS_BACK en src/lib/pendingMeals.ts (si cambias uno, cambia el otro).
  if on_date is null or which_meal is null or on_date < current_date - 7 or on_date > current_date + 1
    or jsonb_typeof(people) is distinct from 'array' or jsonb_array_length(people) not between 1 and 2
    or jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) > 100
    or jsonb_typeof(finished) is distinct from 'array' or jsonb_array_length(finished) > 50 then
    raise exception 'invalid_confirmation';
  end if;

  -- La fila de la comida ordena a dos móviles que confirman a la vez. Si un «deshacer» la borra entre medias, se
  -- vuelve a crear.
  loop
    insert into public.meal_confirmations (household_id, plan_date, meal, confirmed_by)
    values (hid, on_date, which_meal, actor) on conflict do nothing;
    perform 1 from public.meal_confirmations c
    where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal for update;
    exit when found;
  end loop;

  pot_taken := exists (
    select 1 from public.meal_logs ml
    where ml.household_id = hid and ml.plan_date = on_date and ml.meal = which_meal and ml.from_pot
  );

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
      if exists (
        select 1 from public.meal_logs ml
        where ml.household_id = hid and ml.plan_date = on_date and ml.meal = which_meal and ml.user_id = pid
      ) then
        raise exception 'already_confirmed';
      end if;
      eats := st::text in ('eaten', 'adjusted', 'other');
      if eats then
        eaters := eaters || pid;
      end if;
      insert into public.meal_logs (household_id, plan_date, meal, user_id, status, away_size,
        kcal, protein_g, carbs_g, fat_g, from_pot, detail)
      values (hid, on_date, which_meal, pid, st, asz, k, pr, ca, fa,
        eats and coalesce((p->>'from_pot')::boolean, true),
        case when jsonb_typeof(p->'detail') = 'object' then p->'detail' end);
    end loop;
  exception
    when raise_exception then raise;
    when others then raise exception 'invalid_confirmation';
  end;

  if (jsonb_array_length(lines) > 0 or cooked is not null or jsonb_array_length(finished) > 0)
    and cardinality(eaters) = 0 then
    raise exception 'invalid_confirmation';
  end if;

  -- Primero la tanda: las líneas pueden sacar de ella.
  if cooked is not null then
    if pot_taken then
      raise exception 'already_confirmed';
    end if;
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
    values (hid, item, 'cooked', cook_n, cook_loc, actor, on_date, which_meal);
  end if;

  for l in select * from jsonb_array_elements(lines) loop
    begin
      fid := nullif(l->>'food_id', '')::uuid;
      did := nullif(l->>'dish_id', '')::uuid;
      owner := nullif(l->>'user_id', '')::uuid;
      qty := round((l->>'quantity')::numeric, 2);
    exception when others then
      raise exception 'invalid_confirmation';
    end;
    if (fid is null) = (did is null) or qty is null or qty <= 0 then
      raise exception 'invalid_confirmation';
    end if;
    if owner is null then
      if pot_taken then
        raise exception 'already_confirmed';
      end if;
    elsif not owner = any(eaters) then
      raise exception 'invalid_confirmation';
    end if;
    if fid is not null then
      if qty > 100000 then
        raise exception 'invalid_confirmation';
      end if;
      if not exists (select 1 from public.foods f where f.id = fid and f.household_id = hid) then
        raise exception 'not_found';
      end if;
      got := private.consume_food(hid, fid, qty, on_date, which_meal, actor, owner);
    else
      if qty <> trunc(qty) or qty > 100 then
        raise exception 'invalid_confirmation';
      end if;
      if not exists (select 1 from public.dishes d where d.id = did and d.household_id = hid) then
        raise exception 'not_found';
      end if;
      got := private.consume_dish(hid, did, qty, on_date, which_meal, actor, owner);
    end if;
    if got < qty - 0.005 then
      gaps := gaps || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'food_id', fid, 'dish_id', did, 'quantity', round(qty - got, 2), 'user_id', owner)));
    end if;
  end loop;

  -- «Se acabó» de lo «a ojo»: presencia pasa a «no hay» y se guarda cómo estaba, en el registro de quien come
  -- primero, para que deshacer o editar lo devuelva a «hay». 35b C: un alimento por envase vacía un envase (el
  -- abierto más antiguo; si no hay abierto, el más antiguo con cantidad) con un 'consume' manual y guarda
  -- {food_id, item_id, quantity} para devolverlo. Un alimento pesado se ignora (sale por «Sale del stock»).
  for fid_p in select distinct x::uuid from jsonb_array_elements_text(finished) as t(x) loop
    select f.stock_mode into mode_p from public.foods f where f.id = fid_p and f.household_id = hid;
    if not found then
      raise exception 'invalid_presence';
    end if;
    if mode_p = 'by_pack' then -- 35b C
      select l.id, l.quantity into pack_id, pack_qty
      from public.stock_levels l
      where l.household_id = hid and l.food_id = fid_p and l.quantity > 0
      order by (l.location = 'freezer'), (l.opened_on is null), l.opened_on, l.created_at
      limit 1;
      continue when pack_id is null;
      perform private.locked_stock_item(hid, pack_id);
      pack_qty := private.stock_quantity(hid, pack_id);
      continue when pack_qty <= 0;
      insert into public.stock_movements (household_id, item_id, kind, delta, user_id)
      values (hid, pack_id, 'consume', -pack_qty, actor);
      fin := fin || jsonb_build_array(jsonb_build_object('food_id', fid_p, 'item_id', pack_id, 'quantity', pack_qty));
      pack_id := null;
      continue;
    end if;
    continue when mode_p <> 'presence'; -- 35b C
    select * into prev from public.food_presence fp where fp.household_id = hid and fp.food_id = fid_p;
    -- Ya estaba en «no hay»: no hay nada que devolver.
    continue when found and not prev.in_stock;
    fin := fin || jsonb_build_array(jsonb_build_object('food_id', fid_p, 'had_row', found,
      'list_week', prev.list_week, 'changed_at', stamp));
    insert into public.food_presence (household_id, food_id, in_stock, list_week, changed_at, changed_by)
    values (hid, fid_p, false, null, stamp, actor)
    on conflict (household_id, food_id) do update
      set in_stock = false, list_week = null, changed_at = excluded.changed_at, changed_by = excluded.changed_by;
  end loop;
  if jsonb_array_length(fin) > 0 then
    update public.meal_logs ml set finished = fin
    where ml.household_id = hid and ml.plan_date = on_date and ml.meal = which_meal and ml.user_id = eaters[1];
  end if;

  update public.meal_confirmations c set missing = c.missing || gaps
  where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal;
  return gaps;
end;
$$;
