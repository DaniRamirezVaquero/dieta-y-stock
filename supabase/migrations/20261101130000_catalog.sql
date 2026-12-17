-- Fase 3: catálogo de alimentos, unidades caseras y biblioteca de platos.
--
-- Regla de permisos: el catálogo es un dato compartido de la casa, así que lo edita
-- cualquier miembro (private.is_household_member). is_household_admin queda solo para
-- ajustes globales (nombre, invitación, miembros).

create type public.food_category as enum ('protein', 'carb', 'other');
create type public.store_kind as enum ('greengrocer', 'butcher', 'mercadona', 'other');
create type public.storage_location as enum ('pantry', 'fridge', 'freezer');
create type public.ingredient_role as enum ('main_protein', 'main_carb', 'peripheral', 'staple');
create type public.quantity_basis as enum ('serving', 'batch');

create table public.foods (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  category public.food_category not null,
  kcal_100g numeric(5,1) not null check (kcal_100g between 0 and 900),
  protein_100g numeric(4,1) not null check (protein_100g between 0 and 100),
  carbs_100g numeric(4,1) not null check (carbs_100g between 0 and 100),
  fat_100g numeric(4,1) not null check (fat_100g between 0 and 100),
  default_store public.store_kind not null,
  default_location public.storage_location not null,
  is_pantry_staple boolean not null default false,
  max_serving_g numeric(5,1) check (max_serving_g > 0 and max_serving_g <= 2000),
  created_at timestamptz not null default now(),
  constraint foods_macros_le_100 check (protein_100g + carbs_100g + fat_100g <= 100),
  constraint foods_household_id_key unique (household_id, id)
);
-- (household_id, lower(name)) ya cubre las búsquedas por household_id.
create unique index foods_household_name_key on public.foods (household_id, lower(name));

create table public.food_units (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  food_id uuid not null,
  name text not null check (char_length(name) between 1 and 30),
  grams numeric(6,1) not null check (grams > 0 and grams <= 5000),
  constraint food_units_food_fkey foreign key (household_id, food_id)
    references public.foods (household_id, id) on delete cascade,
  constraint food_units_food_id_key unique (food_id, id)
);
create unique index food_units_food_name_key on public.food_units (food_id, lower(name));
create index food_units_household_id_idx on public.food_units (household_id);

create table public.dishes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  batch_friendly boolean not null default false,
  fridge_days smallint not null default 3 check (fridge_days between 1 and 14),
  created_at timestamptz not null default now(),
  constraint dishes_household_id_key unique (household_id, id)
);
create unique index dishes_household_name_key on public.dishes (household_id, lower(name));

create table public.dish_ingredients (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  dish_id uuid not null,
  food_id uuid not null,
  role public.ingredient_role not null,
  amount numeric(6,2),
  unit_id uuid,
  basis public.quantity_basis,
  counts_kcal boolean not null default false,
  position smallint not null default 0,
  constraint dish_ingredients_dish_fkey foreign key (household_id, dish_id)
    references public.dishes (household_id, id) on delete cascade,
  -- NO ACTION (por defecto), no RESTRICT: se comprueba al final de la sentencia y deja
  -- borrar el hogar en cascada; borrar un alimento usado da 23503.
  constraint dish_ingredients_food_fkey foreign key (household_id, food_id)
    references public.foods (household_id, id),
  constraint dish_ingredients_unit_fkey foreign key (food_id, unit_id)
    references public.food_units (food_id, id),
  constraint dish_ingredients_dish_food_key unique (dish_id, food_id),
  constraint dish_ingredients_amount_by_role check (
    (role in ('main_protein', 'main_carb') and amount is null and unit_id is null and basis is null)
    or (role = 'peripheral' and amount is not null and amount > 0 and basis is not null)
    or (role = 'staple' and basis is null and (amount is null or amount > 0))
  )
);
create unique index dish_ingredients_one_main_protein on public.dish_ingredients (dish_id) where role = 'main_protein';
create unique index dish_ingredients_one_main_carb on public.dish_ingredients (dish_id) where role = 'main_carb';
create index dish_ingredients_household_id_idx on public.dish_ingredients (household_id);
create index dish_ingredients_food_idx on public.dish_ingredients (household_id, food_id);
create index dish_ingredients_unit_idx on public.dish_ingredients (food_id, unit_id);

alter table public.foods enable row level security;
alter table public.food_units enable row level security;
alter table public.dishes enable row level security;
alter table public.dish_ingredients enable row level security;

create policy "Miembros ven los alimentos" on public.foods
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros crean alimentos" on public.foods
  for insert to authenticated with check ((select private.is_household_member(household_id)));
create policy "Miembros editan alimentos" on public.foods
  for update to authenticated
  using ((select private.is_household_member(household_id)))
  with check ((select private.is_household_member(household_id)));
