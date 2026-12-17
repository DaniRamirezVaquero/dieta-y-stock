-- Fase 4: dietas importadas. Una dieta tiene bloques (comida × semana × día, o semana/día nulos =
-- «todos los días»), cada bloque sus opciones alternativas y cada opción sus elementos: un plato de la
-- biblioteca o un alimento con cantidad fija. Si una comida tiene bloque «todos los días» y bloque de
-- un día concreto, manda el del día (fase 6).
--
-- Regla de permisos: dato compartido de la casa → lo escribe cualquier miembro.

create type public.meal_type as enum ('breakfast', 'mid_morning', 'lunch', 'snack', 'dinner');

create table public.diets (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  -- Vigencia: desde starts_on en first_meal hasta el día anterior al starts_on de la siguiente dieta.
  starts_on date not null check (starts_on >= '2000-01-01'),
  first_meal public.meal_type not null default 'breakfast',
  rotation_weeks smallint not null default 1 check (rotation_weeks between 1 and 4),
  created_at timestamptz not null default now(),
  constraint diets_household_id_key unique (household_id, id)
);
-- También cubre las búsquedas por household_id.
create unique index diets_household_start_key on public.diets (household_id, starts_on);

create table public.diet_slots (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  diet_id uuid not null,
  meal public.meal_type not null,
  week smallint check (week between 1 and 4),
  -- ISO: 1 = lunes … 7 = domingo.
  weekday smallint check (weekday between 1 and 7),
  is_free boolean not null default false,
  constraint diet_slots_diet_fkey foreign key (household_id, diet_id)
    references public.diets (household_id, id) on delete cascade,
  constraint diet_slots_household_id_key unique (household_id, id),
  constraint diet_slots_day_pair check ((week is null) = (weekday is null))
);
create unique index diet_slots_key on public.diet_slots (diet_id, meal, coalesce(week, 0), coalesce(weekday, 0));
create index diet_slots_household_diet_idx on public.diet_slots (household_id, diet_id);

create table public.diet_options (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  slot_id uuid not null,
  position smallint not null default 0,
  name text not null check (char_length(name) between 1 and 120),
  description text check (char_length(description) <= 500),
  constraint diet_options_slot_fkey foreign key (household_id, slot_id)
    references public.diet_slots (household_id, id) on delete cascade,
  constraint diet_options_household_id_key unique (household_id, id)
);
create index diet_options_household_slot_idx on public.diet_options (household_id, slot_id);

create table public.diet_option_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  option_id uuid not null,
  dish_id uuid,
  food_id uuid,
  amount numeric(6,2) check (amount > 0),
  unit_id uuid,
  position smallint not null default 0,
  constraint diet_option_items_option_fkey foreign key (household_id, option_id)
    references public.diet_options (household_id, id) on delete cascade,
  -- NO ACTION (como dish_ingredients_food_fkey): borrar un plato o alimento usado por una dieta da 23503.
  constraint diet_option_items_dish_fkey foreign key (household_id, dish_id)
    references public.dishes (household_id, id),
  constraint diet_option_items_food_fkey foreign key (household_id, food_id)
    references public.foods (household_id, id),
  constraint diet_option_items_unit_fkey foreign key (food_id, unit_id)
    references public.food_units (food_id, id),
  constraint diet_option_items_target check ((dish_id is null) <> (food_id is null)),
  -- La cantidad de un plato la calcula la app; la unidad necesita cantidad.
  constraint diet_option_items_amount check (
    (dish_id is null or (amount is null and unit_id is null)) and (unit_id is null or amount is not null)
  )
);
create index diet_option_items_household_option_idx on public.diet_option_items (household_id, option_id);
create index diet_option_items_dish_idx on public.diet_option_items (household_id, dish_id);
create index diet_option_items_food_idx on public.diet_option_items (household_id, food_id);
create index diet_option_items_unit_idx on public.diet_option_items (food_id, unit_id);

alter table public.diets enable row level security;
alter table public.diet_slots enable row level security;
alter table public.diet_options enable row level security;
alter table public.diet_option_items enable row level security;

create policy "Miembros ven las dietas" on public.diets
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros crean dietas" on public.diets
  for insert to authenticated with check ((select private.is_household_member(household_id)));
create policy "Miembros editan dietas" on public.diets
  for update to authenticated
  using ((select private.is_household_member(household_id)))
  with check ((select private.is_household_member(household_id)));
create policy "Miembros borran dietas" on public.diets
  for delete to authenticated using ((select private.is_household_member(household_id)));

create policy "Miembros ven los bloques" on public.diet_slots
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros crean bloques" on public.diet_slots
  for insert to authenticated with check ((select private.is_household_member(household_id)));
