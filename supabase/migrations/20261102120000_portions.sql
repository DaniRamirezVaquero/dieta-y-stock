-- Fase 5: paso práctico de ración por alimento y ajustes de reparto y batido por persona.
alter table public.foods
  add column portion_step_g numeric(5,1) check (portion_step_g > 0 and portion_step_g <= 500),
  add column portion_unit_id uuid,
  -- Borrar la unidad deja el alimento sin ración por unidades (save_food borra las unidades que quitas).
  add constraint foods_portion_unit_fkey foreign key (id, portion_unit_id)
    references public.food_units (food_id, id) on delete set null (portion_unit_id),
  add constraint foods_portion_step_or_unit check (portion_step_g is null or portion_unit_id is null);
-- Sin índice propio para esta FK: la PK de foods (id) ya cubre la búsqueda al borrar una unidad.

alter table public.person_profiles
  add column lunch_share_pct numeric(4,1) not null default 55 check (lunch_share_pct between 20 and 80),
  add column shake_enabled boolean not null default false,
  add column shake_meal public.meal_type not null default 'snack' check (shake_meal in ('mid_morning', 'snack')),
  add column shake_food_id uuid,
  add column shake_dose_g numeric(4,1) not null default 30 check (shake_dose_g between 5 and 100),
  add constraint person_profiles_shake_food_fkey foreign key (household_id, shake_food_id)
    references public.foods (household_id, id) on delete set null (shake_food_id);
-- Sin check «batido activo ⇒ alimento»: el set null al borrar la whey lo violaría. Lo valida el cliente
-- y el motor trata shake_food_id null como «sin batido».
create index person_profiles_shake_food_idx on public.person_profiles (household_id, shake_food_id)
  where shake_food_id is not null;

grant update (lunch_share_pct, shake_enabled, shake_meal, shake_food_id, shake_dose_g)
  on public.person_profiles to authenticated;

-- Misma función que en la fase 3 con el paso de ración. La unidad de ración llega por nombre
-- (las unidades nuevas aún no tienen id en el cliente) y se enlaza tras guardar las unidades.
create or replace function public.save_food(hid uuid, food jsonb, units jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  fid uuid;
  unit_name text := nullif(trim(food->>'portion_unit'), '');
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;

  if food->>'id' is null then
    insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g,
      fat_100g, default_store, default_location, is_pantry_staple, max_serving_g, portion_step_g)
    values (hid, trim(food->>'name'), (food->>'category')::public.food_category,
      (food->>'kcal_100g')::numeric, (food->>'protein_100g')::numeric,
      (food->>'carbs_100g')::numeric, (food->>'fat_100g')::numeric,
      (food->>'default_store')::public.store_kind,
      (food->>'default_location')::public.storage_location,
      coalesce((food->>'is_pantry_staple')::boolean, false),
      nullif(food->>'max_serving_g', '')::numeric,
      case when unit_name is null then nullif(food->>'portion_step_g', '')::numeric end)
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
      portion_unit_id = null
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

  if unit_name is not null then
    update public.foods f set portion_unit_id = (
      select fu.id from public.food_units fu
      where fu.food_id = fid and lower(fu.name) = lower(unit_name)
    ) where f.id = fid;
    if (select f.portion_unit_id from public.foods f where f.id = fid) is null then
      raise exception 'portion_unit_missing';
    end if;
  end if;

  return fid;
end;
$$;

revoke execute on function public.save_food(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_food(uuid, jsonb, jsonb) to authenticated;
