-- Fase 35b (A): descongelar lo justo.
-- foods.thaw_needed: false = se usa sin descongelar (el pan del desayuno que se tuesta congelado): no avisa.
-- foods.opened_location: a dónde va un envase al abrirse (null = se queda donde está). Lo usa open_stock desde la parte B.
-- meal_needs.food_grams: gramos por alimento de cada comida (todos los que comen), para decir cuánto sacar.
-- move_stock_part: mueve una parte de un envase a otro sitio, partiéndolo.
alter table public.foods
  add column thaw_needed boolean not null default true,
  add column opened_location public.storage_location;

alter table public.meal_needs
  add column food_grams jsonb not null default '{}'::jsonb
    constraint meal_needs_food_grams_object check (jsonb_typeof(food_grams) = 'object');

-- Partir un envase: el de origen pierde q con un 'move' de −q y el nuevo nace con un 'move' de +q (mismo origen y
-- destino). Mover el envase entero sigue siendo un 'move' de 0. undo_purchase ya admite 'move': las dos mitades de
-- una compra partida se pueden deshacer.
alter table public.stock_movements drop constraint stock_movements_delta_by_kind;
alter table public.stock_movements add constraint stock_movements_delta_by_kind check (
  (kind in ('purchase', 'entry', 'cooked') and delta > 0)
  or (kind in ('consume', 'discard') and delta < 0)
  or (kind = 'adjust' and delta <> 0)
  or (kind = 'move' and from_location is not null and to_location is not null and from_location <> to_location)
  -- open admite los tres signos: 0 (se abre el lote entero), -pack (envase original al separar) y +pack
  -- (el envase abierto nuevo). No se acota más: lo escribe solo open_stock.
  or kind = 'open'
);

-- Peso y nombre de un paquete del alimento: la unidad de compra propia; si no hay paso de compra, el envase del
-- producto de Mercadona vinculado (escurrido o tamaño, en kg o L × 1000). null si no se conoce.
-- La misma regla que foodPack (src/lib/foodPack.ts): si cambias una, cambia la otra.
create function private.food_pack(hid uuid, fid uuid) returns jsonb
language sql stable set search_path = '' as $$
  select case
    when fu.grams is not null then jsonb_build_object('grams', fu.grams, 'name', fu.name)
    when f.purchase_step_g is null and p.size_format in ('kg', 'l')
      and coalesce(p.drained_weight, p.unit_size) is not null
      then jsonb_build_object(
        'grams', round(coalesce(p.drained_weight, p.unit_size) * 1000, 1),
        'name', coalesce(nullif(lower(trim(p.packaging)), ''), case when p.is_pack then 'pack' else 'envase' end))
  end
  from public.foods f
  left join public.food_units fu on fu.id = f.purchase_unit_id and fu.food_id = f.id
  left join public.mercadona_products p on p.id = f.mercadona_product_id
  where f.id = fid and f.household_id = hid;
$$;
revoke execute on function private.food_pack(uuid, uuid) from public, anon, authenticated;

