begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.hid_a() returns uuid language sql as $$ select current_setting('test.hid_a')::uuid $$;
create function pg_temp.hid_c() returns uuid language sql as $$ select current_setting('test.hid_c')::uuid $$;
-- Una fila de medida para import_health_measurements y una de actividad para sync_daily_activity.
create function pg_temp.m(d date, w numeric, f numeric) returns jsonb language sql as $$
  select jsonb_build_object('measured_on', d, 'weight_kg', w, 'body_fat_pct', f);
$$;
create function pg_temp.a(d date, act int, tot int, st int) returns jsonb language sql as $$
  select jsonb_build_object('day', d, 'active_kcal', act, 'total_kcal', tot, 'steps', st);
$$;

-- Casa A (admin + pareja) y casa C (intruso)
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid_a', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid_a()), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);

-- Medidas -------------------------------------------------------------------------------------------------------
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select is(public.import_health_measurements(pg_temp.hid_a(),
  jsonb_build_array(pg_temp.m(current_date - 3, 61.5, 24.1), pg_temp.m(current_date - 2, 61.2, null))), 2,
  'la pareja importa dos medidas suyas');
select is((select count(*)::int from public.body_measurements
  where household_id = pg_temp.hid_a() and user_id = '22222222-2222-2222-2222-222222222222' and source = 'health_connect'), 2,
  'quedan con el origen health_connect');
select is(public.import_health_measurements(pg_temp.hid_a(), jsonb_build_array(pg_temp.m(current_date - 3, 61.5, 24.1))), 0,
  'reimportar lo mismo no escribe nada');
select is(public.import_health_measurements(pg_temp.hid_a(), jsonb_build_array(pg_temp.m(current_date - 3, 61.9, 24.0))), 1,
  'reimportar con otro peso actualiza');
select is((select weight_kg from public.body_measurements
  where household_id = pg_temp.hid_a() and user_id = '22222222-2222-2222-2222-222222222222' and measured_on = current_date - 3), 61.90,
  'el peso nuevo se guarda');

-- La medida manual del mismo día gana.
insert into public.body_measurements (household_id, user_id, measured_on, source, weight_kg)
  values (pg_temp.hid_a(), '22222222-2222-2222-2222-222222222222', current_date - 5, 'manual', 70.00);
select is(public.import_health_measurements(pg_temp.hid_a(), jsonb_build_array(pg_temp.m(current_date - 5, 65, 20))), 0,
  'una medida manual del mismo día no se pisa');
select is((select weight_kg from public.body_measurements
  where household_id = pg_temp.hid_a() and user_id = '22222222-2222-2222-2222-222222222222' and measured_on = current_date - 5), 70.00,
  'el peso manual sigue igual');

-- Límites.
select throws_ok(format($q$select public.import_health_measurements(%L, (select jsonb_agg(pg_temp.m(current_date - 40 - n, 60, null)) from generate_series(1, 32) n))$q$, pg_temp.hid_a()),
  'P0001', 'invalid_rows', '32 filas son demasiadas');
select throws_ok(format($q$select public.import_health_measurements(%L, jsonb_build_array(pg_temp.m(current_date - 9, 400, null)))$q$, pg_temp.hid_a()),
  'P0001', 'invalid_rows', 'un peso fuera de rango es invalid_rows');
select throws_ok(format($q$select public.import_health_measurements(%L, jsonb_build_array(pg_temp.m(current_date + 10, 60, null)))$q$, pg_temp.hid_a()),
  'P0001', 'invalid_rows', 'una fecha futura es invalid_rows');
select throws_ok(format($q$select public.import_health_measurements(%L, '{"a":1}'::jsonb)$q$, pg_temp.hid_a()),
  'P0001', 'invalid_rows', 'lo que no es un array es invalid_rows');

-- El admin escribe solo lo suyo, aunque pueda editar a la pareja.
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is(public.import_health_measurements(pg_temp.hid_a(), jsonb_build_array(pg_temp.m(current_date - 1, 82, 18))), 1,
  'el admin importa su medida');
select is((select count(*)::int from public.body_measurements
  where household_id = pg_temp.hid_a() and measured_on = current_date - 1 and user_id = '11111111-1111-1111-1111-111111111111'), 1,
  'queda a nombre del admin (auth.uid())');

-- El intruso no entra en la casa A.
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok(format($q$select public.import_health_measurements(%L, jsonb_build_array(pg_temp.m(current_date - 1, 70, null)))$q$, pg_temp.hid_a()),
  '42501', null, 'el intruso no puede importar medidas en la casa A');
select throws_ok(format($q$select public.sync_daily_activity(%L, jsonb_build_array(pg_temp.a(current_date - 1, 300, 2300, 8000)))$q$, pg_temp.hid_a()),
  '42501', null, 'el intruso no puede subir actividad a la casa A');

