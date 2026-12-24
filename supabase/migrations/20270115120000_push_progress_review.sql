-- Issue 73 H: aviso «revisión de progreso lista». La propuesta de kcal (fase 43 E) solo la sabe calcular la app: deja aquí
-- que hay una pendiente y el cron avisa al día siguiente, una vez.
alter type public.notification_kind add value if not exists 'progress_review';

alter table public.notification_settings add column progress_review_enabled boolean not null default true;
grant update (progress_review_enabled) on public.notification_settings to authenticated;
grant insert (progress_review_enabled) on public.notification_settings to authenticated;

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
        thaw_out_enabled, progress_review_enabled)
    values (hid, (select auth.uid()), (settings->>'thaw_enabled')::boolean, (settings->>'thaw_time')::time,
      (settings->>'cooking_enabled')::boolean, (settings->>'cooking_lead_min')::smallint,
      coalesce((settings->>'missing_enabled')::boolean, true), coalesce((settings->>'missing_time')::time, time '19:00'),
      coalesce((settings->>'missing_morning_time')::time, time '10:00'),
      coalesce((settings->>'auto_confirm_enabled')::boolean, true), coalesce((settings->>'shake_enabled')::boolean, true),
      coalesce((settings->>'weigh_enabled')::boolean, false),
      coalesce((settings->>'weigh_weekday_time')::time, time '07:00'),
      coalesce((settings->>'weigh_weekend_time')::time, time '08:30'),
      coalesce((settings->>'thaw_out_enabled')::boolean, true),
      coalesce((settings->>'progress_review_enabled')::boolean, true))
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
      thaw_out_enabled = coalesce((settings->>'thaw_out_enabled')::boolean, ns.thaw_out_enabled),
      progress_review_enabled = coalesce((settings->>'progress_review_enabled')::boolean, ns.progress_review_enabled);
  exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format
    or not_null_violation or numeric_value_out_of_range or check_violation then
    raise exception 'invalid_settings';
  end;
end;
$$;

-- Personal: solo la propia persona la ve y la escribe.
create table public.progress_review_pending (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null,
  proposed_on date not null default current_date,
  primary key (household_id, user_id),
  foreign key (household_id, user_id) references public.household_members (household_id, user_id) on delete cascade
);
alter table public.progress_review_pending enable row level security;
create policy "Cada cual ve su propuesta pendiente" on public.progress_review_pending
  for select to authenticated using (user_id = (select auth.uid()) and (select private.is_household_member(household_id)));
create policy "Cada cual apunta su propuesta pendiente" on public.progress_review_pending
  for insert to authenticated with check (user_id = (select auth.uid()) and (select private.is_household_member(household_id)));
create policy "Cada cual retira su propuesta pendiente" on public.progress_review_pending
  for delete to authenticated using (user_id = (select auth.uid()) and (select private.is_household_member(household_id)));
revoke all on public.progress_review_pending from anon, authenticated;
grant select, delete on public.progress_review_pending to authenticated;
grant insert (household_id, user_id, proposed_on) on public.progress_review_pending to authenticated;

-- El reclamo de 20270114120000_push_native.sql pasa a private.claim_native sin cambios y el público le añade este aviso.
alter function public.claim_due_notifications(timestamptz) set schema private;
alter function private.claim_due_notifications(timestamptz) rename to claim_native;
revoke execute on function private.claim_native(timestamptz) from public, anon, authenticated, service_role;

create function public.claim_due_notifications(at_time timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  send_at constant time := time '11:00';
  send_window constant interval := interval '30 minutes';
  result jsonb;
  p record;
  local_now timestamp;
  local_today date;
  new_log bigint;
begin
  result := private.claim_native(at_time);

  for p in
    select r.household_id, r.user_id, r.proposed_on, coalesce(s.time_zone, 'Europe/Madrid') as tz
    from public.progress_review_pending r
    left join public.notification_settings s on s.household_id = r.household_id and s.user_id = r.user_id
    where coalesce(s.progress_review_enabled, true) and exists (
      select 1 from public.push_subscriptions ps where ps.household_id = r.household_id and ps.user_id = r.user_id
    )
  loop
    local_now := at_time at time zone p.tz;
    local_today := local_now::date;
    continue when not (local_now >= local_today + send_at and local_now < local_today + send_at + send_window);
    -- El mismo día no: la propuesta se acaba de calcular con la app abierta. Pasada una semana ya no es noticia.
    continue when p.proposed_on >= local_today or p.proposed_on < local_today - 7;
    -- Ya decidida (aceptada o «Ahora no») o avisada hace menos de los 14 días que separan dos propuestas.
    continue when exists (select 1 from public.person_profiles pp where pp.household_id = p.household_id
      and pp.user_id = p.user_id and pp.kcal_proposal_on >= p.proposed_on);
    continue when exists (select 1 from public.notification_log l where l.user_id = p.user_id
      and l.kind = 'progress_review' and l.meal_date > local_today - 14);

    insert into public.notification_log (household_id, user_id, kind, meal_date)
    values (p.household_id, p.user_id, 'progress_review', local_today)
    on conflict (user_id, kind, meal_date) where meal is null do nothing
    returning id into new_log;
    continue when new_log is null;

    result := result || jsonb_build_array(jsonb_build_object(
      'log_id', new_log, 'user_id', p.user_id, 'household_id', p.household_id, 'kind', 'progress_review',
      'meal_date', local_today, 'meal', null, 'today', local_today, 'items', '[]'::jsonb,
      'subscriptions', private.push_targets(p.household_id, p.user_id)));
    new_log := null;
  end loop;

  return result;
end;
$$;
revoke execute on function public.claim_due_notifications(timestamptz) from public, anon, authenticated;
grant execute on function public.claim_due_notifications(timestamptz) to service_role;
