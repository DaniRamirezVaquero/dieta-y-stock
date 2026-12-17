-- Fase 10: notificaciones push. La app sube qué lleva cada comida de los próximos días (meal_needs); cada 5 min
-- pg_cron llama a la Edge Function send-notifications, que reclama con claim_due_notifications (SQL) los avisos
-- que tocan AHORA cruzando esas necesidades con el stock actual, las preferencias y el horario de cada persona.
--
-- Permisos: horario de comidas = dato personal (private.can_edit_person, como el perfil); preferencias de avisos y
-- suscripciones = solo la propia persona (ni el admin); meal_needs, notification_log y el envío = solo por RPC.

create extension if not exists pg_cron;
create extension if not exists pg_net;

create type public.day_kind as enum ('workday', 'weekend');
create type public.notification_kind as enum ('thaw', 'cooking');

-- Horas por defecto de cada comida. Repetido en src/lib/mealSchedule.ts (DEFAULT_MEAL_TIME): tienen que coincidir.
create function private.default_meal_time(meal public.meal_type) returns time
language sql immutable set search_path = '' as $$
  select case meal
    when 'breakfast' then time '08:00'
    when 'mid_morning' then time '11:00'
    when 'lunch' then time '14:30'
    when 'snack' then time '18:00'
    else time '21:30'
  end;
$$;
revoke execute on function private.default_meal_time(public.meal_type) from public, anon;
grant execute on function private.default_meal_time(public.meal_type) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Horario de comidas por persona y tipo de día. Sin filas = horas por defecto.
-- PK sustituta a propósito: si la PK cubriera household_id y user_id, PostgREST vería la tabla como puente
-- many-to-many entre households y household_members y haría ambiguo el embed households(name) de fetchMyMembership.
create table public.meal_times (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null,
  day_kind public.day_kind not null,
  meal public.meal_type not null,
  at time not null,
  unique (household_id, user_id, day_kind, meal),
  foreign key (household_id, user_id) references public.household_members (household_id, user_id) on delete cascade
);
create index meal_times_household_id_idx on public.meal_times (household_id);

alter table public.meal_times enable row level security;
create policy "Miembros ven los horarios de su hogar" on public.meal_times
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Cada persona o el admin crea el horario" on public.meal_times
  for insert to authenticated with check ((select private.can_edit_person(household_id, user_id)));
create policy "Cada persona o el admin edita el horario" on public.meal_times
  for update to authenticated
  using ((select private.can_edit_person(household_id, user_id)))
  with check ((select private.can_edit_person(household_id, user_id)));
create policy "Cada persona o el admin borra el horario" on public.meal_times
  for delete to authenticated using ((select private.can_edit_person(household_id, user_id)));
revoke all on public.meal_times from anon, authenticated;
grant select, insert, delete on public.meal_times to authenticated;
grant update (at) on public.meal_times to authenticated;

-- times: [{day_kind, meal, at}] (hasta 10). security invoker: la RLS (can_edit_person) decide. Es una RPC y no un upsert
-- de supabase-js porque este intentaría actualizar también household_id y user_id, que no tienen permiso de UPDATE.
create function public.save_meal_times(hid uuid, uid uuid, times jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  max_rows constant int := 10;
  t jsonb;
begin
  if coalesce(jsonb_typeof(times), '') <> 'array' or jsonb_array_length(times) > max_rows then
    raise exception 'invalid_times';
  end if;
  for t in select * from jsonb_array_elements(times) loop
    begin
      insert into public.meal_times (household_id, user_id, day_kind, meal, at)
      values (hid, uid, (t->>'day_kind')::public.day_kind, (t->>'meal')::public.meal_type, (t->>'at')::time)
      on conflict (household_id, user_id, day_kind, meal) do update set at = excluded.at;
    exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format or not_null_violation then
      raise exception 'invalid_times';
    end;
  end loop;
end;
$$;
revoke execute on function public.save_meal_times(uuid, uuid, jsonb) from public, anon;
grant execute on function public.save_meal_times(uuid, uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Preferencias de avisos de cada persona. Sin fila = valores por defecto (todo activo).
create table public.notification_settings (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null,
  thaw_enabled boolean not null default true,
  thaw_time time not null default '21:00',
  cooking_enabled boolean not null default true,
  cooking_lead_min smallint not null default 30 check (cooking_lead_min between 0 and 180),
  time_zone text not null default 'Europe/Madrid',
  updated_at timestamptz not null default now(),
  primary key (household_id, user_id),
  foreign key (household_id, user_id) references public.household_members (household_id, user_id) on delete cascade
);

-- Un CHECK no admite subconsultas: la zona se valida con un trigger (now() at time zone lanza si no existe).
create function private.check_time_zone() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform now() at time zone new.time_zone;
  return new;
end;
$$;
revoke execute on function private.check_time_zone() from public, anon;
create trigger notification_settings_check_zone before insert or update on public.notification_settings
  for each row execute function private.check_time_zone();
create trigger notification_settings_touch before update on public.notification_settings
  for each row execute function private.touch_updated_at();

alter table public.notification_settings enable row level security;
create policy "Miembros ven los avisos de su hogar" on public.notification_settings
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Cada persona crea sus avisos" on public.notification_settings
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_household_member(household_id)));
create policy "Cada persona edita sus avisos" on public.notification_settings
  for update to authenticated
  using (user_id = (select auth.uid()) and (select private.is_household_member(household_id)))
  with check (user_id = (select auth.uid()) and (select private.is_household_member(household_id)));
