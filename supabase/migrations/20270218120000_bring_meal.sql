-- Issue 453: traer la comida de otro día. `from_date` marca que la elección es de otro día de la semana (null = elección
-- normal). Hace falta la columna: las elecciones antiguas de un bloque que ya no es el de ese día se siguen descartando.
alter table public.plan_choices add column from_date date;
alter table public.plan_person_choices add column from_date date;

-- Como antes, más `from_date` opcional por elección. La columna se escribe siempre: una elección normal encima de una
-- traída la deja a null (también si la hace un cliente antiguo, que no la manda).
create or replace function public.save_plan(hid uuid, choices jsonb, dropped_batch_meals jsonb default '[]')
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
    perform count(nullif(c->>'option_id', '')::uuid), count(nullif(c->>'from_date', '')::date)
    from jsonb_array_elements(choices) c;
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

  insert into public.plan_choices (household_id, plan_date, meal, option_id, from_date)
  select hid, (c->>'plan_date')::date, (c->>'meal')::public.meal_type, (c->>'option_id')::uuid,
    nullif(c->>'from_date', '')::date
  from jsonb_array_elements(choices) c
  where nullif(c->>'option_id', '') is not null
  on conflict (household_id, plan_date, meal)
    do update set option_id = excluded.option_id, from_date = excluded.from_date, updated_at = now();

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

