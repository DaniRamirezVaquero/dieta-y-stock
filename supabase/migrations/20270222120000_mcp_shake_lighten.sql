-- Issue 477 (PR 3): el batido del día y aligerar un exceso por el MCP. Solo service_role, actuando como la persona del
-- token. Lo que la app recalcula al cambiar el plan (meal_needs, meal_defaults, dosis del batido) se sube por las
-- mismas RPC que usa la app.

-- accion: quitar borra la fila; el resto la crea (sin addition_id) o la cambia. Solo toca batidos de `quien`.
create function public.mcp_shake(
  person uuid, hid uuid, quien text, accion text, on_date date, addition_id uuid, on_meal public.meal_type,
  food uuid, amount numeric, replaces boolean, is_proposed boolean
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Madrid')::date;
  target uuid;
  row_id uuid;
begin
  perform private.mcp_as(person, hid);
  target := private.mcp_user_of(person, hid, quien);
  if on_date is null or on_date < today - 8 then
    raise exception 'too_old';
  end if;
  if accion is null or accion not in ('anadir', 'cambiar_dosis', 'quitar', 'mover', 'cambiar_modo') then
    raise exception 'invalid_shake';
  end if;
  if accion = 'quitar' then
    delete from public.meal_additions a
    where a.household_id = hid and a.id = addition_id and a.user_id = target and a.kind = 'shake' and a.plan_date = on_date
    returning a.id into row_id;
  elsif addition_id is null then
    insert into public.meal_additions (household_id, plan_date, meal, user_id, food_id, grams, kind, proposed, replaces_meal)
    values (hid, on_date, on_meal, target, food, amount, 'shake', coalesce(is_proposed, false), replaces)
    returning id into row_id;
  else
    update public.meal_additions a set meal = on_meal, grams = amount, replaces_meal = replaces
    where a.household_id = hid and a.id = addition_id and a.user_id = target and a.kind = 'shake' and a.plan_date = on_date
    returning a.id into row_id;
  end if;
  if row_id is null then
    raise exception 'not_found';
  end if;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'batido_del_dia', jsonb_build_object(
    'date', on_date, 'meal', on_meal, 'action', accion, 'person', quien));
  return row_id;
end;
$$;

-- Aligerar: solo lo del dueño del token (day_compensations es estrictamente propia). `keep` deja la compensación como
-- está (rechazar); si no, se escribe `data` (null = nada aligerado).
create function public.mcp_set_compensation(
  person uuid, hid uuid, on_date date, accion text, choice text, data jsonb, keep boolean
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Madrid')::date;
begin
  perform private.mcp_as(person, hid);
  -- «Hoy» puede ser aún el día anterior si su día empieza más tarde.
  if on_date is null or on_date < today - 1 or on_date > today then
    raise exception 'invalid_compensation';
  end if;
  if accion is null or accion not in ('aceptar', 'rechazar', 'deshacer') then
    raise exception 'invalid_compensation';
  end if;
  insert into public.day_compensations as c (household_id, user_id, plan_date, choice, compensation)
  values (hid, person, on_date, choice, case when keep then null else data end)
  on conflict (household_id, user_id, plan_date) do update
    set choice = excluded.choice, compensation = case when keep then c.compensation else excluded.compensation end;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'aligerar_dia', jsonb_build_object('date', on_date, 'action', accion));
end;
$$;

-- Lo derivado del plan: no es una acción de la persona, así que no se audita.
create function public.mcp_sync_meal_needs(person uuid, hid uuid, from_date date, to_date date, needs jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.mcp_as(person, hid);
  perform public.sync_meal_needs(hid, from_date, to_date, needs);
end;
$$;

create function public.mcp_sync_shake_doses(person uuid, hid uuid, from_date date, to_date date, doses jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.mcp_as(person, hid);
  perform public.sync_shake_doses(hid, from_date, to_date, doses);
end;
$$;

create function public.mcp_sync_meal_defaults(person uuid, hid uuid, from_date date, to_date date, defaults jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.mcp_as(person, hid);
  perform public.sync_meal_defaults(hid, from_date, to_date, defaults);
end;
$$;

revoke execute on function public.mcp_shake(uuid, uuid, text, text, date, uuid, public.meal_type, uuid, numeric, boolean, boolean)
  from public, anon, authenticated;
revoke execute on function public.mcp_set_compensation(uuid, uuid, date, text, text, jsonb, boolean)
  from public, anon, authenticated;
revoke execute on function public.mcp_sync_meal_needs(uuid, uuid, date, date, jsonb) from public, anon, authenticated;
revoke execute on function public.mcp_sync_shake_doses(uuid, uuid, date, date, jsonb) from public, anon, authenticated;
revoke execute on function public.mcp_sync_meal_defaults(uuid, uuid, date, date, jsonb) from public, anon, authenticated;
grant execute on function public.mcp_shake(uuid, uuid, text, text, date, uuid, public.meal_type, uuid, numeric, boolean, boolean)
  to service_role;
grant execute on function public.mcp_set_compensation(uuid, uuid, date, text, text, jsonb, boolean) to service_role;
grant execute on function public.mcp_sync_meal_needs(uuid, uuid, date, date, jsonb) to service_role;
grant execute on function public.mcp_sync_shake_doses(uuid, uuid, date, date, jsonb) to service_role;
grant execute on function public.mcp_sync_meal_defaults(uuid, uuid, date, date, jsonb) to service_role;
