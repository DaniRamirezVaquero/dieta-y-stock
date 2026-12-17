-- Fase 9: confirmación de consumo. Cada comida se confirma una vez (meal_confirmations) con lo que
-- hizo cada persona (meal_logs: comió, ajustada, fuera de casa con estimación, saltada). Confirmar descuenta
-- stock con movimientos 'consume' enlazados a la confirmación (plan_date + meal en stock_movements), y si se
-- cocinó una tanda, guarda las raciones que sobran como plato preparado (movimiento 'cooked' enlazado).
-- Deshacer borra la confirmación y, en cascada, sus logs y sus salidas; los envases que se abrieron siguen
-- abiertos. Es la única excepción a «el libro no se edita»: deshacer equivale a «no se confirmó».
--
-- Regla de permisos: dato compartido de la casa → cualquier miembro, y siempre por RPC security definer:
-- nadie escribe directamente en meal_confirmations ni en meal_logs.

create type public.meal_status as enum ('eaten', 'adjusted', 'away', 'skipped');
create type public.away_size as enum ('light', 'normal', 'heavy');

create table public.meal_confirmations (
  household_id uuid not null references public.households (id) on delete cascade,
  plan_date date not null,
  meal public.meal_type not null,
  -- Sin FK a auth.users, como stock_movements.user_id: quien se va de la casa no rompe el historial.
  confirmed_by uuid,
  -- Lo que no había en casa al confirmar: [{food_id | dish_id, quantity}].
  missing jsonb not null default '[]',
  created_at timestamptz not null default now(),
  primary key (household_id, plan_date, meal)
);

-- Sin FK directa a households (como plan_away): con ella PostgREST vería meal_logs como tabla puente entre
-- households y household_members y `households(name)` en fetchMyMembership pasaría a ser ambiguo (PGRST201).
-- La casa sigue garantizada por las FK compuestas y el borrado de la casa llega en cascada.
create table public.meal_logs (
  household_id uuid not null,
  plan_date date not null,
  meal public.meal_type not null,
  user_id uuid not null,
  status public.meal_status not null,
  away_size public.away_size,
  -- null = sin objetivo, no se sabe.
  kcal numeric(7,1),
  protein_g numeric(6,1),
  carbs_g numeric(6,1),
  fat_g numeric(6,1),
  primary key (household_id, plan_date, meal, user_id),
  constraint meal_logs_confirmation_fkey foreign key (household_id, plan_date, meal)
    references public.meal_confirmations (household_id, plan_date, meal) on delete cascade,
  constraint meal_logs_member_fkey foreign key (household_id, user_id)
    references public.household_members (household_id, user_id) on delete cascade,
  constraint meal_logs_away_size check ((status = 'away') = (away_size is not null)),
  constraint meal_logs_macros_range check (
    (kcal is null or kcal between 0 and 20000) and (protein_g is null or protein_g between 0 and 20000)
    and (carbs_g is null or carbs_g between 0 and 20000) and (fat_g is null or fat_g between 0 and 20000)
  ),
  constraint meal_logs_macros_together check (
    (kcal is null) = (protein_g is null) and (kcal is null) = (carbs_g is null) and (kcal is null) = (fat_g is null)
  )
);
create index meal_logs_member_idx on public.meal_logs (household_id, user_id);

alter table public.stock_movements
  add column plan_date date,
  add column meal public.meal_type,
  add constraint stock_movements_meal_link check ((plan_date is null) = (meal is null)),
  add constraint stock_movements_confirmation_fkey foreign key (household_id, plan_date, meal)
    references public.meal_confirmations (household_id, plan_date, meal) on delete cascade;
create index stock_movements_confirmation_idx on public.stock_movements (household_id, plan_date, meal)
  where plan_date is not null;

alter table public.meal_confirmations enable row level security;
alter table public.meal_logs enable row level security;

create policy "Miembros ven las confirmaciones" on public.meal_confirmations
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros ven los registros de comida" on public.meal_logs
  for select to authenticated using ((select private.is_household_member(household_id)));

revoke all on public.meal_confirmations, public.meal_logs from anon, authenticated;
grant select on public.meal_confirmations, public.meal_logs to authenticated;

-- open_stock: el cuerpo de la de 20261112120000 a partir de «select fu.grams into pack», sacado a un auxiliar
-- para que consume_food abra envases igual. El comportamiento de open_stock no cambia.
create function private.open_stock_item(hid uuid, r public.stock_items) returns uuid
language plpgsql set search_path = '' as $$
declare
  pack numeric;
  qty numeric;
  new_item uuid;
  uid uuid := (select auth.uid());
begin
  select fu.grams into pack
  from public.foods f
  join public.food_units fu on fu.id = f.purchase_unit_id and fu.food_id = f.id
  where f.id = r.food_id and f.household_id = hid;
  qty := private.stock_quantity(hid, r.id);
  if qty <= 0 then
    raise exception 'invalid_stock';
  end if;

  if pack is not null and qty > pack + 0.5 then
    insert into public.stock_items (household_id, food_id, location, opened_on, list_week)
    values (hid, r.food_id, r.location, current_date, r.list_week)
    returning id into new_item;
    insert into public.stock_movements (household_id, item_id, kind, delta, user_id)
    values (hid, r.id, 'open', -pack, uid), (hid, new_item, 'open', pack, uid);
    return new_item;
  end if;

  update public.stock_items s set opened_on = current_date where s.household_id = hid and s.id = r.id;
  insert into public.stock_movements (household_id, item_id, kind, delta, user_id)
  values (hid, r.id, 'open', 0, uid);
  return r.id;
