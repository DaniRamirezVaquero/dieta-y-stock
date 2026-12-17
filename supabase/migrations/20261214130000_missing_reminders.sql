-- Fase 39b «Falta: recordatorios»: si sigue faltando algo para el almuerzo o la cena, se recuerda el mismo día por la
-- mañana (missing_morning_time, 10:00) y 1 h antes de esa comida. missing_enabled enciende o apaga los tres avisos.
-- claim_due_notifications es la de 20261214120000_missing_tomorrow.sql íntegra más lo marcado con 39b; el cálculo de
-- «qué falta» (antes en el bloque de la víspera) pasa a private.missing_items, y la hora de la comida de una persona a
-- private.person_meal_time.
-- Los valores nuevos del enum solo se usan dentro de cuerpos plpgsql: no se pueden usar en la misma transacción.

alter type public.notification_kind add value if not exists 'missing_today';
alter type public.notification_kind add value if not exists 'missing_meal';

alter table public.notification_settings add column missing_morning_time time not null default '10:00';

grant update (missing_morning_time) on public.notification_settings to authenticated;

-- ¿Ha apuntado esta persona esa comida?
create function private.meal_logged(need public.meal_needs, uid uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.meal_logs ml
    where ml.household_id = need.household_id and ml.plan_date = need.need_date and ml.meal = need.meal
      and ml.user_id = uid
  );
$$;
revoke all on function private.meal_logged(public.meal_needs, uuid) from public, anon, authenticated;

-- A la comida aún le falta algún comensal por apuntar: su comida todavía puede gastar stock.
create function private.meal_pending(need public.meal_needs) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from unnest(need.diner_ids) as diner where not private.meal_logged(need, diner));
$$;
revoke all on function private.meal_pending(public.meal_needs) from public, anon, authenticated;

-- Hora de una comida para una persona ese día (su horario de laborable o fin de semana; sin él, la de por defecto).
create function private.person_meal_time(hid uuid, uid uuid, day date, which public.meal_type) returns time
language sql stable set search_path = '' as $$
  select coalesce(
    (select mt.at from public.meal_times mt
     where mt.household_id = hid and mt.user_id = uid and mt.meal = which
       and mt.day_kind = (case when extract(isodow from day) >= 6 then 'weekend' else 'workday' end)::public.day_kind),
    private.default_meal_time(which)
  );
$$;
revoke all on function private.person_meal_time(uuid, uuid, date, public.meal_type) from public, anon, authenticated;