-- Actividad ------------------------------------------------------------------------------------------------------
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select is(public.sync_daily_activity(pg_temp.hid_a(),
  jsonb_build_array(pg_temp.a(current_date - 1, 300, 2300, 8000), pg_temp.a(current_date - 2, null, 2400, 5000))), 2,
  'la pareja sube dos días de actividad');
select is(public.sync_daily_activity(pg_temp.hid_a(), jsonb_build_array(pg_temp.a(current_date - 1, 300, 2300, 8000))), 0,
  'resubir lo mismo no escribe nada');
select is(public.sync_daily_activity(pg_temp.hid_a(), jsonb_build_array(pg_temp.a(current_date - 1, 350, 2300, 8000))), 1,
  'con otro valor, actualiza');
select throws_ok(format($q$select public.sync_daily_activity(%L, jsonb_build_array(pg_temp.a(current_date - 1, 20000, null, null)))$q$, pg_temp.hid_a()),
  'P0001', 'invalid_rows', 'kcal activas por encima del límite son invalid_rows');

-- La purga de más de 90 días solo toca lo propio.
reset role;
insert into public.daily_activity (household_id, user_id, day, steps) values
  (pg_temp.hid_a(), '22222222-2222-2222-2222-222222222222', current_date - 100, 1000),
  (pg_temp.hid_a(), '11111111-1111-1111-1111-111111111111', current_date - 100, 1000);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.sync_daily_activity(pg_temp.hid_a(), '[]'::jsonb);
select is((select count(*)::int from public.daily_activity
  where user_id = '22222222-2222-2222-2222-222222222222' and day < current_date - 90), 0,
  'se borra la actividad propia de más de 90 días');
select is((select count(*)::int from public.daily_activity
  where user_id = '11111111-1111-1111-1111-111111111111' and day < current_date - 90), 1,
  'la de otra persona no se toca');

-- Lectura: el admin ve la actividad de la pareja; el intruso no ve nada de la casa A.
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is((select count(*)::int from public.daily_activity where user_id = '22222222-2222-2222-2222-222222222222' and day = current_date - 1), 1,
  'el admin ve la actividad de la pareja');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.daily_activity), 0, 'el intruso no ve actividad de otra casa');

-- Permisos de columna y de función -----------------------------------------------------------------------------
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select throws_ok(format($q$update public.daily_activity set household_id = %L$q$, pg_temp.hid_c()),
  '42501', null, 'household_id de daily_activity no se puede cambiar (sin grant)');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
insert into public.person_profiles (household_id, user_id, sex, birth_date, height_cm, activity_level, goal)
  values (pg_temp.hid_a(), '11111111-1111-1111-1111-111111111111', 'male', '1990-01-01', 178, 'light', 'maintain');
update public.person_profiles set use_health_activity = true where user_id = '11111111-1111-1111-1111-111111111111';
select is((select use_health_activity from public.person_profiles where user_id = '11111111-1111-1111-1111-111111111111'), true,
  'un miembro activa use_health_activity en su perfil');

select set_config('role', 'anon', true);
select throws_ok(format($q$select public.import_health_measurements(%L, '[]'::jsonb)$q$, pg_temp.hid_a()),
  '42501', null, 'anon no puede ejecutar import_health_measurements');

-- Arreglos 12a ---------------------------------------------------------------------------------------------------
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select is(public.sync_daily_activity(pg_temp.hid_a(), jsonb_build_array(pg_temp.a(current_date - 20, null, null, null))), 0,
  'una fila con los tres valores a null no se escribe');
select is((select count(*)::int from public.daily_activity
  where user_id = '22222222-2222-2222-2222-222222222222' and day = current_date - 20), 0,
  'y no deja fila de ese día');
select is(public.sync_daily_activity(pg_temp.hid_a(), jsonb_build_array(pg_temp.a(current_date - 1, null, 2400, 8000))), 1,
  'un valor nuevo con otro a null actualiza la fila');
select is((select active_kcal from public.daily_activity
  where user_id = '22222222-2222-2222-2222-222222222222' and day = current_date - 1), 350,
  'las kcal activas que ya había no se pierden con null');
select is(public.import_health_measurements(pg_temp.hid_a(), jsonb_build_array(pg_temp.m(current_date - 3, 62.0, null))), 1,
  'un peso nuevo sin grasa actualiza la medida');
select is((select body_fat_pct from public.body_measurements
  where user_id = '22222222-2222-2222-2222-222222222222' and measured_on = current_date - 3), 24.0::numeric,
  'y conserva el % de grasa que ya tenía');

select * from finish();
rollback;
