-- MCP: gestionar el plan (#476, PR 2): tandas, semana de la rotación, elecciones de toda la semana e «igual para todos».
-- Actúan como la persona del token (`private.mcp_as`) y reutilizan las RPC de la app.

create function public.mcp_batch(
  person uuid, hid uuid, action text, dish uuid default null, cook_on date default null,
  meals jsonb default null, batch_id uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Madrid')::date;
  bid uuid;
begin
  perform private.mcp_as(person, hid);
  if action = 'preparar' then
    -- Ayer entra: de madrugada el día de la persona aún no ha cambiado.
    if cook_on is null or cook_on < today - 1 then
      raise exception 'invalid_batch';
    end if;
    bid := public.create_cooking_batch(hid, dish, cook_on, meals);
  elsif action = 'deshacer' then
    delete from public.cooking_batches b where b.household_id = hid and b.id = batch_id returning b.id into bid;
    if bid is null then
      raise exception 'not_found';
    end if;
  else
    raise exception 'invalid_batch';
  end if;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'tanda', jsonb_build_object('action', action, 'batch_id', bid, 'dish_id', dish, 'cook_on', cook_on, 'meals', meals));
  return bid;
end;
$$;
revoke execute on function public.mcp_batch(uuid, uuid, text, uuid, date, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.mcp_batch(uuid, uuid, text, uuid, date, jsonb, uuid) to service_role;

create function public.mcp_set_diet_week(person uuid, hid uuid, diet uuid, from_monday date, week smallint default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.mcp_as(person, hid);
  perform public.set_diet_week(hid, diet, from_monday, week);
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'cambiar_semana_rotacion', jsonb_build_object('diet_id', diet, 'from_monday', from_monday, 'week', week));
end;
$$;
revoke execute on function public.mcp_set_diet_week(uuid, uuid, uuid, date, smallint) from public, anon, authenticated;
grant execute on function public.mcp_set_diet_week(uuid, uuid, uuid, date, smallint) to service_role;

-- Varias elecciones de la casa de una vez (`save_plan`): toda la semana, copiar otra y reponer lo de antes.
create function public.mcp_save_week(person uuid, hid uuid, choices jsonb, dropped jsonb default '[]') returns void
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Madrid')::date;
begin
  perform private.mcp_as(person, hid);
  if jsonb_typeof(choices) is distinct from 'array' or jsonb_array_length(choices) not between 1 and 100 then
    raise exception 'invalid_choice';
  end if;
  if exists (
    select 1 from jsonb_array_elements(choices) c
    where (c ->> 'plan_date')::date is null or (c ->> 'plan_date')::date < today - 1
      or (c ->> 'plan_date')::date > today + 34
  ) then
    raise exception 'out_of_range';
  end if;
  perform public.save_plan(hid, choices, dropped);
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'elecciones_semana', jsonb_build_object('choices', choices, 'dropped', dropped));
end;
$$;
revoke execute on function public.mcp_save_week(uuid, uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.mcp_save_week(uuid, uuid, jsonb, jsonb) to service_role;

-- Quita las elecciones personales de una comida, solo si siguen siendo las que se vieron (`expected`).
create function public.mcp_same_for_all(person uuid, hid uuid, on_date date, which_meal public.meal_type, expected jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Madrid')::date;
  current_rows jsonb;
  changes jsonb;
begin
  perform private.mcp_as(person, hid);
  if on_date is null or which_meal is null or on_date < today - 1 or on_date > today + 27 then
    raise exception 'out_of_range';
  end if;
  if exists (
    select 1 from public.meal_logs l where l.household_id = hid and l.plan_date = on_date and l.meal = which_meal
  ) then
    raise exception 'already_confirmed';
  end if;
  perform 1 from public.plan_person_choices p
  where p.household_id = hid and p.plan_date = on_date and p.meal = which_meal for update;
  select coalesce(jsonb_agg(jsonb_build_object('user_id', p.user_id, 'option_id', p.option_id) order by p.user_id), '[]'),
    coalesce(jsonb_agg(jsonb_build_object('plan_date', on_date, 'meal', which_meal, 'user_id', p.user_id, 'option_id', null)), '[]')
  into current_rows, changes
  from public.plan_person_choices p
  where p.household_id = hid and p.plan_date = on_date and p.meal = which_meal;
  if current_rows = '[]'::jsonb or current_rows is distinct from (
    select coalesce(jsonb_agg(e order by (e ->> 'user_id')::uuid), '[]') from jsonb_array_elements(expected) e
  ) then
    raise exception 'stale';
  end if;
  perform public.set_person_choices(hid, changes);
  -- Sin decir qué había elegido cada cual.
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'cambiar_comida', jsonb_build_object('date', on_date, 'meal', which_meal, 'para', 'igual_para_todos'));
end;
$$;
revoke execute on function public.mcp_same_for_all(uuid, uuid, date, public.meal_type, jsonb) from public, anon, authenticated;
grant execute on function public.mcp_same_for_all(uuid, uuid, date, public.meal_type, jsonb) to service_role;
