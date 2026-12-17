-- Fase 12a: Health Connect. Las medidas que llegan del móvil se guardan en body_measurements con su origen;
-- la actividad diaria, en daily_activity. Solo escriben las RPC (security invoker, con la RLS de siempre).
alter type public.measurement_source add value if not exists 'health_connect';

alter table public.person_profiles add column use_health_activity boolean not null default false;
grant update (use_health_activity) on public.person_profiles to authenticated;

-- PK sustituta: con la PK sobre household_id + user_id PostgREST la vería como tabla puente (como meal_times).
-- Límites de los CHECK: mismos que ACTIVE_KCAL_MAX, TOTAL_KCAL_MAX y STEPS_MAX de src/lib/healthData.ts.
create table public.daily_activity (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null,
  day date not null,
  active_kcal integer check (active_kcal between 0 and 10000),
  total_kcal integer check (total_kcal between 0 and 20000),
  steps integer check (steps between 0 and 200000),
  updated_at timestamptz not null default now(),
  unique (household_id, user_id, day),
  foreign key (household_id, user_id) references public.household_members (household_id, user_id) on delete cascade
);
create index daily_activity_household_id_idx on public.daily_activity (household_id);
create trigger daily_activity_touch before update on public.daily_activity
  for each row execute function private.touch_updated_at();

alter table public.daily_activity enable row level security;
create policy "Miembros ven la actividad de su hogar" on public.daily_activity
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Cada persona o el admin crea su actividad" on public.daily_activity
  for insert to authenticated with check ((select private.can_edit_person(household_id, user_id)));
create policy "Cada persona o el admin edita su actividad" on public.daily_activity
  for update to authenticated
  using ((select private.can_edit_person(household_id, user_id)))
  with check ((select private.can_edit_person(household_id, user_id)));
create policy "Cada persona o el admin borra su actividad" on public.daily_activity
  for delete to authenticated using ((select private.can_edit_person(household_id, user_id)));
revoke all on public.daily_activity from anon, authenticated;
grant select, insert, delete on public.daily_activity to authenticated;
grant update (active_kcal, total_kcal, steps) on public.daily_activity to authenticated;

-- rows: [{measured_on, weight_kg, body_fat_pct}] (hasta 31). Siempre escribe el usuario que llama (cada móvil trae
-- los datos de su dueño). La medida manual o de la báscula del mismo día gana: solo se actualiza una fila que ya
-- sea de Health Connect. Devuelve las filas escritas. Rangos: los de body_measurements.
create function public.import_health_measurements(hid uuid, rows jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  max_rows constant int := 31;
  uid uuid := (select auth.uid());
  r jsonb;
  written int := 0;
  n int;
  measured date;
begin
  if coalesce(jsonb_typeof(rows), '') <> 'array' or jsonb_array_length(rows) > max_rows then
    raise exception 'invalid_rows';
  end if;
  for r in select * from jsonb_array_elements(rows) loop
    begin
      measured := (r->>'measured_on')::date;
      if measured is null or measured > current_date + 1 then
        raise exception 'invalid_rows';
      end if;
      insert into public.body_measurements (household_id, user_id, measured_on, source, weight_kg, body_fat_pct)
      values (hid, uid, measured, 'health_connect', (r->>'weight_kg')::numeric, (r->>'body_fat_pct')::numeric)
      on conflict (household_id, user_id, measured_on) do update
        set weight_kg = excluded.weight_kg, body_fat_pct = excluded.body_fat_pct
        where public.body_measurements.source = 'health_connect'
          and (public.body_measurements.weight_kg, public.body_measurements.body_fat_pct)
              is distinct from (excluded.weight_kg, excluded.body_fat_pct);
      get diagnostics n = row_count;
      written := written + n;
    exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format
      or not_null_violation or check_violation or numeric_value_out_of_range then
      raise exception 'invalid_rows';
    end;
  end loop;
  return written;
end;
$$;
revoke execute on function public.import_health_measurements(uuid, jsonb) from public, anon;
grant execute on function public.import_health_measurements(uuid, jsonb) to authenticated;

-- days: [{day, active_kcal, total_kcal, steps}] (hasta 31). Igual: solo escribe el usuario que llama. Al final borra
-- su actividad de más de 90 días. Devuelve las filas escritas (nuevas o con algún valor distinto).
create function public.sync_daily_activity(hid uuid, days jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  max_rows constant int := 31;
  keep_days constant int := 90;
  uid uuid := (select auth.uid());
  d jsonb;
  written int := 0;
  n int;
  activity_day date;
begin
  if coalesce(jsonb_typeof(days), '') <> 'array' or jsonb_array_length(days) > max_rows then
    raise exception 'invalid_rows';
  end if;
  for d in select * from jsonb_array_elements(days) loop
    begin
      activity_day := (d->>'day')::date;
      if activity_day is null or activity_day > current_date + 1 then
        raise exception 'invalid_rows';
      end if;
      insert into public.daily_activity (household_id, user_id, day, active_kcal, total_kcal, steps)
      values (hid, uid, activity_day, (d->>'active_kcal')::integer, (d->>'total_kcal')::integer, (d->>'steps')::integer)
      on conflict (household_id, user_id, day) do update
        set active_kcal = excluded.active_kcal, total_kcal = excluded.total_kcal, steps = excluded.steps
        where (public.daily_activity.active_kcal, public.daily_activity.total_kcal, public.daily_activity.steps)
              is distinct from (excluded.active_kcal, excluded.total_kcal, excluded.steps);
      get diagnostics n = row_count;
      written := written + n;
    exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format
      or not_null_violation or check_violation or numeric_value_out_of_range then
      raise exception 'invalid_rows';
    end;
  end loop;
  delete from public.daily_activity
    where household_id = hid and user_id = uid and day < current_date - keep_days;
  return written;
end;
$$;
revoke execute on function public.sync_daily_activity(uuid, jsonb) from public, anon;
grant execute on function public.sync_daily_activity(uuid, jsonb) to authenticated;
