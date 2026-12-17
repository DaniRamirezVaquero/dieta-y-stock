-- Fase 47 «Avisos de la confirmación automática»: un aviso cuando el servidor apunta sola una comida de alguien
-- (auto_confirmed) y dos del batido de proteína (shake a la hora de su comida, shake_late 1 h después si sigue sin
-- marcar). En qué comida está el batido solo lo sabe la app, que lo sube en meal_needs.shake_user_ids.
-- Los valores nuevos del enum solo se usan dentro de cuerpos plpgsql: no se pueden usar en la misma transacción.

alter type public.notification_kind add value if not exists 'auto_confirmed';
alter type public.notification_kind add value if not exists 'shake';
alter type public.notification_kind add value if not exists 'shake_late';

alter table public.notification_settings
  add column auto_confirm_enabled boolean not null default true,
  add column shake_enabled boolean not null default true;

grant update (auto_confirm_enabled, shake_enabled) on public.notification_settings to authenticated;

alter table public.meal_needs add column shake_user_ids uuid[] not null default '{}';

-- ¿Consta tomado el batido de esa persona ese día, en cualquier comida? El mismo criterio que shakeLogged
-- (src/lib/mealAdditionsView.ts): una línea «shake:…:<persona>» con gramos, o un añadido de su proteína en polvo.
-- Si cambia uno, cambia el otro.
create function private.shake_taken(hid uuid, uid uuid, day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.meal_logs ml
    where ml.household_id = hid and ml.plan_date = day and ml.user_id = uid
      and (
        exists (
          select 1
          from jsonb_each(case when jsonb_typeof(ml.detail->'lines') = 'object' then ml.detail->'lines' else '{}' end) l
          where l.key like 'shake:%' and l.key like '%:' || uid::text
            and case when jsonb_typeof(l.value) = 'number' then (l.value #>> '{}')::numeric > 0 else false end
        )
        or exists (
          select 1
          from jsonb_array_elements(case when jsonb_typeof(ml.detail->'added') = 'array' then ml.detail->'added' else '[]' end) a
          join public.person_profiles pp on pp.household_id = hid and pp.user_id = uid
          where a->>'userId' = uid::text and a->>'foodId' = pp.shake_food_id::text
            and case when jsonb_typeof(a->'grams') = 'number' then (a->>'grams')::numeric > 0 else false end
        )
      )
  );
$$;
revoke all on function private.shake_taken(uuid, uuid, date) from public, anon, authenticated;

-- La de 20261212120000_thaw_stock_part.sql más shake_user_ids (marcado con 47).
create or replace function public.sync_meal_needs(hid uuid, from_date date, to_date date, needs jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  max_range_days constant int := 14;
  max_ids constant int := 50;
  e jsonb;
  d date;
  m public.meal_type;
  foods uuid[];
  dishes uuid[];
  diners uuid[];
  grams jsonb; -- 35b
  shakers uuid[]; -- 47
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  if from_date is null or to_date is null or to_date < from_date or to_date - from_date > max_range_days
    or coalesce(jsonb_typeof(needs), '') <> 'array' then
    raise exception 'invalid_needs';
  end if;

  delete from public.meal_needs where household_id = hid and need_date between from_date and to_date;
  delete from public.meal_needs where household_id = hid and need_date < current_date - 2;

  for e in select * from jsonb_array_elements(needs) loop
    begin
      d := (e->>'date')::date;
      m := (e->>'meal')::public.meal_type;
      if d is null or d < from_date or d > to_date
        or jsonb_array_length(e->'food_ids') > max_ids
        or jsonb_array_length(e->'dish_ids') > max_ids
        or jsonb_array_length(e->'diner_ids') > max_ids then
        raise exception 'invalid_needs';
      end if;
      foods := array(select jsonb_array_elements_text(e->'food_ids')::uuid);
      dishes := array(select jsonb_array_elements_text(e->'dish_ids')::uuid);
      -- Solo comensales que son de la casa.
      diners := array(
        select x::uuid from jsonb_array_elements_text(e->'diner_ids') x
        where exists (select 1 from public.household_members hm where hm.household_id = hid and hm.user_id = x::uuid)
      );
      -- 47: quién tiene el batido en esta comida, solo gente de la casa. Un cliente viejo no manda la clave.
      if coalesce(jsonb_typeof(e->'shake_user_ids'), 'null') = 'null' then
        shakers := '{}';
      elsif jsonb_array_length(e->'shake_user_ids') > max_ids then
        raise exception 'invalid_needs';
      else
        shakers := array(
          select x::uuid from jsonb_array_elements_text(e->'shake_user_ids') x
          where exists (select 1 from public.household_members hm where hm.household_id = hid and hm.user_id = x::uuid)
        );
      end if;
      -- 35b: gramos por alimento, solo de los de esta comida.
      grams := coalesce(e->'food_grams', '{}'::jsonb);
      if grams = 'null'::jsonb then
        grams := '{}'::jsonb;
      end if;
      if jsonb_typeof(grams) <> 'object' or (select count(*) from jsonb_object_keys(grams)) > max_ids then
        raise exception 'invalid_needs';
      end if;
      grams := coalesce((
        select jsonb_object_agg((g.key::uuid)::text, round(g.value::numeric, 1))
        from jsonb_each_text(grams) g
        where g.key::uuid = any (foods) and g.value::numeric > 0 and g.value::numeric <= 100000
      ), '{}'::jsonb);
    exception when others then
      raise exception 'invalid_needs';
    end;
    insert into public.meal_needs (household_id, need_date, meal, food_ids, dish_ids, diner_ids, food_grams,
      shake_user_ids)
    values (hid, d, m, foods, dishes, diners, grams, shakers)
    on conflict (household_id, need_date, meal) do update
      set food_ids = excluded.food_ids, dish_ids = excluded.dish_ids, diner_ids = excluded.diner_ids,
        food_grams = excluded.food_grams, shake_user_ids = excluded.shake_user_ids, updated_at = now();
  end loop;
end;
$$;
revoke execute on function public.sync_meal_needs(uuid, date, date, jsonb) from public, anon;
grant execute on function public.sync_meal_needs(uuid, date, date, jsonb) to authenticated;

-- La de 20261214130000_missing_reminders.sql más auto_confirm_enabled y shake_enabled.
create or replace function public.save_notification_settings(hid uuid, settings jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if coalesce(jsonb_typeof(settings), '') <> 'object' then
    raise exception 'invalid_settings';
  end if;
  begin
    insert into public.notification_settings as ns
      (household_id, user_id, thaw_enabled, thaw_time, cooking_enabled, cooking_lead_min, missing_enabled, missing_time,
        missing_morning_time, auto_confirm_enabled, shake_enabled)
    values (hid, (select auth.uid()), (settings->>'thaw_enabled')::boolean, (settings->>'thaw_time')::time,
      (settings->>'cooking_enabled')::boolean, (settings->>'cooking_lead_min')::smallint,
      coalesce((settings->>'missing_enabled')::boolean, true), coalesce((settings->>'missing_time')::time, time '19:00'),
      coalesce((settings->>'missing_morning_time')::time, time '10:00'),
      coalesce((settings->>'auto_confirm_enabled')::boolean, true), coalesce((settings->>'shake_enabled')::boolean, true))
    on conflict (household_id, user_id) do update set thaw_enabled = excluded.thaw_enabled,
      thaw_time = excluded.thaw_time, cooking_enabled = excluded.cooking_enabled,
      cooking_lead_min = excluded.cooking_lead_min,
      missing_enabled = coalesce((settings->>'missing_enabled')::boolean, ns.missing_enabled),
      missing_time = coalesce((settings->>'missing_time')::time, ns.missing_time),
      missing_morning_time = coalesce((settings->>'missing_morning_time')::time, ns.missing_morning_time),
      auto_confirm_enabled = coalesce((settings->>'auto_confirm_enabled')::boolean, ns.auto_confirm_enabled),
      shake_enabled = coalesce((settings->>'shake_enabled')::boolean, ns.shake_enabled);
  exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format
    or not_null_violation or numeric_value_out_of_range or check_violation then
    raise exception 'invalid_settings';
  end;
end;
$$;
revoke execute on function public.save_notification_settings(uuid, jsonb) from public, anon;
grant execute on function public.save_notification_settings(uuid, jsonb) to authenticated;

-- La de 20261214130000_missing_reminders.sql íntegra más lo marcado con 47.
create or replace function public.claim_due_notifications(at_time timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  send_window constant interval := interval '30 minutes';
  log_retention constant interval := interval '30 days';
  missing_lead constant interval := interval '60 minutes'; -- 39b
  auto_window constant interval := interval '3 hours'; -- 47
  shake_again constant interval := interval '60 minutes'; -- 47
  shake_kind public.notification_kind; -- 47
  logged boolean; -- 47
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
      coalesce(s.auto_confirm_enabled, true) as auto_confirm_enabled, -- 47
      coalesce(s.shake_enabled, true) as shake_enabled, -- 47
      coalesce(s.time_zone, 'Europe/Madrid') as tz
    from public.household_members m
    left join public.notification_settings s on s.household_id = m.household_id and s.user_id = m.user_id
    where exists (
      select 1 from public.push_subscriptions ps where ps.household_id = m.household_id and ps.user_id = m.user_id
    )
  loop
    local_today := (at_time at time zone p.tz)::date;

    -- 47. Comida apuntada sola (auto_confirm_meals): se avisa a su dueño. La ventana de 3 h desde la hora en que tocaba
    -- apuntarla recoge un cron atrasado sin avisar de comidas de hace días. Si ya la editó (auto_confirmed = false) o la
    -- deshizo (no hay registro), no sale.
    if p.auto_confirm_enabled then
      for n in
        select ml.plan_date, ml.meal, ml.kcal
        from public.meal_logs ml
        where ml.household_id = p.household_id and ml.user_id = p.user_id and ml.auto_confirmed
          and ml.plan_date between local_today - 1 and local_today
        order by ml.plan_date, ml.meal
      loop
        send_at := private.meal_due_at(p.household_id, p.user_id, n.plan_date, n.meal);
        continue when not (send_at <= at_time and at_time <= send_at + auto_window);

        insert into public.notification_log (household_id, user_id, kind, meal_date, meal)
        values (p.household_id, p.user_id, 'auto_confirmed', n.plan_date, n.meal)
        on conflict (user_id, kind, meal_date, meal) where meal is not null do nothing
        returning id into new_log;
        continue when new_log is null;

        result := result || jsonb_build_object(
          'log_id', new_log, 'user_id', p.user_id, 'kind', 'auto_confirmed', 'meal_date', n.plan_date,
          'meal', n.meal::text, 'today', local_today,
          'items', jsonb_build_array(jsonb_build_object('type', 'auto_confirmed', 'meal', n.meal::text, 'kcal', n.kcal)),
          'subscriptions', private.push_targets(p.household_id, p.user_id)
        );
        new_log := null;
      end loop;
    end if;

    -- 47. El batido: a la hora de la comida en la que está (meal_needs.shake_user_ids) y 1 h después, solo si no consta
    -- tomado. No sale si esa comida se apuntó sin comerla en casa. Se prueba también «ayer» por la medianoche.
    if p.shake_enabled then
      for n in
        select mn.need_date, mn.meal from public.meal_needs mn
        where mn.household_id = p.household_id and mn.need_date between local_today - 1 and local_today
          and p.user_id = any (mn.shake_user_ids)
        order by mn.need_date, mn.meal
      loop
        meal_at := private.person_meal_time(p.household_id, p.user_id, n.need_date, n.meal);
        send_at := (n.need_date + meal_at) at time zone p.tz;
        if send_at <= at_time and at_time < send_at + send_window then
          shake_kind := 'shake';
        elsif send_at + shake_again <= at_time and at_time < send_at + shake_again + send_window then
          shake_kind := 'shake_late';
        else
          continue;
        end if;
        continue when private.shake_taken(p.household_id, p.user_id, n.need_date);
        continue when exists (
          select 1 from public.meal_logs ml
          where ml.household_id = p.household_id and ml.user_id = p.user_id and ml.plan_date = n.need_date
            and ml.meal = n.meal and ml.status::text in ('away', 'skipped', 'unrecorded', 'free')
        );
        -- Con la comida ya apuntada, el aviso abre su edición.
        logged := exists (
          select 1 from public.meal_logs ml
          where ml.household_id = p.household_id and ml.user_id = p.user_id and ml.plan_date = n.need_date
            and ml.meal = n.meal
        );

        insert into public.notification_log (household_id, user_id, kind, meal_date, meal)
        values (p.household_id, p.user_id, shake_kind, n.need_date, n.meal)
        on conflict (user_id, kind, meal_date, meal) where meal is not null do nothing
        returning id into new_log;
        continue when new_log is null;

        result := result || jsonb_build_object(
          'log_id', new_log, 'user_id', p.user_id, 'kind', shake_kind, 'meal_date', n.need_date,
          'meal', n.meal::text, 'today', local_today,
          'items', jsonb_build_array(jsonb_build_object('type', 'shake', 'meal', n.meal::text, 'logged', logged)),
          'subscriptions', private.push_targets(p.household_id, p.user_id)
        );
        new_log := null;
      end loop;
    end if;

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
