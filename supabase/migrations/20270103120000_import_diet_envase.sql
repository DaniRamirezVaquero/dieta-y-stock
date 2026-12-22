-- #138: al importar una dieta se guardan el producto de Mercadona y la unidad de compra (el envase) de los alimentos
-- nuevos, que antes se descartaban. import_diet: la última íntegra (20261226120000_own_options_house.sql) con eso.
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
    main_kind, -- 36
    mercadona_product_id) -- 138
  select (f->>'id')::uuid, hid, trim(f->>'name'), (f->>'category')::public.food_category,
    (f->>'kcal_100g')::numeric, (f->>'protein_100g')::numeric, (f->>'carbs_100g')::numeric,
    (f->>'fat_100g')::numeric, (f->>'default_store')::public.store_kind,
    (f->>'default_location')::public.storage_location,
    coalesce((f->>'is_pantry_staple')::boolean, false), nullif(f->>'max_serving_g', '')::numeric,
    coalesce(nullif(f->>'keeping', '')::public.food_keeping, 'freezes'),
    coalesce(nullif(f->>'stock_mode', '')::public.food_stock_mode, 'weighed'),
    nullif(f->>'open_days', '')::smallint,
    nullif(f->>'main_kind', '')::public.main_kind, -- 36
    nullif(f->>'mercadona_product_id', '') -- 138
  from jsonb_array_elements(coalesce(payload->'foods', '[]')) f;

  insert into public.food_units (id, household_id, food_id, name, grams)
  select coalesce((u->>'id')::uuid, gen_random_uuid()), hid, (u->>'food_id')::uuid, trim(u->>'name'), (u->>'grams')::numeric
  from jsonb_array_elements(coalesce(payload->'units', '[]')) u;

  -- 138: la unidad de compra llega por nombre, como en save_food. Sin unidad que coincida no se importa nada.
  update public.foods fo set purchase_unit_id = (
      select fu.id from public.food_units fu
      where fu.food_id = fo.id and lower(fu.name) = lower(trim(f->>'purchase_unit'))
    )
  from jsonb_array_elements(coalesce(payload->'foods', '[]')) f
  where fo.id = (f->>'id')::uuid and fo.household_id = hid and nullif(trim(f->>'purchase_unit'), '') is not null;

  if exists (
    select 1 from jsonb_array_elements(coalesce(payload->'foods', '[]')) f
    join public.foods fo on fo.id = (f->>'id')::uuid
    where nullif(trim(f->>'purchase_unit'), '') is not null and fo.purchase_unit_id is null
  ) then
    raise exception 'purchase_unit_missing';
  end if;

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

  -- Fase 67: la dieta nueva trae todas las opciones propias de la casa, premarcadas, en cada comida que exista.
  perform private.attach_own_options(hid, did);

  return did;
end;
$$;