create policy "Miembros editan bloques" on public.diet_slots
  for update to authenticated
  using ((select private.is_household_member(household_id)))
  with check ((select private.is_household_member(household_id)));
create policy "Miembros borran bloques" on public.diet_slots
  for delete to authenticated using ((select private.is_household_member(household_id)));

create policy "Miembros ven las opciones" on public.diet_options
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros crean opciones" on public.diet_options
  for insert to authenticated with check ((select private.is_household_member(household_id)));
create policy "Miembros editan opciones" on public.diet_options
  for update to authenticated
  using ((select private.is_household_member(household_id)))
  with check ((select private.is_household_member(household_id)));
create policy "Miembros borran opciones" on public.diet_options
  for delete to authenticated using ((select private.is_household_member(household_id)));

create policy "Miembros ven los elementos" on public.diet_option_items
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros crean elementos" on public.diet_option_items
  for insert to authenticated with check ((select private.is_household_member(household_id)));
create policy "Miembros editan elementos" on public.diet_option_items
  for update to authenticated
  using ((select private.is_household_member(household_id)))
  with check ((select private.is_household_member(household_id)));
create policy "Miembros borran elementos" on public.diet_option_items
  for delete to authenticated using ((select private.is_household_member(household_id)));

revoke all on public.diets from anon, authenticated;
revoke all on public.diet_slots from anon, authenticated;
revoke all on public.diet_options from anon, authenticated;
revoke all on public.diet_option_items from anon, authenticated;
grant select, insert, update, delete on public.diets to authenticated;
grant select, insert, update, delete on public.diet_slots to authenticated;
grant select, insert, update, delete on public.diet_options to authenticated;
grant select, insert, update, delete on public.diet_option_items to authenticated;

-- Pasos breves del plato (la ficha de cocina que los muestra es de la fase 5). Como mucho 8, de 1 a 200
-- caracteres cada uno; la función existe porque un check no admite subconsultas.
create function private.dish_steps_valid(steps text[]) returns boolean
language sql immutable set search_path = '' as $$
  select cardinality(steps) <= 8
    and not exists (select 1 from unnest(steps) s where s is null or char_length(s) not between 1 and 200);
$$;
alter table public.dishes add column steps text[] not null default '{}';
alter table public.dishes add constraint dishes_steps_check check (private.dish_steps_valid(steps));

-- Varias principales por plato (revuelto de huevo y gambas): cada una lleva el % del macro del plato
-- (proteína o hidrato) que aporta. Solo cuenta en main_protein/main_carb; en el resto se queda en 100.
-- El default 100 deja válidos los platos existentes y el catálogo inicial.
drop index public.dish_ingredients_one_main_protein;
drop index public.dish_ingredients_one_main_carb;
alter table public.dish_ingredients
  add column share_pct numeric(5,2) not null default 100 check (share_pct > 0 and share_pct <= 100);

-- Rango por ración de cada principal EN ESE PLATO (el pollo de unas lentejas no es el de un pollo a la plancha),
-- en gramos del alimento tal como está en el catálogo (legumbres y arroz en crudo). Lo usa el motor de la fase 5.
alter table public.dish_ingredients
  add column min_amount numeric(6,2),
  add column max_amount numeric(6,2),
  add constraint dish_ingredients_range_main_only
    check (role in ('main_protein', 'main_carb') or (min_amount is null and max_amount is null)),
  add constraint dish_ingredients_range_values check (
    (min_amount is null or (min_amount > 0 and min_amount <= 1000))
    and (max_amount is null or (max_amount > 0 and max_amount <= 1000))
    and (min_amount is null or max_amount is null or max_amount >= min_amount)
  );