-- Lo que falta: se avisa de los alimentos de las comidas `warn` (cada uno con la primera donde sale), comparando el
-- stock de la casa con los gramos que suman las comidas `need`.
create function private.missing_items(hid uuid, warn public.meal_needs[], need public.meal_needs[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  with warned as (
    select fid, min(w.meal) as first_meal
    from unnest(warn) as w
    cross join lateral unnest(w.food_ids) as fid
    group by fid
  ), needed as (
    select fid, sum(coalesce((m.food_grams->>fid::text)::numeric, 0)) as grams
    from unnest(need) as m
    cross join lateral unnest(m.food_ids) as fid
    group by fid
  )
  select coalesce(jsonb_agg(
    jsonb_build_object('type', 'missing', 'name', f.name, 'meal', t.first_meal::text, 'mode', f.stock_mode::text,
      'have_grams', round(s.total), 'need_grams', nullif(round(n.grams), 0))
    order by t.first_meal, f.name), '[]'::jsonb)
  from warned t
  join needed n on n.fid = t.fid
  join public.foods f on f.household_id = hid and f.id = t.fid
  cross join lateral (
    select coalesce(sum(l.quantity), 0) as total
    from public.stock_levels l where l.household_id = hid and l.food_id = t.fid
  ) s
  left join public.food_presence pr on pr.household_id = hid and pr.food_id = t.fid
  where not f.is_pantry_staple
    and case f.stock_mode
      -- Sin fila no consta: no falta.
      when 'presence' then pr.in_stock is false
      -- stock_levels solo tiene envases con algo dentro: total 0 = ningún envase.
      when 'by_pack' then s.total = 0
      -- Con 10 % de holgura; sin gramos subidos, solo si no queda nada.
      else s.total = 0 or s.total < 0.9 * n.grams
    end;
$$;
revoke all on function private.missing_items(uuid, public.meal_needs[], public.meal_needs[]) from public, anon, authenticated;

-- La de 20261214120000_missing_tomorrow.sql más missing_morning_time.
create or replace function public.save_notification_settings(hid uuid, settings jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if coalesce(jsonb_typeof(settings), '') <> 'object' then
    raise exception 'invalid_settings';
  end if;
  begin
    insert into public.notification_settings as ns
      (household_id, user_id, thaw_enabled, thaw_time, cooking_enabled, cooking_lead_min, missing_enabled, missing_time,
        missing_morning_time)
    values (hid, (select auth.uid()), (settings->>'thaw_enabled')::boolean, (settings->>'thaw_time')::time,
      (settings->>'cooking_enabled')::boolean, (settings->>'cooking_lead_min')::smallint,
      coalesce((settings->>'missing_enabled')::boolean, true), coalesce((settings->>'missing_time')::time, time '19:00'),
      coalesce((settings->>'missing_morning_time')::time, time '10:00'))
    on conflict (household_id, user_id) do update set thaw_enabled = excluded.thaw_enabled,
      thaw_time = excluded.thaw_time, cooking_enabled = excluded.cooking_enabled,
      cooking_lead_min = excluded.cooking_lead_min,
      missing_enabled = coalesce((settings->>'missing_enabled')::boolean, ns.missing_enabled),
      missing_time = coalesce((settings->>'missing_time')::time, ns.missing_time),
      missing_morning_time = coalesce((settings->>'missing_morning_time')::time, ns.missing_morning_time);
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
  missing_lead constant interval := interval '60 minutes'; -- 39b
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
      coalesce(s.missing_morning_time, time '10:00') as missing_morning_time, -- 39b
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

        items := private.missing_items(
          p.household_id,
          array(
            select mn from public.meal_needs mn
            where mn.household_id = p.household_id and mn.need_date = target and p.user_id = any (mn.diner_ids)
          ),
          array(
            select mn from public.meal_needs mn
            where mn.household_id = p.household_id
              and (
                (mn.need_date = target and p.user_id = any (mn.diner_ids))
                or (mn.need_date = target - 1 and private.meal_pending(mn))
              )
          )
        );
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

      -- 39b. Falta para hoy: el mismo día a missing_morning_time, solo lo del almuerzo y la cena que esta persona aún no
      -- ha apuntado. Necesidad = todo lo de hoy sin apuntar (de la casa). Se prueba también «ayer» por la medianoche.
      foreach target in array array[local_today, local_today - 1] loop
        send_at := (target + p.missing_morning_time) at time zone p.tz;
        continue when not (send_at <= at_time and at_time < send_at + send_window);

        items := private.missing_items(
          p.household_id,
          array(
            select mn from public.meal_needs mn
            where mn.household_id = p.household_id and mn.need_date = target and mn.meal in ('lunch', 'dinner')
              and p.user_id = any (mn.diner_ids) and not private.meal_logged(mn, p.user_id)
          ),
          array(
            select mn from public.meal_needs mn
            where mn.household_id = p.household_id and mn.need_date = target and private.meal_pending(mn)
          )
        );
        continue when jsonb_array_length(items) = 0;

        insert into public.notification_log (household_id, user_id, kind, meal_date, meal)
        values (p.household_id, p.user_id, 'missing_today', target, null)
        on conflict (user_id, kind, meal_date) where meal is null do nothing
        returning id into new_log;
        continue when new_log is null;

        result := result || jsonb_build_object(
          'log_id', new_log, 'user_id', p.user_id, 'kind', 'missing_today', 'meal_date', target, 'meal', null,
          'today', local_today, 'items', items,
          'subscriptions', private.push_targets(p.household_id, p.user_id)
        );
        new_log := null;
      end loop;

      -- 39b. Una hora antes del almuerzo y de la cena. Necesidad = esa comida y las anteriores de hoy sin apuntar.
      for n in
        select mn.meal from public.meal_needs mn
        where mn.household_id = p.household_id and mn.need_date = local_today and mn.meal in ('lunch', 'dinner')
          and p.user_id = any (mn.diner_ids) and not private.meal_logged(mn, p.user_id)
        order by mn.meal
      loop
        meal_at := private.person_meal_time(p.household_id, p.user_id, local_today, n.meal);
        send_at := (local_today + meal_at - missing_lead) at time zone p.tz;
        continue when not (send_at <= at_time and at_time < send_at + send_window);

        items := private.missing_items(
          p.household_id,
          array(
            select mn from public.meal_needs mn
            where mn.household_id = p.household_id and mn.need_date = local_today and mn.meal = n.meal
          ),
          array(
            select mn from public.meal_needs mn
            where mn.household_id = p.household_id and mn.need_date = local_today and mn.meal <= n.meal
              and private.meal_pending(mn)
          )
        );
        continue when jsonb_array_length(items) = 0;

        insert into public.notification_log (household_id, user_id, kind, meal_date, meal)
        values (p.household_id, p.user_id, 'missing_meal', local_today, n.meal)
        on conflict (user_id, kind, meal_date, meal) where meal is not null do nothing
        returning id into new_log;
        continue when new_log is null;

        result := result || jsonb_build_object(
          'log_id', new_log, 'user_id', p.user_id, 'kind', 'missing_meal', 'meal_date', local_today,
          'meal', n.meal::text, 'today', local_today, 'items', items,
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
        meal_at := private.person_meal_time(p.household_id, p.user_id, local_today, n.meal);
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
