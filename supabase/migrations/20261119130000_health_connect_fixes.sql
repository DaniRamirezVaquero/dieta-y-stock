-- Fase 12a (arreglos tras la revisión): las RPC de Health Connect no machacan con null lo que ya había (una métrica
-- que no se pudo leer no borra datos) y sync_daily_activity salta las filas sin ningún valor. Mismas firmas y grants.
-- rows: [{measured_on, weight_kg, body_fat_pct}] (hasta 31). Siempre escribe el usuario que llama (cada móvil trae
-- los datos de su dueño). La medida manual o de la báscula del mismo día gana: solo se actualiza una fila que ya
-- sea de Health Connect. Devuelve las filas escritas. Rangos: los de body_measurements.
create or replace function public.import_health_measurements(hid uuid, rows jsonb) returns integer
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
        set weight_kg = excluded.weight_kg,
            body_fat_pct = coalesce(excluded.body_fat_pct, public.body_measurements.body_fat_pct)
        where public.body_measurements.source = 'health_connect'
          and (public.body_measurements.weight_kg, public.body_measurements.body_fat_pct)
              is distinct from (excluded.weight_kg, coalesce(excluded.body_fat_pct, public.body_measurements.body_fat_pct));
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
create or replace function public.sync_daily_activity(hid uuid, days jsonb) returns integer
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
      -- Una fila sin ningún dato no es un día con dato.
      if (d->>'active_kcal') is null and (d->>'total_kcal') is null and (d->>'steps') is null then
        continue;
      end if;
      insert into public.daily_activity (household_id, user_id, day, active_kcal, total_kcal, steps)
      values (hid, uid, activity_day, (d->>'active_kcal')::integer, (d->>'total_kcal')::integer, (d->>'steps')::integer)
      on conflict (household_id, user_id, day) do update
        set active_kcal = coalesce(excluded.active_kcal, public.daily_activity.active_kcal),
            total_kcal = coalesce(excluded.total_kcal, public.daily_activity.total_kcal),
            steps = coalesce(excluded.steps, public.daily_activity.steps)
        where (public.daily_activity.active_kcal, public.daily_activity.total_kcal, public.daily_activity.steps)
              is distinct from (
                coalesce(excluded.active_kcal, public.daily_activity.active_kcal),
                coalesce(excluded.total_kcal, public.daily_activity.total_kcal),
                coalesce(excluded.steps, public.daily_activity.steps)
              );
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