-- Para cada papel principal presente, los porcentajes suman 100 (tolerancia ±0,5). Un % ausente vale 100.
create function private.dish_shares_valid(ingredients jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select not exists (
    select 1 from jsonb_array_elements(ingredients) i
    where i->>'role' in ('main_protein', 'main_carb')
    group by i->>'role'
    having abs(sum(coalesce(nullif(i->>'share_pct', '')::numeric, 100)) - 100) > 0.5
  );
$$;

-- save_dish (fase 3) guarda también los pasos y los porcentajes. Si el JSON no trae `steps`, los que hay se conservan.
create or replace function public.save_dish(hid uuid, dish jsonb, ingredients jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  did uuid;
  new_steps text[] := array(select trim(s) from jsonb_array_elements_text(coalesce(dish->'steps', '[]')) s);
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;

  if not private.dish_shares_valid(coalesce(ingredients, '[]')) then
    raise exception 'invalid_shares';
  end if;

  if dish->>'id' is null then
    insert into public.dishes (household_id, name, batch_friendly, fridge_days, steps)
    values (hid, trim(dish->>'name'), coalesce((dish->>'batch_friendly')::boolean, false),
      (dish->>'fridge_days')::smallint, new_steps)
    returning id into did;
  else
    update public.dishes d set
      name = trim(dish->>'name'),
      batch_friendly = coalesce((dish->>'batch_friendly')::boolean, false),
      fridge_days = (dish->>'fridge_days')::smallint,
      steps = case when dish ? 'steps' then new_steps else d.steps end
    where d.id = (dish->>'id')::uuid and d.household_id = hid
    returning d.id into did;
    if did is null then
      raise exception 'not_found';
    end if;
  end if;

  delete from public.dish_ingredients di where di.dish_id = did;

  insert into public.dish_ingredients (household_id, dish_id, food_id, role, amount, unit_id,
    basis, counts_kcal, position, share_pct, min_amount, max_amount)
  select hid, did, (i.item->>'food_id')::uuid, (i.item->>'role')::public.ingredient_role,
    nullif(i.item->>'amount', '')::numeric, nullif(i.item->>'unit_id', '')::uuid,
    nullif(i.item->>'basis', '')::public.quantity_basis,
    coalesce((i.item->>'counts_kcal')::boolean, false), (i.ord - 1)::smallint,
    case when i.item->>'role' in ('main_protein', 'main_carb')
      then coalesce(nullif(i.item->>'share_pct', '')::numeric, 100) else 100 end,
    nullif(i.item->>'min_amount', '')::numeric, nullif(i.item->>'max_amount', '')::numeric
  from jsonb_array_elements(ingredients) with ordinality as i(item, ord);

  return did;
end;
$$;

-- Importación atómica: alimentos, unidades y platos nuevos + la dieta con sus bloques, opciones y
-- elementos. Los ids de lo nuevo vienen del cliente (uuid), así lo nuevo se referencia sin mapear claves.
-- security invoker: RLS y las FK compuestas impiden tocar o referenciar otra casa.
create function public.import_diet(hid uuid, payload jsonb) returns uuid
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

  insert into public.foods (id, household_id, name, category, kcal_100g, protein_100g, carbs_100g,
    fat_100g, default_store, default_location, is_pantry_staple, max_serving_g)
  select (f->>'id')::uuid, hid, trim(f->>'name'), (f->>'category')::public.food_category,
    (f->>'kcal_100g')::numeric, (f->>'protein_100g')::numeric, (f->>'carbs_100g')::numeric,
    (f->>'fat_100g')::numeric, (f->>'default_store')::public.store_kind,
    (f->>'default_location')::public.storage_location,
    coalesce((f->>'is_pantry_staple')::boolean, false), nullif(f->>'max_serving_g', '')::numeric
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

  insert into public.diets (household_id, name, starts_on, first_meal, rotation_weeks)
  values (hid, trim(payload->'diet'->>'name'), (payload->'diet'->>'starts_on')::date,
    (payload->'diet'->>'first_meal')::public.meal_type, weeks)
  returning id into did;

  insert into public.diet_slots (id, household_id, diet_id, meal, week, weekday, is_free)
  select (s->>'id')::uuid, hid, did, (s->>'meal')::public.meal_type, (s->>'week')::smallint,
    (s->>'weekday')::smallint, coalesce((s->>'is_free')::boolean, false)
  from jsonb_array_elements(payload->'diet'->'slots') s;

  insert into public.diet_options (id, household_id, slot_id, position, name, description)
  select (o.item->>'id')::uuid, hid, (s->>'id')::uuid, (o.ord - 1)::smallint, trim(o.item->>'name'),
    nullif(trim(o.item->>'description'), '')
  from jsonb_array_elements(payload->'diet'->'slots') s,
    jsonb_array_elements(coalesce(s->'options', '[]')) with ordinality as o(item, ord);

  insert into public.diet_option_items (household_id, option_id, dish_id, food_id, amount, unit_id, position)
  select hid, (o->>'id')::uuid, nullif(i.item->>'dish_id', '')::uuid, nullif(i.item->>'food_id', '')::uuid,
    nullif(i.item->>'amount', '')::numeric, nullif(i.item->>'unit_id', '')::uuid, (i.ord - 1)::smallint
  from jsonb_array_elements(payload->'diet'->'slots') s,
    jsonb_array_elements(coalesce(s->'options', '[]')) o,
    jsonb_array_elements(o->'items') with ordinality as i(item, ord);

  return did;
end;
$$;

revoke execute on function public.import_diet(uuid, jsonb) from public, anon;
grant execute on function public.import_diet(uuid, jsonb) to authenticated;
