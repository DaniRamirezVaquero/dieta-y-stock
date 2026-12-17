-- Fase 6: planificación semanal. Solo se guardan las desviaciones: la opción elegida de una comida
-- (sin fila = la primera del bloque), quién come fuera y las tandas aceptadas. Qué dieta y qué bloque
-- tocan cada día lo calcula la app con la vigencia de la fase 4 (src/lib/planResolve.ts).
--
-- Regla de permisos: dato compartido de la casa → lo escribe cualquier miembro.

create table public.plan_choices (
  household_id uuid not null references public.households (id) on delete cascade,
  plan_date date not null,
  meal public.meal_type not null,
  option_id uuid not null,
  updated_at timestamptz not null default now(),
  primary key (household_id, plan_date, meal),
  -- Si se borra la dieta, sus elecciones desaparecen y la comida vuelve a la opción por defecto.
  constraint plan_choices_option_fkey foreign key (household_id, option_id)
    references public.diet_options (household_id, id) on delete cascade
);
create index plan_choices_option_idx on public.plan_choices (household_id, option_id);

-- Sin FK directa a households: con ella PostgREST vería plan_away como tabla puente entre households y
-- household_members y `households(name)` en fetchMyMembership pasaría a ser ambiguo (PGRST201). La casa
-- sigue garantizada por la FK compuesta y el borrado de la casa llega en cascada por household_members.
create table public.plan_away (
  household_id uuid not null,
  plan_date date not null,
  meal public.meal_type not null,
  user_id uuid not null,
  primary key (household_id, plan_date, meal, user_id),
  constraint plan_away_member_fkey foreign key (household_id, user_id)
    references public.household_members (household_id, user_id) on delete cascade
);
create index plan_away_member_idx on public.plan_away (household_id, user_id);

create table public.cooking_batches (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  dish_id uuid not null,
  cook_on date not null,
  created_at timestamptz not null default now(),
  constraint cooking_batches_household_id_key unique (household_id, id),
  -- NO ACTION, como diet_option_items_dish_fkey: un plato con tanda no se borra.
  constraint cooking_batches_dish_fkey foreign key (household_id, dish_id)
    references public.dishes (household_id, id)
);
create index cooking_batches_dish_idx on public.cooking_batches (household_id, dish_id);

-- Una comida está como mucho en una tanda (la clave primaria lo garantiza).
create table public.cooking_batch_meals (
  household_id uuid not null references public.households (id) on delete cascade,
  batch_id uuid not null,
  plan_date date not null,
  meal public.meal_type not null,
  primary key (household_id, plan_date, meal),
  constraint cooking_batch_meals_batch_fkey foreign key (household_id, batch_id)
    references public.cooking_batches (household_id, id) on delete cascade
);
create index cooking_batch_meals_batch_idx on public.cooking_batch_meals (household_id, batch_id);

alter table public.plan_choices enable row level security;
alter table public.plan_away enable row level security;
alter table public.cooking_batches enable row level security;
alter table public.cooking_batch_meals enable row level security;

create policy "Miembros ven las elecciones" on public.plan_choices
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros borran elecciones" on public.plan_choices
  for delete to authenticated using ((select private.is_household_member(household_id)));

create policy "Miembros ven las ausencias" on public.plan_away
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros crean ausencias" on public.plan_away
  for insert to authenticated with check ((select private.is_household_member(household_id)));
create policy "Miembros editan ausencias" on public.plan_away
  for update to authenticated
  using ((select private.is_household_member(household_id)))
  with check ((select private.is_household_member(household_id)));
create policy "Miembros borran ausencias" on public.plan_away
  for delete to authenticated using ((select private.is_household_member(household_id)));

create policy "Miembros ven las tandas" on public.cooking_batches
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros borran tandas" on public.cooking_batches
  for delete to authenticated using ((select private.is_household_member(household_id)));

create policy "Miembros ven las comidas de tanda" on public.cooking_batch_meals
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros borran comidas de tanda" on public.cooking_batch_meals
  for delete to authenticated using ((select private.is_household_member(household_id)));

revoke all on public.plan_choices from anon, authenticated;
revoke all on public.plan_away from anon, authenticated;
revoke all on public.cooking_batches from anon, authenticated;
revoke all on public.cooking_batch_meals from anon, authenticated;
grant select, insert, update, delete on public.plan_away to authenticated;
-- Elecciones y tandas se escriben solo por RPC (save_plan, create_cooking_batch), que validan las reglas.
-- Desde la API solo se leen y se borran (deshacer una tanda).
grant select, delete on public.plan_choices to authenticated;
grant select, delete on public.cooking_batches to authenticated;
grant select, delete on public.cooking_batch_meals to authenticated;


-- Lista de {plan_date, meal} válida: un array de como mucho `max_entries` objetos, con fecha y comida
-- reconocibles y sin repetir la misma comida.
create function private.plan_entries_valid(entries jsonb, max_entries int default 100)
returns boolean language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(entries) is distinct from 'array' or jsonb_array_length(entries) > max_entries then
    return false;
  end if;
  return not exists (
      select 1 from jsonb_array_elements(entries) e
      where jsonb_typeof(e) <> 'object'
        or (e->>'plan_date')::date is null or (e->>'meal')::public.meal_type is null
    )
    and (select count(*) = count(distinct ((e->>'plan_date')::date)::text || '|' || (e->>'meal'))
         from jsonb_array_elements(entries) e);
