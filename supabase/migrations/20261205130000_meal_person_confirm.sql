-- Fase 25B: confirmación por persona. meal_confirmations sigue siendo el registro de la comida (lo crea la primera
-- persona que confirma). Cada persona tiene su meal_log y sus salidas (stock_movements.for_user). Las salidas con
-- for_user null son «de la comida» (la olla, la tanda cocinada y todo lo anterior a esta fase): vuelven al deshacer a
-- la última persona que comió de ellas (meal_logs.from_pot).
alter table public.stock_movements
  -- Sin FK, como user_id: quien se va de la casa no rompe el historial.
  add column for_user uuid,
  add constraint stock_movements_for_user_meal check (for_user is null or plan_date is not null);

-- from_pot: comió de la olla o de la tanda de la comida. «Comió» no basta: quien comió otra cosa, o una opción sin
-- olla, no impide que la siguiente persona la saque, ni la retiene al deshacer.
alter table public.meal_logs add column from_pot boolean not null default false;
update public.meal_logs set from_pot = true where status::text in ('eaten', 'adjusted', 'other');

-- consume_food y consume_dish ganan el dueño de la salida (null = de la comida). Mismo orden de consumo que antes
-- (el de src/lib/mealAllocation.ts: si cambias uno, cambia el otro).
drop function private.consume_food(uuid, uuid, numeric, date, public.meal_type, uuid);
drop function private.consume_dish(uuid, uuid, numeric, date, public.meal_type, uuid);

create function private.consume_food(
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
    order by (s.opened_on is null), s.opened_on,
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

-- Saca raciones enteras de un plato preparado: nevera → congelador → despensa, por fecha de entrada.
create function private.consume_dish(
  hid uuid, dish uuid, servings numeric, d date, m public.meal_type, uid uuid, owner uuid
) returns numeric
language plpgsql set search_path = '' as $$
declare
  r public.stock_items;
  remaining numeric := servings;
  taken numeric := 0;
  qty numeric;
  take numeric;
begin
  for r in
    select s.* from public.stock_items s
    where s.household_id = hid and s.dish_id = dish
    order by case s.location when 'fridge' then 0 when 'freezer' then 1 else 2 end, s.created_at, s.id
    for update
  loop
    exit when remaining <= 0;
    qty := private.stock_quantity(hid, r.id);
    continue when qty <= 0;
    take := least(qty, remaining);
    insert into public.stock_movements (household_id, item_id, kind, delta, user_id, plan_date, meal, for_user)
    values (hid, r.id, 'consume', -take, uid, d, m, owner);
    remaining := remaining - take;
    taken := taken + take;
  end loop;
  return taken;
end;
$$;

-- Confirma lo de una o dos personas de una comida.
-- people: [{user_id, status, away_size?, kcal?, protein?, carbs?, fat?, from_pot?}]; from_pot solo cuenta en quien
-- come (eaten, adjusted, other) y, si no viene, es true.
-- lines: [{food_id | dish_id, quantity, user_id?}] lo que sale del stock; user_id (una persona de esta llamada que
-- come) es de quién es la salida, y sin él es «de la comida».
-- cooked: {dish_id, servings, location} si se cocinó una tanda: entra entera como plato preparado antes de sacar las
-- líneas, así la ración de quien come ahora puede salir de ella.
-- Errores: already_confirmed si alguna persona ya estaba confirmada, o si llegan líneas de la comida o `cooked` y
-- otra persona ya había comido de la olla (otro móvil fue primero: el cliente recarga).
-- Devuelve lo que faltaba en casa en esta llamada; la confirmación lo acumula.
-- Un cliente anterior a esta fase no manda user_id ni from_pot: todas sus salidas quedan «de la comida».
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
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  lines := coalesce(lines, '[]');
  cooked := case when cooked = 'null'::jsonb then null else cooked end;
  -- Plazo de 7 días hacia atrás: igual que CONFIRM_MAX_DAYS_BACK en src/lib/pendingMeals.ts (si cambias uno, cambia el otro).
  if on_date is null or which_meal is null or on_date < current_date - 7 or on_date > current_date + 1
    or jsonb_typeof(people) is distinct from 'array' or jsonb_array_length(people) not between 1 and 2
    or jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) > 100 then
    raise exception 'invalid_confirmation';
  end if;

  -- La fila de la comida ordena a dos móviles que confirman a la vez. Si un «deshacer» la borra entre medias, se
  -- vuelve a crear.
  loop
    insert into public.meal_confirmations (household_id, plan_date, meal, confirmed_by)
    values (hid, on_date, which_meal, uid) on conflict do nothing;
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
        kcal, protein_g, carbs_g, fat_g, from_pot)
      values (hid, on_date, which_meal, pid, st, asz, k, pr, ca, fa,
        eats and coalesce((p->>'from_pot')::boolean, true));
    end loop;
  exception
    when raise_exception then raise;
    when others then raise exception 'invalid_confirmation';
  end;

  if (jsonb_array_length(lines) > 0 or cooked is not null) and cardinality(eaters) = 0 then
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
    values (hid, item, 'cooked', cook_n, cook_loc, uid, on_date, which_meal);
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
      got := private.consume_food(hid, fid, qty, on_date, which_meal, uid, owner);
    else
      if qty <> trunc(qty) or qty > 100 then
        raise exception 'invalid_confirmation';
      end if;
      if not exists (select 1 from public.dishes d where d.id = did and d.household_id = hid) then
        raise exception 'not_found';
      end if;
      got := private.consume_dish(hid, did, qty, on_date, which_meal, uid, owner);
    end if;
    if got < qty - 0.005 then
      gaps := gaps || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'food_id', fid, 'dish_id', did, 'quantity', round(qty - got, 2), 'user_id', owner)));
    end if;
  end loop;

  update public.meal_confirmations c set missing = c.missing || gaps
  where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal;
  return gaps;