-- save_food v9: la v8 íntegra (20261210120000_stock_open_days.sql), más thaw_needed y opened_location.
create or replace function public.save_food(hid uuid, food jsonb, units jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  fid uuid;
  unit_name text := nullif(trim(food->>'portion_unit'), '');
  buy_unit_name text := nullif(trim(food->>'purchase_unit'), '');
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;

  begin
    if food->>'id' is null then
      insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g,
        fat_100g, default_store, default_location, is_pantry_staple, max_serving_g, portion_step_g,
        purchase_step_g, mercadona_product_id, keeping, stock_mode, open_days,
        thaw_needed, opened_location) -- 35b
      values (hid, trim(food->>'name'), (food->>'category')::public.food_category,
        (food->>'kcal_100g')::numeric, (food->>'protein_100g')::numeric,
        (food->>'carbs_100g')::numeric, (food->>'fat_100g')::numeric,
        (food->>'default_store')::public.store_kind,
        (food->>'default_location')::public.storage_location,
        coalesce((food->>'is_pantry_staple')::boolean, false),
        nullif(food->>'max_serving_g', '')::numeric,
        case when unit_name is null then nullif(food->>'portion_step_g', '')::numeric end,
        case when buy_unit_name is null then nullif(food->>'purchase_step_g', '')::numeric end,
        nullif(food->>'mercadona_product_id', ''),
        coalesce(nullif(food->>'keeping', '')::public.food_keeping, 'freezes'),
        coalesce(nullif(food->>'stock_mode', '')::public.food_stock_mode, 'weighed'),
        nullif(food->>'open_days', '')::smallint,
        coalesce(nullif(food->>'thaw_needed', '')::boolean, true), -- 35b
        nullif(food->>'opened_location', '')::public.storage_location) -- 35b
      returning id into fid;
    else
      update public.foods f set
        name = trim(food->>'name'),
        category = (food->>'category')::public.food_category,
        kcal_100g = (food->>'kcal_100g')::numeric,
        protein_100g = (food->>'protein_100g')::numeric,
        carbs_100g = (food->>'carbs_100g')::numeric,
        fat_100g = (food->>'fat_100g')::numeric,
        default_store = (food->>'default_store')::public.store_kind,
        default_location = (food->>'default_location')::public.storage_location,
        is_pantry_staple = coalesce((food->>'is_pantry_staple')::boolean, false),
        max_serving_g = nullif(food->>'max_serving_g', '')::numeric,
        portion_step_g = case when unit_name is null then nullif(food->>'portion_step_g', '')::numeric end,
        portion_unit_id = null,
        purchase_step_g = case when buy_unit_name is null then nullif(food->>'purchase_step_g', '')::numeric end,
        purchase_unit_id = null,
        -- Clave ausente = no tocar; presente y vacía = quitar el vínculo.
        mercadona_product_id = case
          when food ? 'mercadona_product_id' then nullif(food->>'mercadona_product_id', '')
          else f.mercadona_product_id
        end,
        keeping = case
          when food ? 'keeping' then coalesce(nullif(food->>'keeping', '')::public.food_keeping, 'freezes')
          else f.keeping
        end,
        stock_mode = case
          when food ? 'stock_mode' then coalesce(nullif(food->>'stock_mode', '')::public.food_stock_mode, 'weighed')
          else f.stock_mode
        end,
        -- Clave ausente = no tocar; presente y vacía = no caduca al abrirse.
        open_days = case
          when food ? 'open_days' then nullif(food->>'open_days', '')::smallint
          else f.open_days
        end,
        -- 35b: clave ausente = no tocar; vacía = se descongela (true) / se queda donde está (null).
        thaw_needed = case
          when food ? 'thaw_needed' then coalesce(nullif(food->>'thaw_needed', '')::boolean, true)
          else f.thaw_needed
        end,
        opened_location = case
          when food ? 'opened_location' then nullif(food->>'opened_location', '')::public.storage_location
          else f.opened_location
        end
      where f.id = (food->>'id')::uuid and f.household_id = hid
      returning f.id into fid;
      if fid is null then
        raise exception 'not_found';
      end if;
    end if;
  exception when foreign_key_violation then
    raise exception 'product_not_found';
  end;

  delete from public.food_units fu
  where fu.food_id = fid
    and not exists (
      select 1 from jsonb_array_elements(units) u where (u->>'id')::uuid = fu.id
    );

  -- Un id de unidad que no es de este alimento no se acepta: el upsert de abajo
  -- pisaría la unidad de otro alimento de la casa.
  if exists (
    select 1 from jsonb_array_elements(units) u
    where u->>'id' is not null
      and not exists (
        select 1 from public.food_units fu where fu.id = (u->>'id')::uuid and fu.food_id = fid
      )
  ) then
    raise exception 'not_found';
  end if;

  insert into public.food_units (id, household_id, food_id, name, grams)
  select coalesce((u->>'id')::uuid, gen_random_uuid()), hid, fid, trim(u->>'name'), (u->>'grams')::numeric
  from jsonb_array_elements(units) u
  on conflict (id) do update set name = excluded.name, grams = excluded.grams;

  if unit_name is not null then
    update public.foods f set portion_unit_id = (
      select fu.id from public.food_units fu
      where fu.food_id = fid and lower(fu.name) = lower(unit_name)
    ) where f.id = fid;
    if (select f.portion_unit_id from public.foods f where f.id = fid) is null then
      raise exception 'portion_unit_missing';
    end if;
  end if;

  if buy_unit_name is not null then
    update public.foods f set purchase_unit_id = (
      select fu.id from public.food_units fu
      where fu.food_id = fid and lower(fu.name) = lower(buy_unit_name)
    ) where f.id = fid;
    if (select f.purchase_unit_id from public.foods f where f.id = fid) is null then
      raise exception 'purchase_unit_missing';
    end if;
  end if;

  return fid;
