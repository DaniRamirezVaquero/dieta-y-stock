-- MCP: gestionar el plan (#476, PR 3): «no lo como» del dueño del token. Repite lo que exigen las políticas de
-- `food_exclusions` y las reglas de la hoja de la app que se pueden comprobar sin las dietas.
create function public.mcp_set_exclusion(person uuid, hid uuid, food uuid, substitute uuid default null, removing boolean default false)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.mcp_as(person, hid);
  if not exists (select 1 from public.foods f where f.id = food and f.household_id = hid and not f.is_household) then
    raise exception 'invalid_food';
  end if;
  if removing then
    delete from public.food_exclusions e where e.household_id = hid and e.user_id = person and e.food_id = food;
    if not found then
      raise exception 'not_found';
    end if;
  else
    if substitute is not null and (
      substitute = food
      or not exists (select 1 from public.foods f where f.id = substitute and f.household_id = hid and not f.is_household)
      or exists (select 1 from public.food_exclusions e where e.household_id = hid and e.user_id = person and e.food_id = substitute)
    ) then
      raise exception 'invalid_substitute';
    end if;
    -- Ya es lo que come en lugar de otra cosa.
    if exists (
      select 1 from public.food_exclusions e
      where e.household_id = hid and e.user_id = person and e.substitute_food_id = food and e.food_id <> food
    ) then
      raise exception 'invalid_food';
    end if;
    insert into public.food_exclusions (household_id, user_id, food_id, substitute_food_id)
    values (hid, person, food, substitute)
    on conflict (household_id, user_id, food_id) do update set substitute_food_id = excluded.substitute_food_id;
  end if;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'no_lo_como', jsonb_build_object('food_id', food, 'substitute_food_id', substitute, 'removed', removing));
end;
$$;
revoke execute on function public.mcp_set_exclusion(uuid, uuid, uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.mcp_set_exclusion(uuid, uuid, uuid, uuid, boolean) to service_role;
