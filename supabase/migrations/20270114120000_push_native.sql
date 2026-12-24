-- Issue 73 (segunda entrega): aviso nativo de Android con botones, aviso de descongelar fijado, «saca X de la nevera»
-- (thaw_out) y batido «Tomado» desde el propio aviso. Todo aditivo: el cliente y la función anteriores siguen valiendo.

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Qué móviles saben pintar el aviso nativo. Un APK viejo se queda en false y recibe el `notification` de siempre.
alter table public.push_subscriptions add column native_ui boolean not null default false;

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
  insert into public.push_subscriptions (household_id, user_id, channel, endpoint, p256dh, auth, native_ui)
  values (hid, uid, ch, ep, p256, au, ch = 'fcm' and coalesce(sub->'native_ui' = 'true'::jsonb, false))
  returning id into sid;
  return sid;
end;
$$;

create or replace function private.push_targets(hid uuid, uid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', ps.id, 'channel', ps.channel, 'endpoint', ps.endpoint, 'p256dh', ps.p256dh, 'auth', ps.auth,
    'native_ui', ps.native_ui)
    order by ps.channel, ps.id), '[]'::jsonb)
  from public.push_subscriptions ps
  where ps.household_id = hid and ps.user_id = uid;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Ajuste del aviso «Saca X de la nevera».
alter type public.notification_kind add value if not exists 'thaw_out';

alter table public.notification_settings add column thaw_out_enabled boolean not null default true;
grant update (thaw_out_enabled) on public.notification_settings to authenticated;
grant insert (thaw_out_enabled) on public.notification_settings to authenticated;

alter table public.notification_log add column cleared_at timestamptz;

