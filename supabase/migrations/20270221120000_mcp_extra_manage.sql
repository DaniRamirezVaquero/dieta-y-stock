-- Issue 477 (PR 2): comida puntual completa por el MCP. Guardar (crear o editar) y confirmar, deshacer o borrar, con
-- las mismas RPC que la app. Solo service_role, actuando como la persona del token.

-- El user_id de «yo» u «otra»; no_other_person si no hay exactamente otra persona en la casa.
create function private.mcp_user_of(person uuid, hid uuid, quien text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  other uuid;
  others int;
begin
  if quien = 'yo' then
    return person;
  end if;
  if quien is distinct from 'otra' then
    raise exception 'invalid_extra';
  end if;
  select count(*), min(m.user_id::text)::uuid into others, other
  from public.household_members m
  where m.household_id = hid and m.user_id <> person;
  if others <> 1 then
    raise exception 'no_other_person';
  end if;
  return other;
end;
$$;
revoke execute on function private.mcp_user_of(uuid, uuid, text) from public, anon, authenticated;

-- people: lo mismo que save_extra_meal (ya con user_id). Una fecha pasada se confirma en la misma transacción, como
-- en la app; hoy y futuras quedan pendientes. No se confirma hacia atrás más de 7 días.
create function public.mcp_save_extra_meal(
  person uuid, hid uuid, extra_id uuid, on_date date, at_time time, extra_name text, is_away boolean, people jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Madrid')::date;
  eid uuid;
  gaps jsonb := '[]';
  past boolean;
begin
  perform private.mcp_as(person, hid);
  if on_date is null then
    raise exception 'invalid_extra';
  end if;
  past := on_date < today;
  if on_date < today - 7 then
    raise exception 'too_old';
  end if;
  eid := public.save_extra_meal(hid, extra_id, on_date, at_time, extra_name, is_away, people);
  if past then
    gaps := public.confirm_extra_meal(hid, eid, null);
  end if;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'guardar_comida_puntual', jsonb_build_object(
    'extra_meal_id', eid, 'date', on_date, 'time', to_char(at_time, 'HH24:MI'), 'away', is_away,
    'edited', extra_id is not null, 'people', jsonb_array_length(people)));
  return jsonb_build_object('id', eid, 'confirmada', past, 'faltas', gaps);
end;
$$;

-- accion: confirmar o deshacer (cada persona de `people`, todo o nada) o borrar (la puntual entera).
create function public.mcp_extra_meal_action(
  person uuid, hid uuid, extra_id uuid, accion text, people jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Madrid')::date;
  who text;
  gaps jsonb := '[]';
  on_day date;
begin
  perform private.mcp_as(person, hid);
  if accion is null or accion not in ('confirmar', 'deshacer', 'borrar')
    or jsonb_typeof(people) is distinct from 'array' or jsonb_array_length(people) not between 1 and 2 then
    raise exception 'invalid_extra';
  end if;
  select e.plan_date into on_day from public.extra_meals e where e.household_id = hid and e.id = extra_id for update;
  if not found then
    raise exception 'not_found';
  end if;
  if accion = 'confirmar' and on_day < today - 7 then
    raise exception 'too_old';
  end if;
  if accion = 'borrar' then
    -- Lo de alguien que no se ha nombrado no se borra.
    if exists (
      select 1 from public.extra_meal_people x
      where x.household_id = hid and x.extra_meal_id = extra_id
        and x.user_id not in (
          select private.mcp_user_of(person, hid, t.value) from jsonb_array_elements_text(people) t
        )
    ) then
      raise exception 'invalid_extra';
    end if;
    perform public.delete_extra_meal(hid, extra_id);
  else
    for who in select * from jsonb_array_elements_text(people) loop
      if accion = 'confirmar' then
        gaps := gaps || public.confirm_extra_meal(hid, extra_id, private.mcp_user_of(person, hid, who));
      else
        perform public.undo_extra_meal(hid, extra_id, private.mcp_user_of(person, hid, who));
      end if;
    end loop;
  end if;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'comida_puntual', jsonb_build_object(
    'extra_meal_id', extra_id, 'date', on_day, 'action', accion, 'people', people));
  return gaps;
end;
$$;

revoke execute on function public.mcp_save_extra_meal(uuid, uuid, uuid, date, time, text, boolean, jsonb)
  from public, anon, authenticated;
revoke execute on function public.mcp_extra_meal_action(uuid, uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.mcp_save_extra_meal(uuid, uuid, uuid, date, time, text, boolean, jsonb) to service_role;
grant execute on function public.mcp_extra_meal_action(uuid, uuid, uuid, text, jsonb) to service_role;