create policy "Miembros borran alimentos" on public.foods
  for delete to authenticated using ((select private.is_household_member(household_id)));

create policy "Miembros ven las unidades" on public.food_units
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros crean unidades" on public.food_units
  for insert to authenticated with check ((select private.is_household_member(household_id)));
create policy "Miembros editan unidades" on public.food_units
  for update to authenticated
  using ((select private.is_household_member(household_id)))
  with check ((select private.is_household_member(household_id)));
create policy "Miembros borran unidades" on public.food_units
  for delete to authenticated using ((select private.is_household_member(household_id)));

create policy "Miembros ven los platos" on public.dishes
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros crean platos" on public.dishes
  for insert to authenticated with check ((select private.is_household_member(household_id)));
create policy "Miembros editan platos" on public.dishes
  for update to authenticated
  using ((select private.is_household_member(household_id)))
  with check ((select private.is_household_member(household_id)));
create policy "Miembros borran platos" on public.dishes
  for delete to authenticated using ((select private.is_household_member(household_id)));

create policy "Miembros ven los ingredientes" on public.dish_ingredients
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros crean ingredientes" on public.dish_ingredients
  for insert to authenticated with check ((select private.is_household_member(household_id)));
create policy "Miembros editan ingredientes" on public.dish_ingredients
  for update to authenticated
  using ((select private.is_household_member(household_id)))
  with check ((select private.is_household_member(household_id)));
create policy "Miembros borran ingredientes" on public.dish_ingredients
  for delete to authenticated using ((select private.is_household_member(household_id)));

revoke all on public.foods from anon, authenticated;
revoke all on public.food_units from anon, authenticated;
revoke all on public.dishes from anon, authenticated;
revoke all on public.dish_ingredients from anon, authenticated;
grant select, insert, update, delete on public.foods to authenticated;
grant select, insert, update, delete on public.food_units to authenticated;
grant select, insert, update, delete on public.dishes to authenticated;
grant select, insert, update, delete on public.dish_ingredients to authenticated;

-- Guardado atómico de un alimento con sus unidades caseras. security invoker: RLS se aplica
-- dentro; la comprobación explícita da un error claro en vez de «0 filas».
create function public.save_food(hid uuid, food jsonb, units jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  fid uuid;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;

  if food->>'id' is null then
    insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g,
      fat_100g, default_store, default_location, is_pantry_staple, max_serving_g)
    values (hid, trim(food->>'name'), (food->>'category')::public.food_category,
      (food->>'kcal_100g')::numeric, (food->>'protein_100g')::numeric,
      (food->>'carbs_100g')::numeric, (food->>'fat_100g')::numeric,
      (food->>'default_store')::public.store_kind,
      (food->>'default_location')::public.storage_location,
      coalesce((food->>'is_pantry_staple')::boolean, false),
      nullif(food->>'max_serving_g', '')::numeric)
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
      max_serving_g = nullif(food->>'max_serving_g', '')::numeric
    where f.id = (food->>'id')::uuid and f.household_id = hid
    returning f.id into fid;
    if fid is null then
      raise exception 'not_found';
    end if;
  end if;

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

  return fid;
end;
$$;

-- Guardado atómico de un plato con sus ingredientes (se reemplazan todos).
create function public.save_dish(hid uuid, dish jsonb, ingredients jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  did uuid;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;

  if dish->>'id' is null then
    insert into public.dishes (household_id, name, batch_friendly, fridge_days)
    values (hid, trim(dish->>'name'), coalesce((dish->>'batch_friendly')::boolean, false),
      (dish->>'fridge_days')::smallint)
    returning id into did;
  else
    update public.dishes d set
      name = trim(dish->>'name'),
      batch_friendly = coalesce((dish->>'batch_friendly')::boolean, false),
      fridge_days = (dish->>'fridge_days')::smallint
    where d.id = (dish->>'id')::uuid and d.household_id = hid
    returning d.id into did;
    if did is null then
      raise exception 'not_found';
    end if;
  end if;

  delete from public.dish_ingredients di where di.dish_id = did;

  insert into public.dish_ingredients (household_id, dish_id, food_id, role, amount, unit_id,
    basis, counts_kcal, position)
  select hid, did, (i.item->>'food_id')::uuid, (i.item->>'role')::public.ingredient_role,
    nullif(i.item->>'amount', '')::numeric, nullif(i.item->>'unit_id', '')::uuid,
    nullif(i.item->>'basis', '')::public.quantity_basis,
    coalesce((i.item->>'counts_kcal')::boolean, false), (i.ord - 1)::smallint
  from jsonb_array_elements(ingredients) with ordinality as i(item, ord);

  return did;
end;
$$;

revoke execute on function public.save_food(uuid, jsonb, jsonb) from public, anon;
revoke execute on function public.save_dish(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_food(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.save_dish(uuid, jsonb, jsonb) to authenticated;
