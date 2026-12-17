-- Fase 39 «Falta para mañana»: aviso la víspera (19:00 por defecto) con lo que no hay o no llega para las comidas de
-- mañana. claim_due_notifications es la de 20261212120000_thaw_stock_part.sql íntegra más lo marcado con 39: el bloque
-- nuevo y, como meal_needs ya trae los alimentos «hay / no hay», dos filtros para que descongelar y cocinar los sigan
-- ignorando (pueden tener envases: los mete el ticket).
-- El valor 'missing' del enum solo se usa dentro de cuerpos plpgsql: no se puede usar en la misma transacción.

alter type public.notification_kind add value if not exists 'missing';

alter table public.notification_settings
  add column missing_enabled boolean not null default true,
  add column missing_time time not null default '19:00';

grant update (missing_enabled, missing_time) on public.notification_settings to authenticated;

-- La de 20261114120000_notifications.sql más missing_enabled y missing_time. Un cliente viejo no manda esas claves:
-- al crear valen los defectos y al editar se conserva lo guardado.
create or replace function public.save_notification_settings(hid uuid, settings jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if coalesce(jsonb_typeof(settings), '') <> 'object' then
    raise exception 'invalid_settings';
  end if;
  begin
    insert into public.notification_settings as ns
      (household_id, user_id, thaw_enabled, thaw_time, cooking_enabled, cooking_lead_min, missing_enabled, missing_time)
    values (hid, (select auth.uid()), (settings->>'thaw_enabled')::boolean, (settings->>'thaw_time')::time,
      (settings->>'cooking_enabled')::boolean, (settings->>'cooking_lead_min')::smallint,
      coalesce((settings->>'missing_enabled')::boolean, true), coalesce((settings->>'missing_time')::time, time '19:00'))
    on conflict (household_id, user_id) do update set thaw_enabled = excluded.thaw_enabled,
      thaw_time = excluded.thaw_time, cooking_enabled = excluded.cooking_enabled,
      cooking_lead_min = excluded.cooking_lead_min,
      missing_enabled = coalesce((settings->>'missing_enabled')::boolean, ns.missing_enabled),
      missing_time = coalesce((settings->>'missing_time')::time, ns.missing_time);
  exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format
    or not_null_violation or numeric_value_out_of_range or check_violation then
    raise exception 'invalid_settings';
  end;
end;
$$;
revoke execute on function public.save_notification_settings(uuid, jsonb) from public, anon;
grant execute on function public.save_notification_settings(uuid, jsonb) to authenticated;

create or replace function public.claim_due_notifications(at_time timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  send_window constant interval := interval '30 minutes';
  log_retention constant interval := interval '30 days';
  result jsonb := '[]'::jsonb;
  p record;
  n record;
  local_today date;
  target date;
  send_at timestamptz;
  meal_at time;
  items jsonb;
  new_log bigint;
begin
  delete from public.notification_log where claimed_at < at_time - log_retention;

  for p in
    select m.household_id, m.user_id,
      coalesce(s.thaw_enabled, true) as thaw_enabled,
      coalesce(s.thaw_time, time '21:00') as thaw_time,
      coalesce(s.cooking_enabled, true) as cooking_enabled,
      coalesce(s.cooking_lead_min, 30) as cooking_lead_min,
      coalesce(s.missing_enabled, true) as missing_enabled, -- 39
      coalesce(s.missing_time, time '19:00') as missing_time, -- 39
      coalesce(s.time_zone, 'Europe/Madrid') as tz
    from public.household_members m
    left join public.notification_settings s on s.household_id = m.household_id and s.user_id = m.user_id
    where exists (
      select 1 from public.push_subscriptions ps where ps.household_id = m.household_id and ps.user_id = m.user_id
    )
  loop
    local_today := (at_time at time zone p.tz)::date;

    -- 39. Falta para mañana: la víspera a missing_time. Necesidad = lo que esta persona come mañana + lo de hoy (de la
    -- casa) que aún no se ha apuntado, porque gasta el mismo stock. Solo se avisa de lo que sale mañana.
    if p.missing_enabled then
      foreach target in array array[local_today + 1, local_today] loop
        send_at := ((target - 1) + p.missing_time) at time zone p.tz;
        continue when not (send_at <= at_time and at_time < send_at + send_window);

        with tomorrow as (
          select fid, min(mn.meal) as first_meal
          from public.meal_needs mn
          cross join lateral unnest(mn.food_ids) as fid
          where mn.household_id = p.household_id and mn.need_date = target and p.user_id = any (mn.diner_ids)
          group by fid
        ), need as (
          select fid, sum(coalesce((mn.food_grams->>fid::text)::numeric, 0)) as grams
          from public.meal_needs mn
          cross join lateral unnest(mn.food_ids) as fid
          where mn.household_id = p.household_id
            and (
              (mn.need_date = target and p.user_id = any (mn.diner_ids))
              or (mn.need_date = target - 1 and exists (
                select 1 from unnest(mn.diner_ids) as diner
                where not exists (
                  select 1 from public.meal_logs ml
                  where ml.household_id = mn.household_id and ml.plan_date = mn.need_date
                    and ml.meal = mn.meal and ml.user_id = diner
                )
              ))
            )
          group by fid
        )
        select coalesce(jsonb_agg(
          jsonb_build_object('type', 'missing', 'name', f.name, 'meal', t.first_meal::text, 'mode', f.stock_mode::text,
            'have_grams', round(s.total), 'need_grams', nullif(round(need.grams), 0))
          order by t.first_meal, f.name), '[]'::jsonb) into items
        from tomorrow t
        join need on need.fid = t.fid
        join public.foods f on f.household_id = p.household_id and f.id = t.fid
        cross join lateral (
          select coalesce(sum(l.quantity), 0) as total
          from public.stock_levels l where l.household_id = p.household_id and l.food_id = t.fid
        ) s
        left join public.food_presence pr on pr.household_id = p.household_id and pr.food_id = t.fid
        where not f.is_pantry_staple
          and case f.stock_mode
            -- Sin fila no consta: no falta.
            when 'presence' then pr.in_stock is false
            -- stock_levels solo tiene envases con algo dentro: total 0 = ningún envase.
            when 'by_pack' then s.total = 0
            -- Con 10 % de holgura; sin gramos subidos, solo si no queda nada.
            else s.total = 0 or s.total < 0.9 * need.grams
          end;
        continue when jsonb_array_length(items) = 0;

        insert into public.notification_log (household_id, user_id, kind, meal_date, meal)
        values (p.household_id, p.user_id, 'missing', target, null)
        on conflict (user_id, kind, meal_date) where meal is null do nothing
        returning id into new_log;
        continue when new_log is null;

        result := result || jsonb_build_object(
          'log_id', new_log, 'user_id', p.user_id, 'kind', 'missing', 'meal_date', target, 'meal', null,
          'today', local_today, 'items', items,
          'subscriptions', private.push_targets(p.household_id, p.user_id)
        );
        new_log := null;
      end loop;
    end if;

    -- Descongelar: la víspera a thaw_time. Se prueba también la víspera «de ayer» por si la ventana cruza la medianoche.
    if p.thaw_enabled then
      foreach target in array array[local_today + 1, local_today] loop
        send_at := ((target - 1) + p.thaw_time) at time zone p.tz;
        continue when not (send_at <= at_time and at_time < send_at + send_window);

        select coalesce(jsonb_agg(t.item order by t.meal_order, t.name), '[]'::jsonb) into items
        from (
          select f.name, n2.meal::text as meal, n2.meal as meal_order,
            jsonb_build_object('type', 'food', 'name', f.name, 'quantity', s.frz, 'meal', n2.meal::text,
              'grams', (n2.food_grams->>fid::text)::numeric, -- 35b
              'pack_grams', (pk.pack->>'grams')::numeric, -- 35b
              'pack_name', pk.pack->>'name') as item -- 35b
          from public.meal_needs n2
          cross join lateral unnest(n2.food_ids) as fid
          join public.foods f on f.household_id = n2.household_id and f.id = fid
          cross join lateral (
            select coalesce(sum(l.quantity) filter (where l.location = 'freezer'), 0) as frz,
              coalesce(sum(l.quantity) filter (where l.location <> 'freezer'), 0) as oth
            from public.stock_levels l where l.household_id = n2.household_id and l.food_id = fid
          ) s
          cross join lateral (select private.food_pack(n2.household_id, fid) as pack) pk -- 35b
          where n2.household_id = p.household_id and n2.need_date = target and p.user_id = any (n2.diner_ids)
            and s.frz > 0 and s.oth = 0
            and f.thaw_needed -- 35b
            and f.stock_mode <> 'presence' -- 39
          union all
          select d.name, n2.meal::text, n2.meal,
            jsonb_build_object('type', 'dish', 'name', d.name, 'quantity', s.frz, 'meal', n2.meal::text)
          from public.meal_needs n2
          cross join lateral unnest(n2.dish_ids) as did
          join public.dishes d on d.household_id = n2.household_id and d.id = did
          cross join lateral (
            select coalesce(sum(l.quantity) filter (where l.location = 'freezer'), 0) as frz,
              coalesce(sum(l.quantity) filter (where l.location <> 'freezer'), 0) as oth
            from public.stock_levels l where l.household_id = n2.household_id and l.dish_id = did
          ) s
          where n2.household_id = p.household_id and n2.need_date = target and p.user_id = any (n2.diner_ids)
            and s.frz > 0 and s.oth = 0
        ) t;
        continue when jsonb_array_length(items) = 0;

        insert into public.notification_log (household_id, user_id, kind, meal_date, meal)
        values (p.household_id, p.user_id, 'thaw', target, null)
        on conflict (user_id, kind, meal_date) where meal is null do nothing
        returning id into new_log;
        continue when new_log is null;

        result := result || jsonb_build_object(
          'log_id', new_log, 'user_id', p.user_id, 'kind', 'thaw', 'meal_date', target, 'meal', null,
          'today', local_today, 'items', items,
          'subscriptions', private.push_targets(p.household_id, p.user_id)
        );
        new_log := null;
      end loop;
    end if;

    -- Antes de cocinar: cada comida de hoy a su hora − cooking_lead_min.
    if p.cooking_enabled then
      for n in
        select mn.meal, mn.food_ids, mn.dish_ids
        from public.meal_needs mn
        where mn.household_id = p.household_id and mn.need_date = local_today and p.user_id = any (mn.diner_ids)
      loop
        meal_at := coalesce(
          (select mt.at from public.meal_times mt
           where mt.household_id = p.household_id and mt.user_id = p.user_id and mt.meal = n.meal
             and mt.day_kind = (case when extract(isodow from local_today) >= 6 then 'weekend' else 'workday' end)::public.day_kind),
          private.default_meal_time(n.meal)
        );
        send_at := (local_today + meal_at - p.cooking_lead_min * interval '1 minute') at time zone p.tz;
        continue when not (send_at <= at_time and at_time < send_at + send_window);

        select coalesce(jsonb_agg(t.item order by t.name), '[]'::jsonb) into items
        from (
          select f.name,
            jsonb_build_object('type', 'opened', 'name', f.name, 'location', l.location::text, 'opened_on', l.opened_on,
              'open_days', f.open_days) as item
          from public.stock_levels l
          join public.foods f on f.household_id = l.household_id and f.id = l.food_id
          where l.household_id = p.household_id and l.food_id = any (n.food_ids)
            and l.opened_on is not null and l.location <> 'freezer' and f.open_days is not null
            and f.stock_mode <> 'presence' -- 39
          union all
          select d.name,
            jsonb_build_object('type', 'prepared', 'name', d.name, 'servings', sum(l.quantity), 'location', l.location::text)
          from public.stock_levels l
          join public.dishes d on d.household_id = l.household_id and d.id = l.dish_id
          where l.household_id = p.household_id and l.dish_id = any (n.dish_ids) and l.location <> 'freezer'
          group by d.name, l.location
        ) t;
        continue when jsonb_array_length(items) = 0;

        insert into public.notification_log (household_id, user_id, kind, meal_date, meal)
        values (p.household_id, p.user_id, 'cooking', local_today, n.meal)
        on conflict (user_id, kind, meal_date, meal) where meal is not null do nothing
        returning id into new_log;
        continue when new_log is null;

        result := result || jsonb_build_object(
          'log_id', new_log, 'user_id', p.user_id, 'kind', 'cooking', 'meal_date', local_today, 'meal', n.meal::text,
          'today', local_today, 'items', items,
          'subscriptions', private.push_targets(p.household_id, p.user_id)
        );
        new_log := null;
      end loop;
    end if;
  end loop;

  return result;
end;
$$;
revoke execute on function public.claim_due_notifications(timestamptz) from public, anon, authenticated;
grant execute on function public.claim_due_notifications(timestamptz) to service_role;
