-- MCP: gestionar el plan (#476, PR 1): ausencias y reglas semanales de «fuera». Las dos RPC actúan como la persona del
-- token (`private.mcp_as`) y repiten lo que exigen las políticas de la app, porque `security definer` se salta la RLS.

-- Pone o quita ausencias. `entries`: [{plan_date, meal, user_id, by_rule}]. Con `by_rule` es el interruptor «Fuera»
-- (`set_plan_away`: anula la regla ese día o la recupera); sin él, la fila marcada a mano. Devuelve lo que ha cambiado.
create function public.mcp_set_away(person uuid, hid uuid, is_away boolean, entries jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Madrid')::date;
  item record;
  changed jsonb := '[]'::jsonb;
  touched boolean;
begin
  perform private.mcp_as(person, hid);
  if is_away is null or jsonb_typeof(entries) is distinct from 'array' or jsonb_array_length(entries) not between 1 and 400 then
    raise exception 'invalid_away';
  end if;
  for item in
    select (value ->> 'plan_date')::date as plan_date, (value ->> 'meal')::public.meal_type as meal,
      (value ->> 'user_id')::uuid as user_id, coalesce((value ->> 'by_rule')::boolean, false) as by_rule
    from jsonb_array_elements(entries)
  loop
    -- «Hoy» es el de las comidas: de madrugada todavía es ayer.
    if item.plan_date is null or item.meal is null or item.plan_date < today - 1
      or not exists (select 1 from public.household_members m where m.household_id = hid and m.user_id = item.user_id) then
      raise exception 'invalid_away';
    end if;
    if item.by_rule then
      perform public.set_plan_away(hid, item.plan_date, item.meal, item.user_id, is_away);
      touched := true;
    elsif is_away then
      insert into public.plan_away (household_id, plan_date, meal, user_id)
      values (hid, item.plan_date, item.meal, item.user_id) on conflict do nothing;
      touched := found;
    else
      delete from public.plan_away p
      where p.household_id = hid and p.plan_date = item.plan_date and p.meal = item.meal and p.user_id = item.user_id;
      touched := found;
    end if;
    if touched then
      changed := changed || jsonb_build_object('plan_date', item.plan_date, 'meal', item.meal,
        'user_id', item.user_id, 'by_rule', item.by_rule);
    end if;
  end loop;
  if jsonb_array_length(changed) > 0 then
    insert into public.mcp_audit (household_id, user_id, tool, detail)
    values (hid, person, case when is_away then 'marcar_fuera' else 'quitar_fuera' end,
      jsonb_build_object('entries', changed));
  end if;
  return changed;
end;
$$;
revoke execute on function public.mcp_set_away(uuid, uuid, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.mcp_set_away(uuid, uuid, boolean, jsonb) to service_role;

-- Crea o quita una regla semanal. Solo la propia persona o el admin, desde hoy. Quitar una ya empezada la termina ayer.
create function public.mcp_away_rule(
  person uuid, hid uuid, action text, rule_id uuid default null, target uuid default null,
  which_meal public.meal_type default null, weekdays smallint[] default null, starts date default null, ends date default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Madrid')::date;
  rule public.plan_away_rules;
  outcome text;
begin
  perform private.mcp_as(person, hid);
  if action = 'crear' then
    if target is null or not private.can_edit_person(hid, target) then
      raise exception 'not_allowed';
    end if;
    if which_meal is null or weekdays is null or starts is null or starts < today or ends < starts then
      raise exception 'invalid_rule';
    end if;
    insert into public.plan_away_rules (household_id, user_id, meal, weekdays, starts_on, ends_on)
    values (hid, target, which_meal, weekdays, starts, ends)
    returning * into rule;
    outcome := 'created';
  elsif action = 'quitar' then
    select * into rule from public.plan_away_rules r where r.household_id = hid and r.id = rule_id for update;
    if not found or rule.ends_on < today then
      raise exception 'not_found';
    end if;
    if not private.can_edit_person(hid, rule.user_id) then
      raise exception 'not_allowed';
    end if;
    if rule.starts_on >= today then
      delete from public.plan_away_rules r where r.id = rule.id;
      outcome := 'deleted';
    else
      update public.plan_away_rules r set ends_on = today - 1 where r.id = rule.id;
      outcome := 'ended';
    end if;
  else
    raise exception 'invalid_rule';
  end if;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'regla_fuera', jsonb_build_object('action', outcome, 'rule_id', rule.id, 'user_id', rule.user_id,
    'meal', rule.meal, 'weekdays', rule.weekdays, 'starts_on', rule.starts_on, 'ends_on', rule.ends_on));
  return jsonb_build_object('id', rule.id, 'action', outcome);
end;
$$;
revoke execute on function public.mcp_away_rule(uuid, uuid, text, uuid, uuid, public.meal_type, smallint[], date, date)
  from public, anon, authenticated;
grant execute on function public.mcp_away_rule(uuid, uuid, text, uuid, uuid, public.meal_type, smallint[], date, date)
  to service_role;