end;
$$;

-- Deshace lo de una persona: borra su registro y sus salidas. Si no queda nadie que comiera de la olla, vuelve
-- también lo de la comida y se borra la tanda que se cocinó. Se bloquea (confirmation_changed) si lo que habría que
-- devolver ya cambió: un envase ajustado, tirado o gastado a mano después, o una tanda de la que ya ha salido algo que
-- no es de esta persona ni de la comida. Con el último registro se borra la confirmación. Los envases que se abrieron
-- siguen abiertos.
create function public.undo_meal_confirmation(hid uuid, on_date date, which_meal public.meal_type, person uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  pot_stays boolean;
  leftovers uuid[] := '{}';
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  perform 1 from public.meal_confirmations c
  where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal for update;
  if not found or not exists (
    select 1 from public.meal_logs ml
    where ml.household_id = hid and ml.plan_date = on_date and ml.meal = which_meal and ml.user_id = person
  ) then
    raise exception 'not_found';
  end if;

  pot_stays := exists (
    select 1 from public.meal_logs ml
    where ml.household_id = hid and ml.plan_date = on_date and ml.meal = which_meal and ml.user_id <> person
      and ml.from_pot
  );

  if not pot_stays then
    perform 1 from public.stock_items s
    where s.household_id = hid and s.id in (
      select m.item_id from public.stock_movements m
      where m.household_id = hid and m.plan_date = on_date and m.meal = which_meal and m.kind = 'cooked'
    ) for update;
    select coalesce(array_agg(m.item_id), '{}') into leftovers
    from public.stock_movements m
    where m.household_id = hid and m.plan_date = on_date and m.meal = which_meal and m.kind = 'cooked';

    if exists (
      select 1 from public.stock_movements m
      where m.household_id = hid and m.item_id = any(leftovers)
        and (m.plan_date is distinct from on_date or m.meal is distinct from which_meal or m.for_user <> person)
    ) then
      raise exception 'confirmation_changed';
    end if;
  end if;

  if exists (
    with back as (
      select c.item_id, min(c.created_at) as since from public.stock_movements c
      where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal and c.kind = 'consume'
        and (c.for_user = person or (not pot_stays and c.for_user is null))
      group by c.item_id
    )
    select 1 from back b
    join public.stock_movements m on m.household_id = hid and m.item_id = b.item_id and m.created_at >= b.since
    where m.kind in ('adjust', 'discard') or (m.kind = 'consume' and m.plan_date is null)
  ) then
    raise exception 'confirmation_changed';
  end if;

  delete from public.stock_movements m
  where m.household_id = hid and m.plan_date = on_date and m.meal = which_meal
    and (m.for_user = person or (not pot_stays and m.for_user is null));
  delete from public.stock_items s where s.household_id = hid and s.id = any(leftovers);
  delete from public.meal_logs ml
  where ml.household_id = hid and ml.plan_date = on_date and ml.meal = which_meal and ml.user_id = person;

  -- Las faltas de lo que ha vuelto dejan de avisarse.
  update public.meal_confirmations c set missing = (
    select coalesce(jsonb_agg(g.gap order by g.n), '[]')
    from jsonb_array_elements(c.missing) with ordinality as g(gap, n)
    where not (coalesce(g.gap->>'user_id' = person::text, false) or (not pot_stays and g.gap->>'user_id' is null))
  )
  where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal;

  delete from public.meal_confirmations c
  where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal and not exists (
    select 1 from public.meal_logs ml
    where ml.household_id = hid and ml.plan_date = on_date and ml.meal = which_meal
  );
end;
$$;

-- La de tres argumentos deshace a todas las personas (primero quienes no comieron de la olla). Es solo para el cliente
-- anterior a esta fase, entre la migración y el despliegue: se puede borrar en la siguiente migración de la
-- confirmación.
create or replace function public.undo_meal_confirmation(hid uuid, on_date date, which_meal public.meal_type)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  person uuid;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  perform 1 from public.meal_confirmations c
  where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal for update;
  if not found then
    raise exception 'not_found';
  end if;
  for person in
    select ml.user_id from public.meal_logs ml
    where ml.household_id = hid and ml.plan_date = on_date and ml.meal = which_meal
    order by ml.from_pot, ml.user_id
  loop
    perform public.undo_meal_confirmation(hid, on_date, which_meal, person);
  end loop;
  -- Sin registros (quien confirmó ya no está en la casa) queda la confirmación sola.
  delete from public.meal_confirmations c
  where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal;
end;
$$;

-- Como antes, pero persona a persona: una comida con alguien ya confirmado admite a quien falta.
create or replace function public.resolve_meals(hid uuid, meals jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  m jsonb;
  p jsonb;
  d date;
  ml public.meal_type;
  pid uuid;
  seen uuid[];
  st public.meal_status;
  asz public.away_size;
  added boolean;
  done int := 0;
  already int := 0;
  today date;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  today := (now() at time zone 'Europe/Madrid')::date;
  if jsonb_typeof(meals) is distinct from 'array' or jsonb_array_length(meals) not between 1 and 200 then
    raise exception 'invalid_range';
  end if;
  begin
    for m in select * from jsonb_array_elements(meals) loop
      d := (m->>'date')::date;
      ml := (m->>'meal')::public.meal_type;
      if d is null or ml is null or d > today or jsonb_typeof(m->'people') is distinct from 'array'
        or jsonb_array_length(m->'people') not between 1 and 2 then
        raise exception 'invalid_range';
      end if;
      loop
        insert into public.meal_confirmations (household_id, plan_date, meal, confirmed_by)
        values (hid, d, ml, uid) on conflict do nothing;
        perform 1 from public.meal_confirmations c
        where c.household_id = hid and c.plan_date = d and c.meal = ml for update;
        exit when found;
      end loop;
      seen := '{}';
      added := false;
      for p in select * from jsonb_array_elements(m->'people') loop
        pid := (p->>'user_id')::uuid;
        st := (p->>'status')::public.meal_status;
        asz := nullif(p->>'away_size', '')::public.away_size;
        if pid is null or pid = any(seen) or st is null or st::text not in ('away', 'skipped', 'unrecorded')
          or not exists (select 1 from public.household_members hm where hm.household_id = hid and hm.user_id = pid) then
          raise exception 'invalid_range';
        end if;
        seen := seen || pid;
        continue when exists (
          select 1 from public.meal_logs g
          where g.household_id = hid and g.plan_date = d and g.meal = ml and g.user_id = pid
        );
        insert into public.meal_logs (household_id, plan_date, meal, user_id, status, away_size, kcal, protein_g, carbs_g, fat_g)
        values (hid, d, ml, pid, st, asz,
          round(nullif(p->>'kcal', '')::numeric, 1), round(nullif(p->>'protein', '')::numeric, 1),
          round(nullif(p->>'carbs', '')::numeric, 1), round(nullif(p->>'fat', '')::numeric, 1));
        added := true;
      end loop;
      if added then
        done := done + 1;
      else
        already := already + 1;
      end if;
    end loop;
  exception
    when raise_exception then raise;                      -- not_member / invalid_range tal cual
    when others then raise exception 'invalid_range';     -- fecha, enum, CHECK (away_size, macros), FK
  end;
  return jsonb_build_object('resolved', done, 'already', already);
end;
$$;

revoke execute on function private.consume_food(uuid, uuid, numeric, date, public.meal_type, uuid, uuid) from public, anon, authenticated;
revoke execute on function private.consume_dish(uuid, uuid, numeric, date, public.meal_type, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.confirm_meal(uuid, date, public.meal_type, jsonb, jsonb, jsonb) from public, anon;
revoke execute on function public.undo_meal_confirmation(uuid, date, public.meal_type, uuid) from public, anon;
revoke execute on function public.undo_meal_confirmation(uuid, date, public.meal_type) from public, anon;
revoke execute on function public.resolve_meals(uuid, jsonb) from public, anon;
grant execute on function public.confirm_meal(uuid, date, public.meal_type, jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.undo_meal_confirmation(uuid, date, public.meal_type, uuid) to authenticated;
grant execute on function public.undo_meal_confirmation(uuid, date, public.meal_type) to authenticated;
grant execute on function public.resolve_meals(uuid, jsonb) to authenticated;