create policy "Cada persona borra sus avisos" on public.notification_settings
  for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.notification_settings from anon, authenticated;
grant select, insert, delete on public.notification_settings to authenticated;
grant update (thaw_enabled, thaw_time, cooking_enabled, cooking_lead_min, time_zone)
  on public.notification_settings to authenticated;

-- Guarda las preferencias de quien llama: {thaw_enabled, thaw_time, cooking_enabled, cooking_lead_min}. security invoker
-- (la RLS exige ser uno mismo y miembro). RPC por la misma razón que save_meal_times.
create function public.save_notification_settings(hid uuid, settings jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if coalesce(jsonb_typeof(settings), '') <> 'object' then
    raise exception 'invalid_settings';
  end if;
  begin
    insert into public.notification_settings (household_id, user_id, thaw_enabled, thaw_time, cooking_enabled, cooking_lead_min)
    values (hid, (select auth.uid()), (settings->>'thaw_enabled')::boolean, (settings->>'thaw_time')::time,
      (settings->>'cooking_enabled')::boolean, (settings->>'cooking_lead_min')::smallint)
    on conflict (household_id, user_id) do update set thaw_enabled = excluded.thaw_enabled,
      thaw_time = excluded.thaw_time, cooking_enabled = excluded.cooking_enabled,
      cooking_lead_min = excluded.cooking_lead_min;
  exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format
    or not_null_violation or numeric_value_out_of_range or check_violation then
    raise exception 'invalid_settings';
  end;
end;
$$;
revoke execute on function public.save_notification_settings(uuid, jsonb) from public, anon;
grant execute on function public.save_notification_settings(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Suscripciones push (un móvil/navegador = un endpoint). Solo las escribe save_push_subscription.
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null,
  endpoint text not null unique check (endpoint like 'https://%' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 20 and 200),
  auth text not null check (char_length(auth) between 10 and 100),
  created_at timestamptz not null default now(),
  last_sent_at timestamptz,
  foreign key (household_id, user_id) references public.household_members (household_id, user_id) on delete cascade
);
create index push_subscriptions_household_id_idx on public.push_subscriptions (household_id);
create index push_subscriptions_user_id_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
create policy "Cada persona ve sus suscripciones" on public.push_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Cada persona borra sus suscripciones" on public.push_subscriptions
  for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;

-- sub: {endpoint, p256dh, auth}. Un endpoint solo pertenece a una persona: si el móvil cambia de cuenta, pasa a la nueva.
create function public.save_push_subscription(hid uuid, sub jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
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
  ep := sub->>'endpoint';
  p256 := sub->>'p256dh';
  au := sub->>'auth';
  if ep is null or ep not like 'https://%' or char_length(ep) > 1000
    or p256 is null or char_length(p256) not between 20 and 200
    or au is null or char_length(au) not between 10 and 100 then
    raise exception 'invalid_subscription';
  end if;

  delete from public.push_subscriptions where endpoint = ep;
  insert into public.push_subscriptions (household_id, user_id, endpoint, p256dh, auth)
  values (hid, uid, ep, p256, au)
  returning id into sid;
  return sid;
end;
$$;
revoke execute on function public.save_push_subscription(uuid, jsonb) from public, anon;
grant execute on function public.save_push_subscription(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Qué lleva cada comida (lo calcula la app: dieta vigente, opción elegida, quién come fuera). Solo sync_meal_needs
-- escribe. Sin FK por elemento de array: el envío cruza con foods/dishes/stock filtrando por household_id, así que
-- un id ajeno no casa con nada.
create table public.meal_needs (
  household_id uuid not null references public.households (id) on delete cascade,
  need_date date not null,
  meal public.meal_type not null,
  food_ids uuid[] not null default '{}',
  dish_ids uuid[] not null default '{}',
  diner_ids uuid[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (household_id, need_date, meal)
);

alter table public.meal_needs enable row level security;
create policy "Miembros ven las necesidades" on public.meal_needs
  for select to authenticated using ((select private.is_household_member(household_id)));
revoke all on public.meal_needs from anon, authenticated;
grant select on public.meal_needs to authenticated;

-- needs: [{date, meal, food_ids[], dish_ids[], diner_ids[]}]. Reemplaza todo el rango from_date..to_date.
create function public.sync_meal_needs(hid uuid, from_date date, to_date date, needs jsonb) returns void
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
    exception when others then
      raise exception 'invalid_needs';
    end;
    insert into public.meal_needs (household_id, need_date, meal, food_ids, dish_ids, diner_ids)
    values (hid, d, m, foods, dishes, diners)
    on conflict (household_id, need_date, meal) do update
      set food_ids = excluded.food_ids, dish_ids = excluded.dish_ids, diner_ids = excluded.diner_ids, updated_at = now();
  end loop;
end;
$$;
revoke execute on function public.sync_meal_needs(uuid, date, date, jsonb) from public, anon;
grant execute on function public.sync_meal_needs(uuid, date, date, jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Registro de avisos reservados (idempotencia). Sin texto ni endpoint: solo quién, qué tipo, qué comida y recuentos.
create table public.notification_log (
  id bigint generated always as identity primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null,
  kind public.notification_kind not null,
  meal_date date not null,
  meal public.meal_type,
  claimed_at timestamptz not null default now(),
  sent int not null default 0,
  failed int not null default 0
);
-- meal es null en thaw y un UNIQUE no distingue nulos (ni una columna generada con el enum es inmutable): dos índices.
create unique index notification_log_thaw_key on public.notification_log (user_id, kind, meal_date) where meal is null;
create unique index notification_log_meal_key on public.notification_log (user_id, kind, meal_date, meal) where meal is not null;
create index notification_log_household_id_idx on public.notification_log (household_id);
alter table public.notification_log enable row level security;
-- Sin políticas ni permisos para anon/authenticated: solo lo usa el servicio.
revoke all on public.notification_log from anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Reclama los avisos que tocan en at_time. Solo service_role (la Edge Function). security definer y sin auth.uid():
-- TODA lectura filtra por household_id, que es lo que aísla las casas.
-- Devuelve [{log_id, user_id, kind, meal_date, meal, today, items[], subscriptions[{id, endpoint, p256dh, auth}]}].
create function public.claim_due_notifications(at_time timestamptz default now()) returns jsonb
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
          'subscriptions', (
            select coalesce(jsonb_agg(jsonb_build_object('id', ps.id, 'endpoint', ps.endpoint, 'p256dh', ps.p256dh, 'auth', ps.auth)), '[]'::jsonb)
            from public.push_subscriptions ps where ps.household_id = p.household_id and ps.user_id = p.user_id
          )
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
          'subscriptions', (
            select coalesce(jsonb_agg(jsonb_build_object('id', ps.id, 'endpoint', ps.endpoint, 'p256dh', ps.p256dh, 'auth', ps.auth)), '[]'::jsonb)
            from public.push_subscriptions ps where ps.household_id = p.household_id and ps.user_id = p.user_id
          )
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

-- La Edge Function anota el resultado y retira las suscripciones caducadas (404/410).
create function public.record_notification_result(log_id bigint, sent int, failed int, gone uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  entry public.notification_log;
begin
  update public.notification_log set sent = record_notification_result.sent, failed = record_notification_result.failed
  where id = log_id
  returning * into entry;
  if not found then
    return;
  end if;
  -- Todos los envíos fallaron sin que ninguno sea «gone» (5xx, 429, red): se borra la fila para que el siguiente
  -- cron vuelva a reclamar el aviso dentro de la ventana de 30 min.
  if record_notification_result.sent = 0 and record_notification_result.failed > 0
     and coalesce(cardinality(gone), 0) = 0 then
    delete from public.notification_log where id = entry.id;
    return;
  end if;
  -- Solo las suscripciones de ESA persona y casa, aunque gone traiga otros ids.
  delete from public.push_subscriptions
  where id = any (coalesce(gone, '{}')) and household_id = entry.household_id and user_id = entry.user_id;
  if record_notification_result.sent > 0 then
    update public.push_subscriptions set last_sent_at = now()
    where household_id = entry.household_id and user_id = entry.user_id;
  end if;
end;
$$;
revoke execute on function public.record_notification_result(bigint, int, int, uuid[]) from public, anon, authenticated;
grant execute on function public.record_notification_result(bigint, int, int, uuid[]) to service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- Disparo: pg_cron → pg_net → Edge Function. URL y secreto viven en Vault (notifications_url y
-- notifications_cron_secret); si faltan, no hace nada (así la migración vale en local y en la nube).
create function private.invoke_send_notifications() returns void
language plpgsql security definer set search_path = '' as $$
declare
  fn_url text;
  fn_secret text;
begin
  select decrypted_secret into fn_url from vault.decrypted_secrets where name = 'notifications_url';
  select decrypted_secret into fn_secret from vault.decrypted_secrets where name = 'notifications_cron_secret';
  if fn_url is null or fn_secret is null then
    return;
  end if;
  perform net.http_post(
    url := fn_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', fn_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
end;
$$;
revoke execute on function private.invoke_send_notifications() from public, anon, authenticated;

select cron.unschedule('send-notifications') where exists (select 1 from cron.job where jobname = 'send-notifications');
select cron.schedule('send-notifications', '*/5 * * * *', 'select private.invoke_send_notifications()');