create or replace function public.set_person_choices(hid uuid, choices jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if jsonb_typeof(choices) is distinct from 'array' then
    raise exception 'invalid_choice';
  end if;
  if jsonb_array_length(choices) not between 1 and 100 then
    raise exception 'invalid_choice';
  end if;
  if exists (
    select 1 from jsonb_array_elements(choices) c
    where (c->>'plan_date')::date is null or (c->>'meal')::public.meal_type is null
      or (c->>'user_id')::uuid is null
  ) then
    raise exception 'invalid_choice';
  end if;
  if (
    select count(*) <> count(distinct ((c->>'plan_date')::date, (c->>'meal')::public.meal_type, (c->>'user_id')::uuid))
    from jsonb_array_elements(choices) c
  ) then
    raise exception 'invalid_choice';
  end if;
  -- La persona es de la casa y la opción (si la hay) también, y de un bloque de esa comida.
  if exists (
    select 1 from jsonb_array_elements(choices) c
    where not exists (
        select 1 from public.household_members m
        where m.household_id = hid and m.user_id = (c->>'user_id')::uuid
      )
      or (
        nullif(c->>'option_id', '') is not null and not exists (
          select 1 from public.diet_options o
          join public.diet_slots s on s.household_id = o.household_id and s.id = o.slot_id
          where o.household_id = hid and o.id = (c->>'option_id')::uuid
            and s.meal = (c->>'meal')::public.meal_type
        )
      )
  ) then
    raise exception 'invalid_choice';
  end if;

  delete from public.plan_person_choices p
  using jsonb_array_elements(choices) c
  where p.household_id = hid and p.plan_date = (c->>'plan_date')::date
    and p.meal = (c->>'meal')::public.meal_type and p.user_id = (c->>'user_id')::uuid
    and nullif(c->>'option_id', '') is null;

  insert into public.plan_person_choices (household_id, plan_date, meal, user_id, option_id, from_date)
  select hid, (c->>'plan_date')::date, (c->>'meal')::public.meal_type, (c->>'user_id')::uuid, (c->>'option_id')::uuid,
    nullif(c->>'from_date', '')::date
  from jsonb_array_elements(choices) c
  where nullif(c->>'option_id', '') is not null
  on conflict (household_id, plan_date, meal, user_id)
    do update set option_id = excluded.option_id, from_date = excluded.from_date, updated_at = now();
exception
  when raise_exception then raise;
  when others then raise exception 'invalid_choice';
end;
$$;

-- Trae al almuerzo o la cena de `to_date` la comida de `source_date` (misma semana). `for_person` null = la casa: queda
-- como su elección y se borran las personales de esa comida. `leaves_batch` saca la comida de su tanda (solo casa).
-- Errores: not_member, invalid_choice, out_of_range, already_confirmed.
create function public.bring_meal(
  hid uuid, to_date date, which_meal public.meal_type, source_date date, picked uuid,
  for_person uuid default null, leaves_batch boolean default false
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Madrid')::date;
  choice jsonb;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if to_date is null or source_date is null or which_meal is null or picked is null
    or which_meal not in ('lunch', 'dinner') or source_date = to_date
    or date_trunc('week', source_date::timestamp) <> date_trunc('week', to_date::timestamp) then
    raise exception 'invalid_choice';
  end if;
  -- Ayer entra: de madrugada el día de la persona aún no ha cambiado.
  if to_date < today - 1 then
    raise exception 'out_of_range';
  end if;
  if not exists (
    select 1 from public.diet_options o
    join public.diet_slots s on s.household_id = o.household_id and s.id = o.slot_id
    where o.household_id = hid and o.id = picked and s.meal = which_meal
  ) then
    raise exception 'invalid_choice';
  end if;
  -- Lo ya registrado no se cambia: para la casa, el registro de cualquiera; para una persona, el suyo.
  if exists (
    select 1 from public.meal_logs l
    where l.household_id = hid and l.plan_date = to_date and l.meal = which_meal
      and (for_person is null or l.user_id = for_person)
  ) then
    raise exception 'already_confirmed';
  end if;

  choice := jsonb_build_object('plan_date', to_date, 'meal', which_meal, 'option_id', picked, 'from_date', source_date);
  if for_person is null then
    perform public.save_plan(hid, jsonb_build_array(choice),
      case when leaves_batch
        then jsonb_build_array(jsonb_build_object('plan_date', to_date, 'meal', which_meal))
        else '[]'::jsonb end);
    delete from public.plan_person_choices p
    where p.household_id = hid and p.plan_date = to_date and p.meal = which_meal;
  else
    perform public.set_person_choices(hid, jsonb_build_array(choice || jsonb_build_object('user_id', for_person)));
  end if;
end;
$$;
revoke execute on function public.bring_meal(uuid, date, public.meal_type, date, uuid, uuid, boolean) from public, anon;
grant execute on function public.bring_meal(uuid, date, public.meal_type, date, uuid, uuid, boolean) to authenticated;

-- La escritura del MCP: actúa como la persona del token y audita. `picked` y `source_date` null = deshacer: quita lo
-- traído y vuelve a lo que tocaba (la de la casa, o la de la persona).
create function public.mcp_bring_meal(
  person uuid, hid uuid, on_date date, which_meal public.meal_type, source_date date, picked uuid,
  for_house boolean, leaves_batch boolean default false
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Madrid')::date;
begin
  perform private.mcp_as(person, hid);
  if on_date is null or which_meal is null or for_house is null or (picked is null) <> (source_date is null) then
    raise exception 'invalid_choice';
  end if;
  if picked is not null then
    perform public.bring_meal(hid, on_date, which_meal, source_date, picked,
      case when for_house then null else person end, leaves_batch);
  else
    if on_date < today - 1 then
      raise exception 'out_of_range';
    end if;
    if exists (
      select 1 from public.meal_logs l
      where l.household_id = hid and l.plan_date = on_date and l.meal = which_meal
        and (for_house or l.user_id = person)
    ) then
      raise exception 'already_confirmed';
    end if;
    if for_house then
      perform public.save_plan(hid,
        jsonb_build_array(jsonb_build_object('plan_date', on_date, 'meal', which_meal, 'option_id', null)));
    else
      perform public.set_person_choices(hid, jsonb_build_array(jsonb_build_object(
        'plan_date', on_date, 'meal', which_meal, 'user_id', person, 'option_id', null)));
    end if;
  end if;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'traer_comida', jsonb_build_object(
    'date', on_date, 'meal', which_meal, 'from_date', source_date, 'option_id', picked,
    'para', case when for_house then 'casa' else 'yo' end));
end;
$$;
revoke execute on function public.mcp_bring_meal(uuid, uuid, date, public.meal_type, date, uuid, boolean, boolean)
  from public, anon, authenticated;
grant execute on function public.mcp_bring_meal(uuid, uuid, date, public.meal_type, date, uuid, boolean, boolean)
  to service_role;
