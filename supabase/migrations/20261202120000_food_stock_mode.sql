-- Fase 24 (A): alimentos «a ojo». Cuentan en macros y en la compra, pero no restan stock al confirmar.
-- 'by_pack': stock en gramos y envases que solo baja con «Se acabó». 'presence': solo «hay / no hay» (food_presence).
create type public.food_stock_mode as enum ('weighed', 'by_pack', 'presence');
alter table public.foods add column stock_mode public.food_stock_mode not null default 'weighed';

-- «Hay / no hay» de los alimentos 'presence'. Fuera del libro de movimientos: aquí no hay gramos.
-- list_week = lunes de la semana de compra si lo puso «comprado» en la lista (null = a mano).
create table public.food_presence (
  household_id uuid not null references public.households on delete cascade,
  food_id uuid not null,
  in_stock boolean not null,
  list_week date,
  changed_at timestamptz not null default now(),
  changed_by uuid references auth.users on delete set null,
  -- La clave primaria empieza por household_id: sirve de índice por casa y para la FK compuesta.
  primary key (household_id, food_id),
  constraint food_presence_food_fkey foreign key (household_id, food_id)
    references public.foods (household_id, id) on delete cascade,
  constraint food_presence_week_check check (list_week is null or extract(isodow from list_week) = 1)
);
alter table public.food_presence enable row level security;
create policy "food_presence: miembros leen" on public.food_presence for select to authenticated
  using ((select private.is_household_member(household_id)));
revoke insert, update, delete, truncate on public.food_presence from anon, authenticated;
grant select on public.food_presence to authenticated;

create or replace function public.set_food_presence(hid uuid, food uuid, present boolean, week date default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if present is null or (week is not null and (not present or extract(isodow from week) <> 1)) then
    raise exception 'invalid_presence';
  end if;
  perform 1 from public.foods f where f.id = food and f.household_id = hid and f.stock_mode = 'presence';
  if not found then
    raise exception 'invalid_presence';
  end if;
  insert into public.food_presence (household_id, food_id, in_stock, list_week, changed_at, changed_by)
  values (hid, food, present, week, now(), (select auth.uid()))
  on conflict (household_id, food_id) do update
    set in_stock = excluded.in_stock, list_week = excluded.list_week,
        changed_at = excluded.changed_at, changed_by = excluded.changed_by;
end;
$$;
revoke execute on function public.set_food_presence(uuid, uuid, boolean, date) from public, anon;
grant execute on function public.set_food_presence(uuid, uuid, boolean, date) to authenticated;

-- save_food v7: la v6 íntegra, más stock_mode (al actualizar, clave ausente = no tocar).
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
        purchase_step_g, mercadona_product_id, keeping, stock_mode)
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
        coalesce(nullif(food->>'stock_mode', '')::public.food_stock_mode, 'weighed'))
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

-- create or replace conserva los permisos, pero se repiten para que la migración se lea sola.
revoke execute on function public.save_food(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_food(uuid, jsonb, jsonb) to authenticated;