end;
$$;

create or replace function public.open_stock(hid uuid, item uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  r public.stock_items;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  r := private.locked_stock_item(hid, item);
  if r.food_id is null or r.opened_on is not null then
    raise exception 'invalid_stock';
  end if;
  return private.open_stock_item(hid, r);
end;
$$;

-- Saca `grams` de un alimento y devuelve lo que ha sacado (puede ser menos si no hay). ORDEN DE CONSUMO,
-- igual que allocationText en src/lib/mealConsumption.ts (si cambias uno, cambia el otro): primero los
-- envases abiertos (por fecha de apertura), luego los cerrados de nevera → despensa → congelador, por fecha
-- de entrada. De un cerrado con resto, primero salen envases enteros del lote (si tiene unidad de compra) y
-- lo que quede se saca de un envase abierto nuevo (open_stock_item).
create function private.consume_food(hid uuid, food uuid, grams numeric, d date, m public.meal_type, uid uuid)
returns numeric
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
        insert into public.stock_movements (household_id, item_id, kind, delta, user_id, plan_date, meal)
        values (hid, r.id, 'consume', -whole, uid, d, m);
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

    insert into public.stock_movements (household_id, item_id, kind, delta, user_id, plan_date, meal)
    values (hid, target, 'consume', -take, uid, d, m);
    remaining := round(remaining - take, 2);
    taken := taken + take;
  end loop;
  return taken;
end;
$$;

-- Saca raciones enteras de un plato preparado: nevera → congelador → despensa, por fecha de entrada.
create function private.consume_dish(hid uuid, dish uuid, servings numeric, d date, m public.meal_type, uid uuid)
returns numeric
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
    insert into public.stock_movements (household_id, item_id, kind, delta, user_id, plan_date, meal)
    values (hid, r.id, 'consume', -take, uid, d, m);
    remaining := remaining - take;
    taken := taken + take;
  end loop;
  return taken;
end;
$$;

-- Confirma una comida. people: [{user_id, status, away_size?, kcal?, protein?, carbs?, fat?}] (1 o 2).
-- lines: [{food_id | dish_id, quantity}] lo que sale del stock (gramos, o raciones enteras de un plato).
-- cooked: {dish_id, servings, location} si se cocinó una tanda: las raciones que sobran entran como plato
-- preparado. Devuelve `missing`: lo que no había en casa.
create function public.confirm_meal(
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
      if st in ('eaten', 'adjusted') then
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

-- Deshace una confirmación: borra sus logs, sus salidas de stock (cascada) y los envases de sobras que creó.
-- Si las sobras ya se tocaron (otro movimiento que no es de esta confirmación), o si algún envase del que
-- salió algo se ajustó o se tiró después (devolverle la cantidad crearía stock fantasma), se bloquea.
-- Los movimientos de la propia confirmación (consume, open) no cuentan. «Después» = created_at >= el de sus
-- salidas (now() es el inicio de la transacción, así que lo anterior queda estrictamente antes).
-- Los envases que se abrieron al confirmar siguen abiertos.
create function public.undo_meal_confirmation(hid uuid, on_date date, which_meal public.meal_type)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  leftovers uuid[];
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  perform 1 from public.meal_confirmations c
  where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal for update;
  if not found then
    raise exception 'not_found';
  end if;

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
      and (m.plan_date is distinct from on_date or m.meal is distinct from which_meal)
  ) then
    raise exception 'confirmation_changed';
  end if;

  if exists (
    select 1 from public.stock_movements m
    where m.household_id = hid and m.kind in ('adjust', 'discard')
      and m.item_id in (
        select c.item_id from public.stock_movements c
        where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal and c.kind = 'consume'
      )
      and m.created_at >= (
        select min(c.created_at) from public.stock_movements c
        where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal and c.kind = 'consume'
      )
  ) then
    raise exception 'confirmation_changed';
  end if;

  delete from public.stock_items s where s.household_id = hid and s.id = any(leftovers);
  delete from public.meal_confirmations c
  where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal;
end;
$$;

revoke execute on function private.open_stock_item(uuid, public.stock_items) from public, anon, authenticated;
revoke execute on function private.consume_food(uuid, uuid, numeric, date, public.meal_type, uuid) from public, anon, authenticated;
revoke execute on function private.consume_dish(uuid, uuid, numeric, date, public.meal_type, uuid) from public, anon, authenticated;
revoke execute on function public.open_stock(uuid, uuid) from public, anon;
grant execute on function public.open_stock(uuid, uuid) to authenticated;
revoke execute on function public.confirm_meal(uuid, date, public.meal_type, jsonb, jsonb, jsonb) from public, anon;
revoke execute on function public.undo_meal_confirmation(uuid, date, public.meal_type) from public, anon;
grant execute on function public.confirm_meal(uuid, date, public.meal_type, jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.undo_meal_confirmation(uuid, date, public.meal_type) to authenticated;
