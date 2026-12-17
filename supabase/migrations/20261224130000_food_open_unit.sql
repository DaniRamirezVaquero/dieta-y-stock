-- Bug 49 B (multipacks): el pack se compra entero (6 latas, 12 huevos) pero gastar una unidad no lo deja «abierto»; lo
-- abierto es la unidad suelta que quede empezada. `foods.open_unit_id` apunta a una de las unidades del alimento (la
-- «lata»); sin ella todo sigue como antes (se abre el envase de compra). Columna nueva y nula: no reescribe ni borra datos.
--
-- Funciones: la última íntegra de cada una, con solo las líneas marcadas 49 B cambiadas:
--   save_food (20261213140000_food_main_kind.sql): guarda `open_unit` (nombre), como `purchase_unit`.
--   private.consume_food (20261215120000_freezer_last.sql): el «paquete» que se parte al gastar es la unidad suelta.
--   private.open_stock_item (20261212130000_stock_packs.sql): al abrir se separa una unidad suelta, no el pack.

alter table public.foods
  add column open_unit_id uuid,
  add constraint foods_open_unit_fkey foreign key (id, open_unit_id)
    references public.food_units (food_id, id) on delete set null (open_unit_id);
-- Sin índice propio: la PK de foods (id) ya cubre la búsqueda al borrar una unidad.

create or replace function public.save_food(hid uuid, food jsonb, units jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  fid uuid;
  unit_name text := nullif(trim(food->>'portion_unit'), '');
  buy_unit_name text := nullif(trim(food->>'purchase_unit'), '');
  open_unit_name text := nullif(trim(food->>'open_unit'), ''); -- 49 B
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;

  begin
    if food->>'id' is null then
      insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g,
        fat_100g, default_store, default_location, is_pantry_staple, max_serving_g, portion_step_g,
        purchase_step_g, mercadona_product_id, keeping, stock_mode, open_days,
        thaw_needed, opened_location, -- 35b
        main_kind) -- 36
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
        nullif(food->>'opened_location', '')::public.storage_location, -- 35b
        nullif(food->>'main_kind', '')::public.main_kind) -- 36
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
        open_unit_id = null, -- 49 B: se vuelve a resolver por nombre más abajo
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
        end,
        -- 36: clave ausente = no tocar; presente y vacía = sin tipo.
        main_kind = case
          when food ? 'main_kind' then nullif(food->>'main_kind', '')::public.main_kind
          else f.main_kind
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

  -- 49 B: la unidad suelta dentro del envase («lata» de un pack de 6); se resuelve por nombre como las otras dos.
  if open_unit_name is not null then
    update public.foods f set open_unit_id = (
      select fu.id from public.food_units fu
      where fu.food_id = fid and lower(fu.name) = lower(open_unit_name)
    ) where f.id = fid;
    if (select f.open_unit_id from public.foods f where f.id = fid) is null then
      raise exception 'open_unit_missing';
    end if;
  end if;

  return fid;
end;
$$;
revoke execute on function public.save_food(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_food(uuid, jsonb, jsonb) to authenticated;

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
  -- 49 B: lo que se abre es la unidad suelta (una lata del pack de 6) si el alimento la tiene; si no, el envase de compra.
  select coalesce(ou.grams, fu.grams) into pack
  from public.foods f
  left join public.food_units fu on fu.id = f.purchase_unit_id and fu.food_id = f.id
  left join public.food_units ou on ou.id = f.open_unit_id and ou.food_id = f.id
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
revoke execute on function private.consume_food(uuid, uuid, numeric, date, public.meal_type, uuid, uuid) from public, anon, authenticated;

create or replace function private.open_stock_item(hid uuid, r public.stock_items) returns uuid
language plpgsql set search_path = '' as $$
declare
  pack numeric;
  qty numeric;
  new_item uuid;
  dest public.storage_location; -- 35b
  uid uuid := (select auth.uid());
begin
  -- 49 B: se separa una unidad suelta (si el alimento la tiene) en vez del envase entero.
  pack := coalesce(
    (select ou.grams from public.foods f join public.food_units ou on ou.id = f.open_unit_id and ou.food_id = f.id
      where f.id = r.food_id and f.household_id = hid),
    (private.food_pack(hid, r.food_id)->>'grams')::numeric -- 35b
  );
  select coalesce(f.opened_location, r.location) into dest -- 35b
  from public.foods f where f.id = r.food_id and f.household_id = hid;
  dest := coalesce(dest, r.location);
  qty := private.stock_quantity(hid, r.id);
  if qty <= 0 then
    raise exception 'invalid_stock';
  end if;

  if pack is not null and qty > pack + 0.5 then
    insert into public.stock_items (household_id, food_id, location, opened_on, list_week)
    values (hid, r.food_id, dest, current_date, r.list_week) -- 35b: dest
    returning id into new_item;
    insert into public.stock_movements (household_id, item_id, kind, delta, user_id)
    values (hid, r.id, 'open', -pack, uid), (hid, new_item, 'open', pack, uid);
    return new_item;
  end if;

  update public.stock_items s set opened_on = current_date, location = dest -- 35b: location
  where s.household_id = hid and s.id = r.id;
  insert into public.stock_movements (household_id, item_id, kind, delta, user_id)
  values (hid, r.id, 'open', 0, uid);
  if dest <> r.location then -- 35b
    insert into public.stock_movements (household_id, item_id, kind, delta, from_location, to_location, user_id)
    values (hid, r.id, 'move', 0, r.location, dest, uid);
  end if;
  return r.id;
end;
$$;
revoke execute on function private.open_stock_item(uuid, public.stock_items) from public, anon, authenticated;
