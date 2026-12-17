-- Fase 36 (parte A): topes de ración fiables por tipo de alimento.
-- foods.main_kind: tipo de principal (proteína o hidrato). Los topes y mínimos de cada tipo viven en el cliente
-- (src/lib/mainKinds.ts): el motor de cantidades es cliente y así cambiar un valor no pide migración.
-- null = sin tipo: el motor usa el máximo del alimento o el de su categoría, como antes.
create type public.main_kind as enum (
  -- proteína (con tope)
  'lean', 'fatty', 'canned', 'egg', 'egg_white', 'cold_cut', 'dairy', 'fatty_cheese', 'bone_in',
  -- hidrato (con mínimo)
  'dry_carb', 'tuber', 'bread'
);

alter table public.foods add column main_kind public.main_kind;

-- save_food v10: la v9 íntegra (20261212120000_thaw_stock_part.sql), más main_kind (líneas -- 36).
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

  return fid;
end;
$$;
revoke execute on function public.save_food(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_food(uuid, jsonb, jsonb) to authenticated;

-- import_diet: la última íntegra (20261210120000_stock_open_days.sql), más main_kind de los alimentos nuevos
-- (clave opcional; ausente o vacía = null). Líneas -- 36.
create or replace function public.import_diet(hid uuid, payload jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  did uuid;
  weeks smallint := (payload->'diet'->>'rotation_weeks')::smallint;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;

  -- Una dieta sin bloques no tiene sentido; un bloque libre no lleva opciones y uno que no es libre las necesita.
  if jsonb_typeof(payload->'diet'->'slots') is distinct from 'array'
     or jsonb_array_length(payload->'diet'->'slots') = 0 then
    raise exception 'invalid_diet';
  end if;

  if weeks is null or weeks not between 1 and 4 then
    raise exception 'invalid_diet';
  end if;

  if exists (
    select 1 from jsonb_array_elements(coalesce(payload->'dishes', '[]')) d
    where not private.dish_shares_valid(coalesce(d->'ingredients', '[]'))
  ) then
    raise exception 'invalid_shares';
  end if;

  if exists (
    select 1 from jsonb_array_elements(payload->'diet'->'slots') s
    where (s->>'week')::smallint > weeks
       or (not coalesce((s->>'is_free')::boolean, false) and jsonb_array_length(coalesce(s->'options', '[]')) = 0)
       or (coalesce((s->>'is_free')::boolean, false) and jsonb_array_length(coalesce(s->'options', '[]')) > 0)
  ) then
    raise exception 'invalid_diet';
  end if;

  -- Cada «o» tiene exactamente un elemento elegido y cada comida que no es libre, alguna opción marcada.
  if exists (
    select 1 from jsonb_array_elements(payload->'diet'->'slots') s,
      jsonb_array_elements(coalesce(s->'options', '[]')) o,
      jsonb_array_elements(o->'items') i
    where nullif(i->>'alt_group', '') is not null
    group by o->>'id', i->>'alt_group'
    having count(*) filter (where coalesce((i->>'selected')::boolean, true)) <> 1
  ) or exists (
    select 1 from jsonb_array_elements(payload->'diet'->'slots') s
    where not coalesce((s->>'is_free')::boolean, false)
      and not exists (select 1 from jsonb_array_elements(coalesce(s->'options', '[]')) o
                      where coalesce((o->>'selected')::boolean, true))
  ) then
    raise exception 'invalid_diet';
  end if;

  insert into public.foods (id, household_id, name, category, kcal_100g, protein_100g, carbs_100g,
    fat_100g, default_store, default_location, is_pantry_staple, max_serving_g, keeping, stock_mode, open_days,
    main_kind) -- 36
  select (f->>'id')::uuid, hid, trim(f->>'name'), (f->>'category')::public.food_category,
    (f->>'kcal_100g')::numeric, (f->>'protein_100g')::numeric, (f->>'carbs_100g')::numeric,
    (f->>'fat_100g')::numeric, (f->>'default_store')::public.store_kind,
    (f->>'default_location')::public.storage_location,
    coalesce((f->>'is_pantry_staple')::boolean, false), nullif(f->>'max_serving_g', '')::numeric,
    coalesce(nullif(f->>'keeping', '')::public.food_keeping, 'freezes'),
    coalesce(nullif(f->>'stock_mode', '')::public.food_stock_mode, 'weighed'),
    nullif(f->>'open_days', '')::smallint,
    nullif(f->>'main_kind', '')::public.main_kind -- 36
  from jsonb_array_elements(coalesce(payload->'foods', '[]')) f;

  insert into public.food_units (id, household_id, food_id, name, grams)
  select coalesce((u->>'id')::uuid, gen_random_uuid()), hid, (u->>'food_id')::uuid, trim(u->>'name'), (u->>'grams')::numeric
  from jsonb_array_elements(coalesce(payload->'units', '[]')) u;

  insert into public.dishes (id, household_id, name, batch_friendly, fridge_days, steps)
  select (d->>'id')::uuid, hid, trim(d->>'name'), coalesce((d->>'batch_friendly')::boolean, false),
    (d->>'fridge_days')::smallint,
    array(select trim(st) from jsonb_array_elements_text(coalesce(d->'steps', '[]')) st)
  from jsonb_array_elements(coalesce(payload->'dishes', '[]')) d;

  insert into public.dish_ingredients (household_id, dish_id, food_id, role, amount, unit_id,
    basis, counts_kcal, position, share_pct, min_amount, max_amount)
  select hid, (d->>'id')::uuid, (i.item->>'food_id')::uuid, (i.item->>'role')::public.ingredient_role,
    nullif(i.item->>'amount', '')::numeric, nullif(i.item->>'unit_id', '')::uuid,
    nullif(i.item->>'basis', '')::public.quantity_basis,
    coalesce((i.item->>'counts_kcal')::boolean, false), (i.ord - 1)::smallint,
    case when i.item->>'role' in ('main_protein', 'main_carb')
      then coalesce(nullif(i.item->>'share_pct', '')::numeric, 100) else 100 end,
    nullif(i.item->>'min_amount', '')::numeric, nullif(i.item->>'max_amount', '')::numeric
  from jsonb_array_elements(coalesce(payload->'dishes', '[]')) d,
    jsonb_array_elements(d->'ingredients') with ordinality as i(item, ord);

  insert into public.diets (household_id, name, starts_on, first_meal, rotation_weeks,
    breakfast_coffee_food_id, breakfast_milk_food_id, breakfast_milk_g, breakfast_drink_chosen)
  values (hid, trim(payload->'diet'->>'name'), (payload->'diet'->>'starts_on')::date,
    (payload->'diet'->>'first_meal')::public.meal_type, weeks,
    nullif(payload->'diet'->>'breakfast_coffee_food_id', '')::uuid,
    nullif(payload->'diet'->>'breakfast_milk_food_id', '')::uuid,
    coalesce(nullif(payload->'diet'->>'breakfast_milk_g', '')::numeric, 150),
    coalesce((payload->'diet'->>'breakfast_drink_chosen')::boolean, false))
  returning id into did;

  insert into public.diet_slots (id, household_id, diet_id, meal, week, weekday, is_free)
  select (s->>'id')::uuid, hid, did, (s->>'meal')::public.meal_type, (s->>'week')::smallint,
    (s->>'weekday')::smallint, coalesce((s->>'is_free')::boolean, false)
  from jsonb_array_elements(payload->'diet'->'slots') s;

  insert into public.diet_options (id, household_id, slot_id, position, name, description, selected)
  select (o.item->>'id')::uuid, hid, (s->>'id')::uuid, (o.ord - 1)::smallint, trim(o.item->>'name'),
    nullif(trim(o.item->>'description'), ''), coalesce((o.item->>'selected')::boolean, true)
  from jsonb_array_elements(payload->'diet'->'slots') s,
    jsonb_array_elements(coalesce(s->'options', '[]')) with ordinality as o(item, ord);

  insert into public.diet_option_items (household_id, option_id, dish_id, food_id, amount, unit_id, position,
    alt_group, selected)
  select hid, (o->>'id')::uuid, nullif(i.item->>'dish_id', '')::uuid, nullif(i.item->>'food_id', '')::uuid,
    nullif(i.item->>'amount', '')::numeric, nullif(i.item->>'unit_id', '')::uuid, (i.ord - 1)::smallint,
    nullif(i.item->>'alt_group', '')::smallint, coalesce((i.item->>'selected')::boolean, true)
  from jsonb_array_elements(payload->'diet'->'slots') s,
    jsonb_array_elements(coalesce(s->'options', '[]')) o,
    jsonb_array_elements(o->'items') with ordinality as i(item, ord);

  return did;
end;
$$;

revoke execute on function public.import_diet(uuid, jsonb) from public, anon;
grant execute on function public.import_diet(uuid, jsonb) to authenticated;

