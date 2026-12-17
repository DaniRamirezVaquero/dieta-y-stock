-- Fase 21: configurar la dieta. Cada dieta guarda qué opciones se comen (selected), cuál de los «o» de un
-- elemento se usa (alt_group + selected) y el café con leche del desayuno. La app solo enseña lo marcado
-- (src/lib/dietOptions.ts). Por defecto todo está marcado: sin configurar, la app se comporta como antes.
-- Regla de permisos: dato compartido de la casa → lo escribe cualquier miembro (RLS de diets.sql, sin cambios).

alter table public.diet_options add column selected boolean not null default true;

-- Alternativas de un elemento («pan integral o centeno»): filas hermanas de la misma opción con el mismo
-- alt_group; exactamente una con selected (lo garantizan import_diet y set_diet_choices). Sin «o», alt_group null.
alter table public.diet_option_items
  add column alt_group smallint check (alt_group between 1 and 20),
  add column selected boolean not null default true,
  add constraint diet_option_items_alt_selected check (alt_group is not null or selected);
create index diet_option_items_alt_idx on public.diet_option_items (household_id, option_id, alt_group)
  where alt_group is not null;

-- Café con leche del desayuno (por persona y desayuno). null = sin café / sin leche.
-- NO ACTION (como diet_option_items_food_fkey): borrar el alimento da 23503 mientras lo use una dieta.
alter table public.diets
  add column breakfast_coffee_food_id uuid,
  add column breakfast_milk_food_id uuid,
  add column breakfast_milk_g numeric(6,2) not null default 150
    check (breakfast_milk_g > 0 and breakfast_milk_g <= 1000),
  add constraint diets_breakfast_coffee_fkey foreign key (household_id, breakfast_coffee_food_id)
    references public.foods (household_id, id),
  add constraint diets_breakfast_milk_fkey foreign key (household_id, breakfast_milk_food_id)
    references public.foods (household_id, id);
create index diets_breakfast_coffee_idx on public.diets (household_id, breakfast_coffee_food_id);
create index diets_breakfast_milk_idx on public.diets (household_id, breakfast_milk_food_id);

-- Dietas que ya existen: la leche y el café por nombre, si la casa los tiene (idempotente).
update public.diets d set
  breakfast_coffee_food_id = coalesce(d.breakfast_coffee_food_id, (
    select f.id from public.foods f
    where f.household_id = d.household_id and lower(f.name) in ('café', 'cafe') order by f.created_at, f.id limit 1)),
  breakfast_milk_food_id = coalesce(d.breakfast_milk_food_id, (
    select f.id from public.foods f
    where f.household_id = d.household_id and lower(f.name) = 'leche puleva omega 3' order by f.created_at, f.id limit 1));

