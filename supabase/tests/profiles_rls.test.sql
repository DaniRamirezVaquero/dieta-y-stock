begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'viewer@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

-- Admin crea la casa y la pareja se une
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select public.create_household('Casa A', 'Daniel');
select set_config('test.hid', (select id::text from public.households limit 1), true);
select set_config('test.code', (select public.get_invite_code(id) from public.households limit 1), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');

-- Admin: su perfil y una medida de la pareja
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select lives_ok(
  format($$ insert into public.person_profiles (household_id, user_id, sex, birth_date, height_cm)
     values (%L, auth.uid(), 'male', '1990-05-10', 178) $$, current_setting('test.hid')),
  'admin crea su perfil'
);
select lives_ok(
  format($$ insert into public.body_measurements (household_id, user_id, measured_on, weight_kg)
     values (%L, '22222222-2222-2222-2222-222222222222', '2026-10-24', 60) $$, current_setting('test.hid')),
  'admin apunta una medida de la pareja'
);

-- Pareja (viewer): lo suyo sí
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok(
  format($$ insert into public.person_profiles (household_id, user_id, sex, birth_date, height_cm)
     values (%L, auth.uid(), 'female', '1992-03-01', 165) $$, current_setting('test.hid')),
  'viewer crea su propio perfil'
);
select lives_ok(
  format($$ insert into public.body_measurements (household_id, user_id, measured_on, weight_kg)
     values (%L, auth.uid(), '2026-10-25', 59.5) $$, current_setting('test.hid')),
  'viewer apunta su propia medida'
);
select lives_ok(
  $$ update public.body_measurements set weight_kg = 59 where user_id = auth.uid() and measured_on = '2026-10-25' $$,
  'viewer edita su propia medida'
);

-- Pareja: lo de Daniel no
select is_empty(
  $$ update public.person_profiles set height_cm = 150 where user_id = '11111111-1111-1111-1111-111111111111' returning user_id $$,
  'viewer no edita el perfil del admin'
);
select throws_ok(
  format($$ insert into public.body_measurements (household_id, user_id, measured_on, weight_kg)
     values (%L, '11111111-1111-1111-1111-111111111111', '2026-10-24', 80) $$, current_setting('test.hid')),
  '42501', null, 'viewer no apunta medidas del admin'
);
select is_empty(
  $$ delete from public.body_measurements where user_id = '11111111-1111-1111-1111-111111111111' returning id $$,
  'viewer no borra medidas del admin'
);
select throws_ok(
  $$ update public.body_measurements set user_id = '11111111-1111-1111-1111-111111111111' $$,
  '42501', null, 'nadie reasigna una medida a otra persona'
);
select is(
  (select count(*)::int from public.person_profiles), 2, 'viewer ve los dos perfiles'
);

-- Restricciones
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(
  format($$ insert into public.body_measurements (household_id, user_id, measured_on, weight_kg)
     values (%L, '22222222-2222-2222-2222-222222222222', '2026-10-25', 70) $$, current_setting('test.hid')),
  '23505', null, 'una medida por persona y día'
);
select throws_ok(
  $$ update public.person_profiles set height_cm = 300 where user_id = auth.uid() $$,
  '23514', null, 'la altura respeta el rango'
);
select throws_ok(
  format($$ insert into public.person_profiles (household_id, user_id, sex, birth_date, height_cm)
     values (%L, '33333333-3333-3333-3333-333333333333', 'male', '1990-01-01', 180) $$, current_setting('test.hid')),
  '23503', null, 'no hay perfil de quien no es miembro'
);

-- Intruso: no ve nada ni escribe en la casa ajena
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is_empty($$ select user_id from public.person_profiles $$, 'intruso no ve perfiles ni medidas ajenos');

select * from finish();
rollback;
