-- #248: mínimo en casa por alimento. «Cuando queden restock_at envases o menos, pedir restock_qty»; la lista de la
-- compra lo pide aunque el plan no lo necesite. save_food: la de thaw_yield con esas dos claves.
alter table public.foods
  add column restock_at numeric(4, 1) check (restock_at between 0 and 99),
  add column restock_qty numeric(4, 1) check (restock_qty > 0 and restock_qty <= 99),
  add constraint foods_restock_pair check ((restock_at is null) = (restock_qty is null));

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
        main_kind, -- 36
        thaw_yield, -- 54
        restock_at, restock_qty) -- 248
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
        nullif(food->>'main_kind', '')::public.main_kind, -- 36
        nullif(food->>'thaw_yield', '')::numeric, -- 54
        nullif(food->>'restock_at', '')::numeric,
        nullif(food->>'restock_qty', '')::numeric) -- 248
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
        end,
        -- 54: clave ausente = no tocar; presente y vacía = sin rendimiento (pesa igual congelado que descongelado).
        thaw_yield = case
          when food ? 'thaw_yield' then nullif(food->>'thaw_yield', '')::numeric
          else f.thaw_yield
        end,
        -- 248: clave ausente = no tocar; presente y vacía = sin mínimo.
        restock_at = case when food ? 'restock_at' then nullif(food->>'restock_at', '')::numeric else f.restock_at end,
        restock_qty = case when food ? 'restock_qty' then nullif(food->>'restock_qty', '')::numeric else f.restock_qty end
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