-- Guarda las marcas de la dieta. options: [{id, selected}], items: [{id, selected}] (solo elementos con
-- alt_group), drink: null = no tocar, o {coffee_food_id|null, milk_food_id|null, milk_g}.
-- Todo o nada: al final cada bloque no libre conserva ≥ 1 opción marcada y cada grupo, un elemento elegido.
create function public.set_diet_choices(hid uuid, diet uuid, options jsonb, items jsonb, drink jsonb default null)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  -- for update: dos guardados a la vez se hacen en orden; si no, cada uno validaría sin ver lo que desmarca el
  -- otro y una comida podría quedarse sin opciones.
  perform 1 from public.diets d where d.household_id = hid and d.id = diet for update;
  if not found then
    raise exception 'not_found';
  end if;
  options := coalesce(options, '[]');
  items := coalesce(items, '[]');
  if jsonb_typeof(options) is distinct from 'array' or jsonb_typeof(items) is distinct from 'array'
     or jsonb_array_length(options) > 500 or jsonb_array_length(items) > 1000
     or (drink is not null and jsonb_typeof(drink) is distinct from 'object') then
    raise exception 'invalid_selection';
  end if;
  begin
    perform count((o->>'id')::uuid) + count((o->>'selected')::boolean) from jsonb_array_elements(options) o;
    perform count((i->>'id')::uuid) + count((i->>'selected')::boolean) from jsonb_array_elements(items) i;
    perform nullif(drink->>'coffee_food_id', '')::uuid, nullif(drink->>'milk_food_id', '')::uuid,
      nullif(drink->>'milk_g', '')::numeric;
  exception when others then
    raise exception 'invalid_selection';
  end;
  if exists (select 1 from jsonb_array_elements(options) o where o->>'selected' is null)
     or exists (select 1 from jsonb_array_elements(items) i where i->>'selected' is null) then
    raise exception 'invalid_selection';
  end if;

  -- Opciones y elementos tienen que ser de esta dieta (y los elementos, de un grupo de «o»).
  if exists (
    select 1 from jsonb_array_elements(options) o
    where not exists (
      select 1 from public.diet_options op
      join public.diet_slots s on s.household_id = op.household_id and s.id = op.slot_id
      where op.household_id = hid and op.id = (o->>'id')::uuid and s.diet_id = diet)
  ) or exists (
    select 1 from jsonb_array_elements(items) x
    where not exists (
      select 1 from public.diet_option_items i
      join public.diet_options op on op.household_id = i.household_id and op.id = i.option_id
      join public.diet_slots s on s.household_id = op.household_id and s.id = op.slot_id
      where i.household_id = hid and i.id = (x->>'id')::uuid and i.alt_group is not null and s.diet_id = diet)
  ) then
    raise exception 'invalid_selection';
  end if;

  update public.diet_options op set selected = (o->>'selected')::boolean
  from jsonb_array_elements(options) o
  where op.household_id = hid and op.id = (o->>'id')::uuid;

  update public.diet_option_items i set selected = (x->>'selected')::boolean
  from jsonb_array_elements(items) x
  where i.household_id = hid and i.id = (x->>'id')::uuid;

  if exists (
    select 1 from public.diet_slots s
    where s.household_id = hid and s.diet_id = diet and not s.is_free
      and not exists (select 1 from public.diet_options op where op.household_id = hid and op.slot_id = s.id and op.selected)
  ) or exists (
    select 1 from public.diet_option_items i
    join public.diet_options op on op.household_id = i.household_id and op.id = i.option_id
    join public.diet_slots s on s.household_id = op.household_id and s.id = op.slot_id
    where i.household_id = hid and s.diet_id = diet and i.alt_group is not null
    group by i.option_id, i.alt_group
    having count(*) filter (where i.selected) <> 1
  ) then
    raise exception 'invalid_selection';
  end if;

  if drink is not null then
    if (nullif(drink->>'coffee_food_id', '') is not null and not exists (
          select 1 from public.foods f where f.household_id = hid and f.id = (drink->>'coffee_food_id')::uuid))
       or (nullif(drink->>'milk_food_id', '') is not null and not exists (
          select 1 from public.foods f where f.household_id = hid and f.id = (drink->>'milk_food_id')::uuid))
       or coalesce(nullif(drink->>'milk_g', '')::numeric, 150) not between 1 and 1000 then
      raise exception 'invalid_selection';
    end if;
    update public.diets d set
      breakfast_coffee_food_id = nullif(drink->>'coffee_food_id', '')::uuid,
      breakfast_milk_food_id = nullif(drink->>'milk_food_id', '')::uuid,
      breakfast_milk_g = coalesce(nullif(drink->>'milk_g', '')::numeric, 150)
    where d.household_id = hid and d.id = diet;
  end if;
end;
$$;
revoke execute on function public.set_diet_choices(uuid, uuid, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.set_diet_choices(uuid, uuid, jsonb, jsonb, jsonb) to authenticated;

-- import_diet v2: la v1 (diets.sql) más las marcas, los «o», el café con leche y la «Conservación» (que antes
-- se perdía al importar). Un payload sin los campos nuevos sigue valiendo: todo marcado y 150 g de leche.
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
    fat_100g, default_store, default_location, is_pantry_staple, max_serving_g, keeping)
  select (f->>'id')::uuid, hid, trim(f->>'name'), (f->>'category')::public.food_category,
    (f->>'kcal_100g')::numeric, (f->>'protein_100g')::numeric, (f->>'carbs_100g')::numeric,
    (f->>'fat_100g')::numeric, (f->>'default_store')::public.store_kind,
    (f->>'default_location')::public.storage_location,
    coalesce((f->>'is_pantry_staple')::boolean, false), nullif(f->>'max_serving_g', '')::numeric,
    coalesce(nullif(f->>'keeping', '')::public.food_keeping, 'freezes')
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
    breakfast_coffee_food_id, breakfast_milk_food_id, breakfast_milk_g)
  values (hid, trim(payload->'diet'->>'name'), (payload->'diet'->>'starts_on')::date,
    (payload->'diet'->>'first_meal')::public.meal_type, weeks,
    nullif(payload->'diet'->>'breakfast_coffee_food_id', '')::uuid,
    nullif(payload->'diet'->>'breakfast_milk_food_id', '')::uuid,
    coalesce(nullif(payload->'diet'->>'breakfast_milk_g', '')::numeric, 150))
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
