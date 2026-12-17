-- Push nativo (fase 12b): cada suscripción tiene canal. 'web' = Web Push (endpoint https + p256dh + auth);
-- 'fcm' = token de Firebase Cloud Messaging en `endpoint` (sin claves). Si una persona tiene alguna 'fcm', se le envía
-- por FCM y, solo si ninguna sale bien, por Web Push («el APK manda» con respaldo): así un móvil con la PWA y el APK no
-- recibe el aviso dos veces, pero tampoco lo pierde si FCM falla.
alter table public.push_subscriptions
  add column channel text not null default 'web' check (channel in ('web', 'fcm'));
alter table public.push_subscriptions alter column p256dh drop not null, alter column auth drop not null;
alter table public.push_subscriptions
  drop constraint push_subscriptions_endpoint_check,
  drop constraint push_subscriptions_p256dh_check,
  drop constraint push_subscriptions_auth_check;
alter table public.push_subscriptions add constraint push_subscriptions_channel_shape check (
  (channel = 'web' and endpoint like 'https://%' and char_length(endpoint) <= 1000
    and char_length(p256dh) between 20 and 200 and char_length(auth) between 10 and 100)
  or (channel = 'fcm' and endpoint !~ '\s' and char_length(endpoint) between 20 and 4096
    and p256dh is null and auth is null)
);
create index push_subscriptions_fcm_idx on public.push_subscriptions (household_id, user_id) where channel = 'fcm';

-- sub: {channel?, endpoint, p256dh?, auth?}. Sin channel = 'web' (formato de la fase 10). Un endpoint solo pertenece
-- a una persona: si el móvil cambia de cuenta, pasa a la nueva.
create or replace function public.save_push_subscription(hid uuid, sub jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  ch text;
  ep text;
  p256 text;
  au text;
  sid uuid;
begin
  if uid is null or not (select private.is_household_member(hid)) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  if coalesce(jsonb_typeof(sub), '') <> 'object' then
    raise exception 'invalid_subscription';
  end if;
  ch := coalesce(sub->>'channel', 'web');
  ep := sub->>'endpoint';
  p256 := sub->>'p256dh';
  au := sub->>'auth';
  if ch = 'web' then
    if ep is null or ep not like 'https://%' or char_length(ep) > 1000
      or p256 is null or char_length(p256) not between 20 and 200
      or au is null or char_length(au) not between 10 and 100 then
      raise exception 'invalid_subscription';
    end if;
  elsif ch = 'fcm' then
    if ep is null or ep ~ '\s' or char_length(ep) not between 20 and 4096
      or p256 is not null or au is not null then
      raise exception 'invalid_subscription';
    end if;
  else
    raise exception 'invalid_subscription';
  end if;

  delete from public.push_subscriptions where endpoint = ep;
  insert into public.push_subscriptions (household_id, user_id, channel, endpoint, p256dh, auth)
  values (hid, uid, ch, ep, p256, au)
  returning id into sid;
  return sid;
end;
$$;
revoke execute on function public.save_push_subscription(uuid, jsonb) from public, anon;
grant execute on function public.save_push_subscription(uuid, jsonb) to authenticated;

-- Destinos de envío de una persona: TODAS sus suscripciones, cada una con su canal. La regla «el APK manda» (primero las
-- 'fcm'; las 'web' solo si ninguna 'fcm' sale bien) la aplica la Edge Function (_shared/notifications.ts, deliverToPerson):
-- así la PWA sirve de respaldo si FCM falla de forma permanente.
create function private.push_targets(hid uuid, uid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', ps.id, 'channel', ps.channel, 'endpoint', ps.endpoint, 'p256dh', ps.p256dh, 'auth', ps.auth)
    order by ps.channel, ps.id), '[]'::jsonb)
  from public.push_subscriptions ps
  where ps.household_id = hid and ps.user_id = uid;
$$;
revoke execute on function private.push_targets(uuid, uuid) from public, anon, authenticated;

-- claim_due_notifications: igual que en 20261114120000_notifications.sql; solo cambia 'subscriptions', que ahora sale
-- de private.push_targets (todas las suscripciones, con su canal).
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
      coalesce(s.time_zone, 'Europe/Madrid') as tz
    from public.household_members m
    left join public.notification_settings s on s.household_id = m.household_id and s.user_id = m.user_id
    where exists (
      select 1 from public.push_subscriptions ps where ps.household_id = m.household_id and ps.user_id = m.user_id
    )
  loop
    local_today := (at_time at time zone p.tz)::date;

    -- Descongelar: la víspera a thaw_time. Se prueba también la víspera «de ayer» por si la ventana cruza la medianoche.
    if p.thaw_enabled then
      foreach target in array array[local_today + 1, local_today] loop
        send_at := ((target - 1) + p.thaw_time) at time zone p.tz;
        continue when not (send_at <= at_time and at_time < send_at + send_window);

        select coalesce(jsonb_agg(t.item order by t.meal_order, t.name), '[]'::jsonb) into items
        from (
          select f.name, n2.meal::text as meal, n2.meal as meal_order,
            jsonb_build_object('type', 'food', 'name', f.name, 'quantity', s.frz, 'meal', n2.meal::text) as item
          from public.meal_needs n2
          cross join lateral unnest(n2.food_ids) as fid
          join public.foods f on f.household_id = n2.household_id and f.id = fid
          cross join lateral (
            select coalesce(sum(l.quantity) filter (where l.location = 'freezer'), 0) as frz,
              coalesce(sum(l.quantity) filter (where l.location <> 'freezer'), 0) as oth
            from public.stock_levels l where l.household_id = n2.household_id and l.food_id = fid
          ) s
          where n2.household_id = p.household_id and n2.need_date = target and p.user_id = any (n2.diner_ids)
            and s.frz > 0 and s.oth = 0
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
            jsonb_build_object('type', 'opened', 'name', f.name, 'location', l.location::text, 'opened_on', l.opened_on) as item
          from public.stock_levels l
          join public.foods f on f.household_id = l.household_id and f.id = l.food_id
          where l.household_id = p.household_id and l.food_id = any (n.food_ids)
            and l.opened_on is not null and l.location <> 'freezer'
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
