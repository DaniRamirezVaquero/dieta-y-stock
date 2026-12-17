-- Descongelar por cantidades, no por «hay algo fuera del congelador»: 50 g en la nevera no cubren una comida de
-- 300 g. La misma regla que coverageOutsideFreezer (src/lib/freezerCoverage.ts): si cambias una, cambia la otra.
create function private.covered_outside_freezer(outside numeric, needed numeric, tolerance numeric) returns boolean
language sql immutable set search_path = '' as $$
  -- Sin cantidad conocida (needed null) basta con que haya algo; sin nada fuera no cubre nunca.
  select outside > 0 and (needed is null or outside >= needed - tolerance)
$$;
revoke all on function private.covered_outside_freezer(numeric, numeric, numeric) from public, anon, authenticated;

-- claim_due_notifications: la de 20261217120000_auto_confirm_notices.sql íntegra; solo cambia el bloque de descongelar.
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

        -- 64. Se avisa solo si lo de fuera del congelador no cubre, y se pide lo que falta. Cuenta lo que se come ese día
        -- y, mirando mañana, lo de hoy aún sin apuntar (gasta de la nevera antes). Un aviso por alimento o plato.
        select coalesce(jsonb_agg(t.item order by t.meal_order, t.name), '[]'::jsonb) into items
        from (
          select f.name, need.meal_order,
            jsonb_build_object('type', 'food', 'name', f.name, 'quantity', s.frz, 'meal', need.meal_order::text,
              'grams', least(need.grams, need.grams + need.earlier - s.oth),
              'pack_grams', (pk.pack->>'grams')::numeric, -- 35b
              'pack_name', pk.pack->>'name') as item -- 35b
          from (
            select fid,
              min(n2.meal) filter (where n2.need_date = target and p.user_id = any (n2.diner_ids)) as meal_order,
              nullif(sum(coalesce((n2.food_grams->>fid::text)::numeric, 0)) filter (where n2.need_date = target), 0) as grams,
              coalesce(sum((n2.food_grams->>fid::text)::numeric) filter (where n2.need_date < target), 0) as earlier
            from public.meal_needs n2
            cross join lateral unnest(n2.food_ids) as fid
            where n2.household_id = p.household_id
              and (n2.need_date = target
                or (n2.need_date = local_today and local_today < target and private.meal_pending(n2)))
            group by fid
          ) need
          join public.foods f on f.household_id = p.household_id and f.id = need.fid
          cross join lateral (
            select coalesce(sum(l.quantity) filter (where l.location = 'freezer'), 0) as frz,
              coalesce(sum(l.quantity) filter (where l.location <> 'freezer'), 0) as oth
            from public.stock_levels l where l.household_id = p.household_id and l.food_id = need.fid
          ) s
          cross join lateral (select private.food_pack(p.household_id, need.fid) as pack) pk -- 35b
          where need.meal_order is not null and s.frz > 0
            and not private.covered_outside_freezer(s.oth, need.grams + need.earlier, 0.5)
            and f.thaw_needed -- 35b
            and f.stock_mode <> 'presence' -- 39
          union all
          select d.name, need.meal_order,
            jsonb_build_object('type', 'dish', 'name', d.name, 'quantity', s.frz, 'meal', need.meal_order::text)
          from (
            select did,
              min(n2.meal) filter (where n2.need_date = target and p.user_id = any (n2.diner_ids)) as meal_order,
              nullif(sum(cardinality(n2.diner_ids)) filter (where n2.need_date = target), 0) as servings,
              coalesce(sum(cardinality(n2.diner_ids)) filter (where n2.need_date < target), 0) as earlier
            from public.meal_needs n2
            cross join lateral unnest(n2.dish_ids) as did
            where n2.household_id = p.household_id
              and (n2.need_date = target
                or (n2.need_date = local_today and local_today < target and private.meal_pending(n2)))
            group by did
          ) need
          join public.dishes d on d.household_id = p.household_id and d.id = need.did
          cross join lateral (
            select coalesce(sum(l.quantity) filter (where l.location = 'freezer'), 0) as frz,
              coalesce(sum(l.quantity) filter (where l.location <> 'freezer'), 0) as oth
            from public.stock_levels l where l.household_id = p.household_id and l.dish_id = need.did
          ) s
          where need.meal_order is not null and s.frz > 0
            and not private.covered_outside_freezer(s.oth, need.servings + need.earlier, 0)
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