exception when others then
  return false; -- fecha o comida con formato inválido
end;
$$;

-- Guarda elecciones de opción y saca de su tanda las comidas que dejan de llevar el plato.
-- choices: [{plan_date, meal, option_id|null}] (null = volver a la primera opción), sin repetir comida.
-- dropped_batch_meals: [{plan_date, meal}] que calcula el cliente (solo él conoce la opción por defecto).
-- security definer: plan_choices y cooking_batch_meals no admiten escritura directa; aquí se comprueba la casa.
create function public.save_plan(hid uuid, choices jsonb, dropped_batch_meals jsonb default '[]')
returns void language plpgsql security definer set search_path = '' as $$
declare
  affected uuid[];
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  dropped_batch_meals := coalesce(dropped_batch_meals, '[]');
  if not private.plan_entries_valid(choices) or not private.plan_entries_valid(dropped_batch_meals) then
    raise exception 'invalid_choice';
  end if;
  begin
    perform count(nullif(c->>'option_id', '')::uuid) from jsonb_array_elements(choices) c;
  exception when others then
    raise exception 'invalid_choice';
  end;
  -- Una opción de esta casa solo vale para comidas de su bloque (desayuno, almuerzo…).
  if exists (
    select 1 from jsonb_array_elements(choices) c
    join public.diet_options o on o.household_id = hid and o.id = nullif(c->>'option_id', '')::uuid
    join public.diet_slots s on s.household_id = o.household_id and s.id = o.slot_id
    where s.meal <> (c->>'meal')::public.meal_type
  ) then
    raise exception 'invalid_choice';
  end if;

  delete from public.plan_choices p
  using jsonb_array_elements(choices) c
  where p.household_id = hid and p.plan_date = (c->>'plan_date')::date
    and p.meal = (c->>'meal')::public.meal_type and nullif(c->>'option_id', '') is null;

  insert into public.plan_choices (household_id, plan_date, meal, option_id)
  select hid, (c->>'plan_date')::date, (c->>'meal')::public.meal_type, (c->>'option_id')::uuid
  from jsonb_array_elements(choices) c
  where nullif(c->>'option_id', '') is not null
  on conflict (household_id, plan_date, meal)
    do update set option_id = excluded.option_id, updated_at = now();

  if jsonb_array_length(dropped_batch_meals) = 0 then
    return;
  end if;
  select array_agg(distinct m.batch_id) into affected
  from public.cooking_batch_meals m
  join jsonb_array_elements(dropped_batch_meals) d
    on m.plan_date = (d->>'plan_date')::date and m.meal = (d->>'meal')::public.meal_type
  where m.household_id = hid;

  delete from public.cooking_batch_meals m
  using jsonb_array_elements(dropped_batch_meals) d
  where m.household_id = hid and m.plan_date = (d->>'plan_date')::date and m.meal = (d->>'meal')::public.meal_type;

  -- Una tanda de una sola comida ya no es una tanda; solo se revisan las que han perdido comidas.
  delete from public.cooking_batches b
  where b.household_id = hid and b.id = any(coalesce(affected, '{}'))
    and (select count(*) from public.cooking_batch_meals m where m.household_id = hid and m.batch_id = b.id) < 2;
end;
$$;
revoke execute on function public.save_plan(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_plan(uuid, jsonb, jsonb) to authenticated;

-- Crea una tanda con sus comidas. Valida: de 2 a 100 comidas sin repetir, plato apto para tanda de la casa y
-- día de cocinar entre 2 días antes de la primera comida y ese mismo día. Una comida ya en otra tanda da 23505.
create function public.create_cooking_batch(hid uuid, dish uuid, cook_on date, meals jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  bid uuid;
  first_date date;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if not private.plan_entries_valid(meals) or jsonb_array_length(meals) < 2 then
    raise exception 'invalid_batch';
  end if;
  if not exists (select 1 from public.dishes d where d.household_id = hid and d.id = dish and d.batch_friendly) then
    raise exception 'invalid_batch';
  end if;
  select min((m->>'plan_date')::date) into first_date from jsonb_array_elements(meals) m;
  if cook_on is null or cook_on > first_date or cook_on < first_date - 2 then
    raise exception 'invalid_batch';
  end if;

  insert into public.cooking_batches (household_id, dish_id, cook_on) values (hid, dish, cook_on)
  returning id into bid;
  insert into public.cooking_batch_meals (household_id, batch_id, plan_date, meal)
  select hid, bid, (m->>'plan_date')::date, (m->>'meal')::public.meal_type
  from jsonb_array_elements(meals) m;
  return bid;
end;
$$;
revoke execute on function public.create_cooking_batch(uuid, uuid, date, jsonb) from public, anon;
grant execute on function public.create_cooking_batch(uuid, uuid, date, jsonb) to authenticated;