create or replace function public.save_notification_settings(hid uuid, settings jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if coalesce(jsonb_typeof(settings), '') <> 'object' then
    raise exception 'invalid_settings';
  end if;
  begin
    insert into public.notification_settings as ns
      (household_id, user_id, thaw_enabled, thaw_time, cooking_enabled, cooking_lead_min, missing_enabled, missing_time,
        missing_morning_time, auto_confirm_enabled, shake_enabled, weigh_enabled, weigh_weekday_time, weigh_weekend_time,
        thaw_out_enabled)
    values (hid, (select auth.uid()), (settings->>'thaw_enabled')::boolean, (settings->>'thaw_time')::time,
      (settings->>'cooking_enabled')::boolean, (settings->>'cooking_lead_min')::smallint,
      coalesce((settings->>'missing_enabled')::boolean, true), coalesce((settings->>'missing_time')::time, time '19:00'),
      coalesce((settings->>'missing_morning_time')::time, time '10:00'),
      coalesce((settings->>'auto_confirm_enabled')::boolean, true), coalesce((settings->>'shake_enabled')::boolean, true),
      coalesce((settings->>'weigh_enabled')::boolean, false),
      coalesce((settings->>'weigh_weekday_time')::time, time '07:00'),
      coalesce((settings->>'weigh_weekend_time')::time, time '08:30'),
      coalesce((settings->>'thaw_out_enabled')::boolean, true))
    on conflict (household_id, user_id) do update set thaw_enabled = excluded.thaw_enabled,
      thaw_time = excluded.thaw_time, cooking_enabled = excluded.cooking_enabled,
      cooking_lead_min = excluded.cooking_lead_min,
      missing_enabled = coalesce((settings->>'missing_enabled')::boolean, ns.missing_enabled),
      missing_time = coalesce((settings->>'missing_time')::time, ns.missing_time),
      missing_morning_time = coalesce((settings->>'missing_morning_time')::time, ns.missing_morning_time),
      auto_confirm_enabled = coalesce((settings->>'auto_confirm_enabled')::boolean, ns.auto_confirm_enabled),
      shake_enabled = coalesce((settings->>'shake_enabled')::boolean, ns.shake_enabled),
      weigh_enabled = coalesce((settings->>'weigh_enabled')::boolean, ns.weigh_enabled),
      weigh_weekday_time = coalesce((settings->>'weigh_weekday_time')::time, ns.weigh_weekday_time),
      weigh_weekend_time = coalesce((settings->>'weigh_weekend_time')::time, ns.weigh_weekend_time),
      thaw_out_enabled = coalesce((settings->>'thaw_out_enabled')::boolean, ns.thaw_out_enabled);
  exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format
    or not_null_violation or numeric_value_out_of_range or check_violation then
    raise exception 'invalid_settings';
  end;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. «Tomado» desde el aviso. La dosis del batido solo la sabe la app: la sube aquí (`only_shake`: esa comida es solo
-- el batido, así que marcarlo la apunta).
create table public.shake_doses (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null,
  dose_date date not null,
  meal public.meal_type not null,
  food_id uuid not null,
  grams numeric not null check (grams > 0 and grams <= 1000),
  only_shake boolean not null default false,
  primary key (household_id, user_id, dose_date),
  foreign key (household_id, food_id) references public.foods (household_id, id) on delete cascade
);
alter table public.shake_doses enable row level security;
create policy "Miembros ven las dosis del batido" on public.shake_doses
  for select to authenticated using ((select private.is_household_member(household_id)));
revoke all on public.shake_doses from anon, authenticated;
grant select on public.shake_doses to authenticated;

create function public.sync_shake_doses(hid uuid, from_date date, to_date date, doses jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  if from_date is null or to_date is null or to_date < from_date or to_date - from_date > 14
    or coalesce(jsonb_typeof(doses), '') <> 'array' or jsonb_array_length(doses) > 100 then
    raise exception 'invalid_doses';
  end if;
  delete from public.shake_doses where household_id = hid and (dose_date between from_date and to_date
    or dose_date < current_date - 2);
  begin
    insert into public.shake_doses (household_id, user_id, dose_date, meal, food_id, grams, only_shake)
    select hid, (d->>'user_id')::uuid, (d->>'date')::date, (d->>'meal')::public.meal_type, (d->>'food_id')::uuid,
      round((d->>'grams')::numeric, 1), coalesce((d->>'only')::boolean, false)
    from jsonb_array_elements(doses) d
    where (d->>'date')::date between from_date and to_date
      and exists (select 1 from public.household_members m where m.household_id = hid and m.user_id = (d->>'user_id')::uuid)
    on conflict (household_id, user_id, dose_date) do nothing;
  exception when others then
    raise exception 'invalid_doses';
  end;
end;
$$;
revoke execute on function public.sync_shake_doses(uuid, date, date, jsonb) from public, anon;
grant execute on function public.sync_shake_doses(uuid, date, date, jsonb) to authenticated;

-- Batido marcado como tomado antes (o después) de apuntar su comida. Solo lo escribe la Edge Function.
create table public.shake_marks (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null,
  mark_date date not null,
  meal public.meal_type not null,
  food_id uuid not null,
  grams numeric not null check (grams > 0 and grams <= 1000),
  created_at timestamptz not null default now(),
  primary key (household_id, user_id, mark_date),
  foreign key (household_id, food_id) references public.foods (household_id, id) on delete cascade
);
alter table public.shake_marks enable row level security;
create policy "Miembros ven los batidos marcados" on public.shake_marks
  for select to authenticated using ((select private.is_household_member(household_id)));
revoke all on public.shake_marks from anon, authenticated;
grant select on public.shake_marks to authenticated;

-- La de 20261217120000_auto_confirm_notices.sql más la marca del aviso.
create or replace function private.shake_taken(hid uuid, uid uuid, day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.shake_marks sm where sm.household_id = hid and sm.user_id = uid and sm.mark_date = day
  ) or exists (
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

-- Suma el batido marcado al registro de su comida: línea del batido, macros y salida del stock. No hace nada si el
-- registro ya lo lleva o si esa comida no se comió en casa.
create function private.apply_shake_mark(hid uuid, uid uuid, day date, which public.meal_type) returns void
language plpgsql security definer set search_path = '' as $$
declare
  mark public.shake_marks;
  log public.meal_logs;
  food public.foods;
  line_key text;
  merged jsonb;
  got numeric;
begin
  select * into mark from public.shake_marks sm
  where sm.household_id = hid and sm.user_id = uid and sm.mark_date = day and sm.meal = which;
  if not found then
    return;
  end if;
  select * into log from public.meal_logs ml
  where ml.household_id = hid and ml.user_id = uid and ml.plan_date = day and ml.meal = which for update;
  if not found or log.status::text not in ('eaten', 'adjusted') then
    return;
  end if;
  line_key := 'shake:' || mark.food_id || ':' || uid;
  if coalesce((log.detail->'lines'->>line_key)::numeric, 0) > 0 then
    return;
  end if;
  select * into food from public.foods f where f.household_id = hid and f.id = mark.food_id;
  if not found then
    return;
  end if;
  merged := coalesce(log.detail, '{"v": 1, "mains": {}, "lines": {}, "other": []}'::jsonb);
  merged := jsonb_set(merged, '{lines}', coalesce(merged->'lines', '{}'::jsonb) || jsonb_build_object(line_key, mark.grams));
  update public.meal_logs ml set
    detail = merged,
    kcal = round(ml.kcal + food.kcal_100g * mark.grams / 100, 1),
    protein_g = round(ml.protein_g + food.protein_100g * mark.grams / 100, 1),
    carbs_g = round(ml.carbs_g + food.carbs_100g * mark.grams / 100, 1),
    fat_g = round(ml.fat_g + food.fat_100g * mark.grams / 100, 1)
  where ml.household_id = hid and ml.user_id = uid and ml.plan_date = day and ml.meal = which;
  -- Lo de «hay / no hay» no descuenta stock (como al confirmar en la app).
  if food.stock_mode <> 'presence' then
    got := private.consume_food(hid, mark.food_id, mark.grams, day, which, uid, uid);
    if got < mark.grams - 0.005 then
      update public.meal_confirmations c
      set missing = c.missing || jsonb_build_array(jsonb_build_object(
        'food_id', mark.food_id, 'quantity', round(mark.grams - got, 2), 'user_id', uid))
      where c.household_id = hid and c.plan_date = day and c.meal = which;
    end if;
  end if;
end;
$$;
revoke execute on function private.apply_shake_mark(uuid, uuid, date, public.meal_type) from public, anon, authenticated;

-- La automática apunta la comida sin el batido (fase 46): si ya estaba marcado, se suma entonces.
create function private.on_auto_confirmed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.apply_shake_mark(new.household_id, new.user_id, new.plan_date, new.meal);
  return null;
end;
$$;
revoke execute on function private.on_auto_confirmed() from public, anon, authenticated;
create trigger meal_logs_auto_shake after update of auto_confirmed on public.meal_logs
for each row when (new.auto_confirmed and not old.auto_confirmed) execute function private.on_auto_confirmed();

-- El botón «Tomado». Idempotente: un segundo toque devuelve 'already' sin escribir nada.
create function public.notification_shake_taken(person uuid, hid uuid, on_date date) returns text
language plpgsql security definer set search_path = '' as $$
declare
  dose public.shake_doses;
  food public.foods;
  logged boolean;
begin
  if not exists (select 1 from public.household_members m where m.household_id = hid and m.user_id = person) then
    raise exception 'not_member';
  end if;
  if on_date is null or on_date < current_date - 1 or on_date > current_date + 1 then
    raise exception 'expired';
  end if;
  -- Dos toques a la vez: el segundo espera al primero.
  perform pg_advisory_xact_lock(hashtextextended(person::text || on_date::text, 73));
  if private.shake_taken(hid, person, on_date) then
    return 'already';
  end if;
  select * into dose from public.shake_doses d
  where d.household_id = hid and d.user_id = person and d.dose_date = on_date;
  if not found then
    raise exception 'no_dose';
  end if;
  insert into public.shake_marks (household_id, user_id, mark_date, meal, food_id, grams)
  values (hid, person, on_date, dose.meal, dose.food_id, dose.grams);

  logged := exists (
    select 1 from public.meal_logs ml
    where ml.household_id = hid and ml.user_id = person and ml.plan_date = on_date and ml.meal = dose.meal
  );
  if logged then
    perform private.apply_shake_mark(hid, person, on_date, dose.meal);
  elsif dose.only_shake then
    -- La comida es solo el batido: marcarlo es apuntarla.
    select * into food from public.foods f where f.household_id = hid and f.id = dose.food_id;
    perform private.confirm_meal_core(hid, on_date, dose.meal,
      jsonb_build_array(jsonb_build_object('user_id', person, 'status', 'eaten', 'from_pot', false,
        'kcal', food.kcal_100g * dose.grams / 100, 'protein', food.protein_100g * dose.grams / 100,
        'carbs', food.carbs_100g * dose.grams / 100, 'fat', food.fat_100g * dose.grams / 100,
        'detail', jsonb_build_object('v', 1, 'mains', '{}'::jsonb, 'other', '[]'::jsonb,
          'lines', jsonb_build_object('shake:' || dose.food_id || ':' || person, dose.grams)))),
      case when food.stock_mode = 'presence' then '[]'::jsonb
        else jsonb_build_array(jsonb_build_object('food_id', dose.food_id, 'quantity', dose.grams, 'user_id', person)) end,
      null, '[]', person);
  end if;
  return 'ok';
end;
$$;
revoke execute on function public.notification_shake_taken(uuid, uuid, date) from public, anon, authenticated;
grant execute on function public.notification_shake_taken(uuid, uuid, date) to service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. ¿Sigue habiendo algo que descongelar para ese día? La misma regla que el aviso (thaw), sin cantidades.
create function private.thaw_pending(hid uuid, uid uuid, target date, local_today date) returns boolean
language sql stable security definer set search_path = '' as $$
  with needs as (
    select n.* from public.meal_needs n
    where n.household_id = hid
      and (n.need_date = target or (n.need_date = local_today and local_today < target and private.meal_pending(n)))
  )
  select exists (
    select 1
    from (
      select fid,
        bool_or(n.need_date = target and uid = any (n.diner_ids)) as mine,
        nullif(sum(coalesce((n.food_grams->>fid::text)::numeric, 0)) filter (where n.need_date = target), 0) as grams,
        coalesce(sum((n.food_grams->>fid::text)::numeric) filter (where n.need_date < target), 0) as earlier
      from needs n cross join lateral unnest(n.food_ids) as fid
      group by fid
    ) need
    join public.foods f on f.household_id = hid and f.id = need.fid and f.thaw_needed and f.stock_mode <> 'presence'
    cross join lateral (
      select coalesce(sum(l.quantity) filter (where l.location = 'freezer'), 0) as frz,
        coalesce(sum(l.quantity) filter (where l.location <> 'freezer'), 0) as oth
      from public.stock_levels l where l.household_id = hid and l.food_id = need.fid
    ) s
    where need.mine and s.frz > 0 and not private.covered_outside_freezer(s.oth, need.grams + need.earlier, 0.5)
  ) or exists (
    select 1
    from (
      select did,
        bool_or(n.need_date = target and uid = any (n.diner_ids)) as mine,
        nullif(sum(cardinality(n.diner_ids)) filter (where n.need_date = target), 0) as servings,
        coalesce(sum(cardinality(n.diner_ids)) filter (where n.need_date < target), 0) as earlier
      from needs n cross join lateral unnest(n.dish_ids) as did
      group by did
    ) need
    cross join lateral (
      select coalesce(sum(l.quantity) filter (where l.location = 'freezer'), 0) as frz,
        coalesce(sum(l.quantity) filter (where l.location <> 'freezer'), 0) as oth
      from public.stock_levels l where l.household_id = hid and l.dish_id = need.did
    ) s
    where need.mine and s.frz > 0 and not private.covered_outside_freezer(s.oth, need.servings + need.earlier, 0)
  );
$$;
revoke execute on function private.thaw_pending(uuid, uuid, date, date) from public, anon, authenticated;

-- Lo que se descongeló (salió del congelador hace poco), está en la nevera y es de esta comida.
create function private.thaw_out_items(need public.meal_needs, at_time timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(t.item order by t.name), '[]'::jsonb)
  from (
    select f.name, jsonb_build_object('type', 'thaw_out', 'name', f.name, 'meal', need.meal::text,
      'cut', (
        select di.prep from public.dish_ingredients di
        where di.household_id = need.household_id and di.food_id = f.id and di.dish_id = any (need.dish_ids)
          and di.prep is not null
        order by di.prep limit 1
      )) as item
    from public.foods f
    where f.household_id = need.household_id and f.id = any (need.food_ids) and f.thaw_needed
      and f.stock_mode <> 'presence'
      and exists (
        select 1 from public.stock_items s
        join public.stock_movements m on m.household_id = s.household_id and m.item_id = s.id
        where s.household_id = need.household_id and s.food_id = f.id and m.kind = 'move'
          and m.from_location = 'freezer' and m.created_at >= at_time - interval '72 hours'
      )
      and (
        select coalesce(sum(l.quantity), 0) from public.stock_levels l
        where l.household_id = need.household_id and l.food_id = f.id and l.location = 'fridge'
      ) > 0
      and private.covered_outside_freezer(
        (select coalesce(sum(l.quantity), 0) from public.stock_levels l
          where l.household_id = need.household_id and l.food_id = f.id and l.location <> 'freezer'),
        nullif((need.food_grams->>f.id::text)::numeric, 0), 0.5)
    union all
    select d.name, jsonb_build_object('type', 'thaw_out', 'name', d.name, 'meal', need.meal::text, 'cut', null)
    from public.dishes d
    where d.household_id = need.household_id and d.id = any (need.dish_ids)
      and exists (
        select 1 from public.stock_items s
        join public.stock_movements m on m.household_id = s.household_id and m.item_id = s.id
        where s.household_id = need.household_id and s.dish_id = d.id and m.kind = 'move'
          and m.from_location = 'freezer' and m.created_at >= at_time - interval '72 hours'
      )
      and (
        select coalesce(sum(l.quantity), 0) from public.stock_levels l
        where l.household_id = need.household_id and l.dish_id = d.id and l.location = 'fridge'
      ) > 0
  ) t;
$$;
revoke execute on function private.thaw_out_items(public.meal_needs, timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 5. El reclamo de avisos: el de 20270101120000_push_thaw_packs.sql pasa a private.claim_core sin cambios, y el público
-- le añade lo nuevo. Quien toque los avisos anteriores re-emite private.claim_core, no el público.
alter function public.claim_due_notifications(timestamptz) set schema private;
alter function private.claim_due_notifications(timestamptz) rename to claim_core;
revoke execute on function private.claim_core(timestamptz) from public, anon, authenticated, service_role;

create function public.claim_due_notifications(at_time timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  send_window constant interval := interval '30 minutes';
  thaw_out_lead constant interval := interval '60 minutes';
  core jsonb;
  result jsonb := '[]'::jsonb;
  e jsonb;
  entry public.notification_log;
  p record;
  n public.meal_needs;
  local_today date;
  meal_at time;
  send_at timestamptz;
  items jsonb;
  targets jsonb;
  new_log bigint;
begin
  core := private.claim_core(at_time);

  -- Lo que necesitan los botones y el aviso fijado.
  for e in select * from jsonb_array_elements(core) loop
    select * into entry from public.notification_log l where l.id = (e->>'log_id')::bigint;
    e := e || jsonb_build_object('household_id', entry.household_id);
    if e->>'kind' = 'thaw' then
      -- El fijado se retira solo, como tarde, cuando pasa la última comida para la que era.
      e := e || jsonb_build_object('expires_at', (
        select max(((entry.meal_date + private.person_meal_time(entry.household_id, entry.user_id, entry.meal_date,
            (i->>'meal')::public.meal_type))
          at time zone coalesce((select s.time_zone from public.notification_settings s
            where s.household_id = entry.household_id and s.user_id = entry.user_id), 'Europe/Madrid')))
        from jsonb_array_elements(e->'items') i
      ));
    elsif e->>'kind' in ('shake', 'shake_late') then
      e := e || jsonb_build_object('can_take', exists (
        select 1 from public.shake_doses d
        where d.household_id = entry.household_id and d.user_id = entry.user_id and d.dose_date = entry.meal_date
      ));
    end if;
    result := result || jsonb_build_array(e);
  end loop;

  -- «Saca X de la nevera»: una hora antes de cada comida, si lo descongelado sigue en la nevera.
  for p in
    select m.household_id, m.user_id, coalesce(s.time_zone, 'Europe/Madrid') as tz
    from public.household_members m
    left join public.notification_settings s on s.household_id = m.household_id and s.user_id = m.user_id
    where coalesce(s.thaw_out_enabled, true) and exists (
      select 1 from public.push_subscriptions ps where ps.household_id = m.household_id and ps.user_id = m.user_id
    )
  loop
    local_today := (at_time at time zone p.tz)::date;
    for n in
      select * from public.meal_needs mn
      where mn.household_id = p.household_id and mn.need_date = local_today and p.user_id = any (mn.diner_ids)
        and not private.meal_logged(mn, p.user_id)
      order by mn.meal
    loop
      meal_at := private.person_meal_time(p.household_id, p.user_id, local_today, n.meal);
      send_at := (local_today + meal_at - thaw_out_lead) at time zone p.tz;
      continue when not (send_at <= at_time and at_time < send_at + send_window);
      items := private.thaw_out_items(n, at_time);
      continue when jsonb_array_length(items) = 0;

      insert into public.notification_log (household_id, user_id, kind, meal_date, meal)
      values (p.household_id, p.user_id, 'thaw_out', local_today, n.meal)
      on conflict (user_id, kind, meal_date, meal) where meal is not null do nothing
      returning id into new_log;
      continue when new_log is null;

      result := result || jsonb_build_array(jsonb_build_object(
        'log_id', new_log, 'user_id', p.user_id, 'household_id', p.household_id, 'kind', 'thaw_out',
        'meal_date', local_today, 'meal', n.meal::text, 'today', local_today, 'items', items,
        'expires_at', (local_today + meal_at) at time zone p.tz,
        'subscriptions', private.push_targets(p.household_id, p.user_id)));
      new_log := null;
    end loop;
  end loop;

  -- El aviso fijado de descongelar que ya no tiene nada pendiente se retira del móvil (solo el nativo puede).
  for entry in
    select * from public.notification_log l
    where l.kind = 'thaw' and l.cleared_at is null and l.sent > 0
      and l.meal_date >= (at_time at time zone 'Europe/Madrid')::date
  loop
    local_today := (at_time at time zone coalesce((select s.time_zone from public.notification_settings s
      where s.household_id = entry.household_id and s.user_id = entry.user_id), 'Europe/Madrid'))::date;
    continue when private.thaw_pending(entry.household_id, entry.user_id, entry.meal_date, local_today);
    update public.notification_log l set cleared_at = at_time where l.id = entry.id;
    select coalesce(jsonb_agg(t), '[]'::jsonb) into targets
    from jsonb_array_elements(private.push_targets(entry.household_id, entry.user_id)) t
    where t->>'channel' = 'fcm' and (t->>'native_ui')::boolean;
    continue when jsonb_array_length(targets) = 0;
    result := result || jsonb_build_array(jsonb_build_object(
      'log_id', entry.id, 'user_id', entry.user_id, 'household_id', entry.household_id, 'kind', 'thaw_clear',
      'meal_date', entry.meal_date, 'meal', null, 'today', local_today, 'items', '[]'::jsonb,
      'subscriptions', targets));
  end loop;

  return result;
end;
$$;
revoke execute on function public.claim_due_notifications(timestamptz) from public, anon, authenticated;
grant execute on function public.claim_due_notifications(timestamptz) to service_role;