end;
$$;
revoke execute on function public.save_food(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_food(uuid, jsonb, jsonb) to authenticated;

-- sync_meal_needs v2: la v1 íntegra (20261114120000_notifications.sql), más food_grams por comida:
-- {food_id: gramos}. Clave ausente o null = {}. Solo se guardan los alimentos de food_ids con 0 < g ≤ 100000.
create or replace function public.sync_meal_needs(hid uuid, from_date date, to_date date, needs jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  max_range_days constant int := 14;
  max_ids constant int := 50;
  e jsonb;
  d date;
  m public.meal_type;
  foods uuid[];
  dishes uuid[];
  diners uuid[];
  grams jsonb; -- 35b
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  if from_date is null or to_date is null or to_date < from_date or to_date - from_date > max_range_days
    or coalesce(jsonb_typeof(needs), '') <> 'array' then
    raise exception 'invalid_needs';
  end if;

  delete from public.meal_needs where household_id = hid and need_date between from_date and to_date;
  delete from public.meal_needs where household_id = hid and need_date < current_date - 2;

  for e in select * from jsonb_array_elements(needs) loop
    begin
      d := (e->>'date')::date;
      m := (e->>'meal')::public.meal_type;
      if d is null or d < from_date or d > to_date
        or jsonb_array_length(e->'food_ids') > max_ids
        or jsonb_array_length(e->'dish_ids') > max_ids
        or jsonb_array_length(e->'diner_ids') > max_ids then
        raise exception 'invalid_needs';
      end if;
      foods := array(select jsonb_array_elements_text(e->'food_ids')::uuid);
      dishes := array(select jsonb_array_elements_text(e->'dish_ids')::uuid);
      -- Solo comensales que son de la casa.
      diners := array(
        select x::uuid from jsonb_array_elements_text(e->'diner_ids') x
        where exists (select 1 from public.household_members hm where hm.household_id = hid and hm.user_id = x::uuid)
      );
      -- 35b: gramos por alimento, solo de los de esta comida.
      grams := coalesce(e->'food_grams', '{}'::jsonb);
      if grams = 'null'::jsonb then
        grams := '{}'::jsonb;
      end if;
      if jsonb_typeof(grams) <> 'object' or (select count(*) from jsonb_object_keys(grams)) > max_ids then
        raise exception 'invalid_needs';
      end if;
      grams := coalesce((
        select jsonb_object_agg((g.key::uuid)::text, round(g.value::numeric, 1))
        from jsonb_each_text(grams) g
        where g.key::uuid = any (foods) and g.value::numeric > 0 and g.value::numeric <= 100000
      ), '{}'::jsonb);
    exception when others then
      raise exception 'invalid_needs';
    end;
    insert into public.meal_needs (household_id, need_date, meal, food_ids, dish_ids, diner_ids, food_grams)
    values (hid, d, m, foods, dishes, diners, grams)
    on conflict (household_id, need_date, meal) do update
      set food_ids = excluded.food_ids, dish_ids = excluded.dish_ids, diner_ids = excluded.diner_ids,
        food_grams = excluded.food_grams, updated_at = now();
  end loop;
end;
$$;
revoke execute on function public.sync_meal_needs(uuid, date, date, jsonb) from public, anon;
grant execute on function public.sync_meal_needs(uuid, date, date, jsonb) to authenticated;

-- Mueve `quantity` gramos de un envase de alimento a otro sitio. Si cubre el envase (holgura de 0,5 g, la de
-- private.open_stock_item) lo mueve entero, como move_stock; si no, lo parte: un envase nuevo en el destino con esa
-- cantidad (mismo alimento, abierto o no, semana de compra y fecha) y el resto se queda donde estaba.
-- Devuelve el envase que queda en el destino.
create function public.move_stock_part(hid uuid, item uuid, quantity numeric, to_location public.storage_location)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  pack_tolerance constant numeric := 0.5;
  r public.stock_items;
  qty numeric;
  new_item uuid;
  uid uuid := (select auth.uid());
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  quantity := round(quantity, 2);
  if quantity is null or quantity <= 0 or quantity > 100000 or to_location is null then
    raise exception 'invalid_stock';
  end if;
  r := private.locked_stock_item(hid, item);
  qty := private.stock_quantity(hid, item);
  if r.food_id is null or qty <= 0 or r.location = to_location then
    raise exception 'invalid_stock';
  end if;

  if quantity >= qty - pack_tolerance then
    update public.stock_items s set location = to_location where s.household_id = hid and s.id = item;
    insert into public.stock_movements (household_id, item_id, kind, delta, from_location, to_location, user_id)
    values (hid, item, 'move', 0, r.location, to_location, uid);
    return item;
  end if;

  insert into public.stock_items (household_id, food_id, location, opened_on, list_week, created_at)
  values (hid, r.food_id, to_location, r.opened_on, r.list_week, r.created_at)
  returning id into new_item;
  insert into public.stock_movements (household_id, item_id, kind, delta, from_location, to_location, user_id)
  values (hid, item, 'move', -quantity, r.location, to_location, uid),
    (hid, new_item, 'move', quantity, r.location, to_location, uid);
  return new_item;
end;
$$;
revoke execute on function public.move_stock_part(uuid, uuid, numeric, public.storage_location) from public, anon;
grant execute on function public.move_stock_part(uuid, uuid, numeric, public.storage_location) to authenticated;

-- claim_due_notifications: la de 20261210120000_stock_open_days.sql íntegra; solo cambia el bloque de alimentos de
-- descongelar: salta los que tienen thaw_needed = false y el item lleva grams (de meal_needs.food_grams; null si no
-- se subieron), pack_grams y pack_name (private.food_pack; null si no se conoce).
create or replace function public.claim_due_notifications(at_time timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  send_window constant interval := interval '30 minutes';
  log_retention constant interval := interval '30 days';
  result jsonb := '[]'::jsonb;
  p record;
  n record;
  local_today date;
  target date;
  send_at timestamptz;
  meal_at time;
  items jsonb;
  new_log bigint;
begin
  delete from public.notification_log where claimed_at < at_time - log_retention;

  for p in
    select m.household_id, m.user_id,
      coalesce(s.thaw_enabled, true) as thaw_enabled,
      coalesce(s.thaw_time, time '21:00') as thaw_time,
      coalesce(s.cooking_enabled, true) as cooking_enabled,
      coalesce(s.cooking_lead_min, 30) as cooking_lead_min,
      coalesce(s.time_zone, 'Europe/Madrid') as tz
    from public.household_members m
    left join public.notification_settings s on s.household_id = m.household_id and s.user_id = m.user_id
    where exists (
      select 1 from public.push_subscriptions ps where ps.household_id = m.household_id and ps.user_id = m.user_id
    )
  loop
    local_today := (at_time at time zone p.tz)::date;

    -- Descongelar: la víspera a thaw_time. Se prueba también la víspera «de ayer» por si la ventana cruza la medianoche.
    if p.thaw_enabled then
      foreach target in array array[local_today + 1, local_today] loop
        send_at := ((target - 1) + p.thaw_time) at time zone p.tz;
        continue when not (send_at <= at_time and at_time < send_at + send_window);

        select coalesce(jsonb_agg(t.item order by t.meal_order, t.name), '[]'::jsonb) into items
        from (
          select f.name, n2.meal::text as meal, n2.meal as meal_order,
            jsonb_build_object('type', 'food', 'name', f.name, 'quantity', s.frz, 'meal', n2.meal::text,
              'grams', (n2.food_grams->>fid::text)::numeric, -- 35b
              'pack_grams', (pk.pack->>'grams')::numeric, -- 35b
              'pack_name', pk.pack->>'name') as item -- 35b
          from public.meal_needs n2
          cross join lateral unnest(n2.food_ids) as fid
          join public.foods f on f.household_id = n2.household_id and f.id = fid
          cross join lateral (
            select coalesce(sum(l.quantity) filter (where l.location = 'freezer'), 0) as frz,
              coalesce(sum(l.quantity) filter (where l.location <> 'freezer'), 0) as oth
            from public.stock_levels l where l.household_id = n2.household_id and l.food_id = fid
          ) s
          cross join lateral (select private.food_pack(n2.household_id, fid) as pack) pk -- 35b
          where n2.household_id = p.household_id and n2.need_date = target and p.user_id = any (n2.diner_ids)
            and s.frz > 0 and s.oth = 0
            and f.thaw_needed -- 35b
          union all
          select d.name, n2.meal::text, n2.meal,
            jsonb_build_object('type', 'dish', 'name', d.name, 'quantity', s.frz, 'meal', n2.meal::text)
          from public.meal_needs n2
          cross join lateral unnest(n2.dish_ids) as did
          join public.dishes d on d.household_id = n2.household_id and d.id = did
          cross join lateral (
            select coalesce(sum(l.quantity) filter (where l.location = 'freezer'), 0) as frz,
              coalesce(sum(l.quantity) filter (where l.location <> 'freezer'), 0) as oth
            from public.stock_levels l where l.household_id = n2.household_id and l.dish_id = did
          ) s
          where n2.household_id = p.household_id and n2.need_date = target and p.user_id = any (n2.diner_ids)
            and s.frz > 0 and s.oth = 0
        ) t;
        continue when jsonb_array_length(items) = 0;

        insert into public.notification_log (household_id, user_id, kind, meal_date, meal)
        values (p.household_id, p.user_id, 'thaw', target, null)
        on conflict (user_id, kind, meal_date) where meal is null do nothing
        returning id into new_log;
        continue when new_log is null;

        result := result || jsonb_build_object(
          'log_id', new_log, 'user_id', p.user_id, 'kind', 'thaw', 'meal_date', target, 'meal', null,
          'today', local_today, 'items', items,
          'subscriptions', private.push_targets(p.household_id, p.user_id)
        );
        new_log := null;
      end loop;
    end if;

    -- Antes de cocinar: cada comida de hoy a su hora − cooking_lead_min.
    if p.cooking_enabled then
      for n in
        select mn.meal, mn.food_ids, mn.dish_ids
        from public.meal_needs mn
        where mn.household_id = p.household_id and mn.need_date = local_today and p.user_id = any (mn.diner_ids)
      loop
        meal_at := coalesce(
          (select mt.at from public.meal_times mt
           where mt.household_id = p.household_id and mt.user_id = p.user_id and mt.meal = n.meal
             and mt.day_kind = (case when extract(isodow from local_today) >= 6 then 'weekend' else 'workday' end)::public.day_kind),
          private.default_meal_time(n.meal)
        );
        send_at := (local_today + meal_at - p.cooking_lead_min * interval '1 minute') at time zone p.tz;
        continue when not (send_at <= at_time and at_time < send_at + send_window);

        select coalesce(jsonb_agg(t.item order by t.name), '[]'::jsonb) into items
        from (
          select f.name,
            jsonb_build_object('type', 'opened', 'name', f.name, 'location', l.location::text, 'opened_on', l.opened_on,
              'open_days', f.open_days) as item
          from public.stock_levels l
          join public.foods f on f.household_id = l.household_id and f.id = l.food_id
          where l.household_id = p.household_id and l.food_id = any (n.food_ids)
            and l.opened_on is not null and l.location <> 'freezer' and f.open_days is not null
          union all
          select d.name,
            jsonb_build_object('type', 'prepared', 'name', d.name, 'servings', sum(l.quantity), 'location', l.location::text)
          from public.stock_levels l
          join public.dishes d on d.household_id = l.household_id and d.id = l.dish_id
          where l.household_id = p.household_id and l.dish_id = any (n.dish_ids) and l.location <> 'freezer'
          group by d.name, l.location
        ) t;
        continue when jsonb_array_length(items) = 0;

        insert into public.notification_log (household_id, user_id, kind, meal_date, meal)
        values (p.household_id, p.user_id, 'cooking', local_today, n.meal)
        on conflict (user_id, kind, meal_date, meal) where meal is not null do nothing
        returning id into new_log;
        continue when new_log is null;

        result := result || jsonb_build_object(
          'log_id', new_log, 'user_id', p.user_id, 'kind', 'cooking', 'meal_date', local_today, 'meal', n.meal::text,
          'today', local_today, 'items', items,
          'subscriptions', private.push_targets(p.household_id, p.user_id)
        );
        new_log := null;
      end loop;
    end if;
  end loop;

  return result;
end;
$$;
revoke execute on function public.claim_due_notifications(timestamptz) from public, anon, authenticated;
grant execute on function public.claim_due_notifications(timestamptz) to service_role;
