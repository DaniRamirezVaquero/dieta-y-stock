begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
-- Alta de etapa en la casa A: persona, desde, hasta (null = abierta), ajuste.
create function pg_temp.new_period(person text, from_on text, to_on text, pct numeric default -25) returns text
language sql as $$
  select format(
    'insert into public.target_periods (household_id, user_id, name, starts_on, ends_on, goal_adjustment_pct)
     values (%L, %L, ''Navidad'', %L, %L, %s)',
    current_setting('test.hid_a'), person, from_on, to_on, pct);
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid_a', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(current_setting('test.hid_a')::uuid), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select public.create_household('Casa C', 'Intruso');

-- 1. RLS activa
select ok((select relrowsecurity from pg_class where oid = 'public.target_periods'::regclass), 'RLS en target_periods');

-- 2-3. Quién crea etapas: la propia persona o el admin, no otro miembro
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok(pg_temp.new_period('22222222-2222-2222-2222-222222222222', '2026-12-20', '2027-01-04'), 'la pareja crea su etapa');
select throws_ok(pg_temp.new_period('11111111-1111-1111-1111-111111111111', '2026-12-20', '2027-01-04'), '42501', null,
  'la pareja no crea una etapa del admin');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select lives_ok(pg_temp.new_period('22222222-2222-2222-2222-222222222222', '2027-02-01', '2027-02-07'), 'el admin crea una de la pareja');

-- 5. Los miembros de la casa las ven; otra casa no
select is((select count(*)::int from public.target_periods), 2, 'el admin ve las etapas de la casa');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.target_periods), 0, 'el intruso no ve ninguna');

-- 7-9. Sin solapes por persona
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select throws_ok(pg_temp.new_period('22222222-2222-2222-2222-222222222222', '2027-01-04', '2027-01-10'), '23P01', null,
  'un solape de un día se rechaza');
select throws_ok(pg_temp.new_period('22222222-2222-2222-2222-222222222222', '2027-01-20', null), '23P01', null,
  'una etapa abierta que cubre otra posterior se rechaza');
select lives_ok(pg_temp.new_period('22222222-2222-2222-2222-222222222222', '2027-01-05', '2027-01-31'),
  'pegada a la anterior sin solapar vale');

-- 10. Otra persona puede tener las mismas fechas
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select lives_ok(pg_temp.new_period('11111111-1111-1111-1111-111111111111', '2026-12-20', '2027-01-04'),
  'el solape es por persona');

-- 11-12. Datos que no valen
select throws_ok(pg_temp.new_period('11111111-1111-1111-1111-111111111111', '2027-03-10', '2027-03-01'), '23514', null,
  'el fin no puede ser anterior al inicio');
select throws_ok(pg_temp.new_period('11111111-1111-1111-1111-111111111111', '2027-03-01', '2027-03-10', -50), '23514', null,
  'el ajuste respeta el rango de ±40 %');

-- 13. Anon no ve la tabla
select ok(not has_table_privilege('anon', 'public.target_periods', 'select'), 'anon no lee target_periods');

select * from finish();
rollback;
