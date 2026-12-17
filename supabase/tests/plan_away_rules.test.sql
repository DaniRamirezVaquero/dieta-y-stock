begin;
create extension if not exists pgtap with schema extensions;
select plan(37);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

-- Fechas relativas a hoy (fecha de Madrid, como las políticas): nada puede quedar fijo en el calendario.
select set_config('test.today', ((now() at time zone 'Europe/Madrid')::date)::text, true);
select set_config('test.next_mon', (current_setting('test.today')::date
  + (8 - extract(isodow from current_setting('test.today')::date)::int))::text, true);

-- SQL de un alta de regla en la casa A; days es el literal del array y las fechas, desplazamientos desde hoy.
create function pg_temp.new_rule(person text, days text, starts int, ends int default null) returns text language sql as $$
  select format(
    'insert into public.plan_away_rules (household_id, user_id, meal, weekdays, starts_on, ends_on)
     values (%L, %L, ''breakfast'', %L, %L, %L)',
    current_setting('test.hid_a'), person, days, current_setting('test.today')::date + starts,
    current_setting('test.today')::date + ends);
$$;
-- SQL de una llamada a set_plan_away sobre el desayuno de la casa A.
create function pg_temp.toggle(on_date date, person text, away boolean) returns text language sql as $$
  select format('select public.set_plan_away(%L, %L, ''breakfast'', %L, %L)',
    current_setting('test.hid_a'), on_date, person, away);
$$;
create function pg_temp.manual(on_date date) returns int language sql as $$
  select count(*)::int from public.plan_away where plan_date = on_date and meal = 'breakfast';
$$;
create function pg_temp.skips(on_date date) returns int language sql as $$
  select count(*)::int from public.plan_away_skips where plan_date = on_date and meal = 'breakfast';
$$;

-- Casa A (admin + pareja) y casa C (intruso)
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid_a', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(current_setting('test.hid_a')::uuid), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);

-- 1-4. Estructura
select ok((select relrowsecurity from pg_class where oid = 'public.plan_away_rules'::regclass), 'RLS en plan_away_rules');
select ok((select relrowsecurity from pg_class where oid = 'public.plan_away_skips'::regclass), 'RLS en plan_away_skips');
select is(
  (select count(*)::int from pg_constraint where contype = 'f'
    and conrelid in ('public.plan_away_rules'::regclass, 'public.plan_away_skips'::regclass)
    and confrelid = 'public.households'::regclass),
  0, 'ninguna apunta a households (evita PGRST201)'
);
select ok(
  not has_function_privilege('anon', 'public.set_plan_away(uuid, date, public.meal_type, uuid, boolean)', 'execute'),
  'anon no ejecuta set_plan_away'
);

-- 5-8. Quién crea reglas
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok(pg_temp.new_rule('22222222-2222-2222-2222-222222222222', '{1,3}', 1), 'la pareja crea su regla');
select throws_ok(pg_temp.new_rule('11111111-1111-1111-1111-111111111111', '{1}', 1), '42501', null,
  'la pareja no crea una regla del admin');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select lives_ok(pg_temp.new_rule('22222222-2222-2222-2222-222222222222', '{5}', 0), 'el admin crea una de la pareja');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.plan_away_rules), 0, 'el intruso no ve ninguna');

-- 9-13. Datos que no valen
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select throws_ok(pg_temp.new_rule('22222222-2222-2222-2222-222222222222', '{1}', -1), '42501', null,
  'una regla no puede empezar en el pasado');
select throws_ok(pg_temp.new_rule('22222222-2222-2222-2222-222222222222', '{0}', 1), '23514', null, 'el día 0 no existe');
select throws_ok(pg_temp.new_rule('22222222-2222-2222-2222-222222222222', '{}', 1), '23514', null, 'sin días no vale');
select throws_ok(pg_temp.new_rule('22222222-2222-2222-2222-222222222222', '{1,8}', 1), '23514', null, 'el día 8 no existe');
select throws_ok(pg_temp.new_rule('22222222-2222-2222-2222-222222222222', '{1}', 5, 4), '23514', null,
  '«hasta» no puede ser antes de «desde»');

-- Reglas ya empezadas: solo se pueden meter como postgres.
reset role;
insert into public.plan_away_rules (id, household_id, user_id, meal, weekdays, starts_on, ends_on)
select v.id::uuid, current_setting('test.hid_a')::uuid, '22222222-2222-2222-2222-222222222222', 'lunch', '{1}',
  current_setting('test.today')::date - 14, v.ends
from (values
  ('aaaaaaaa-0000-0000-0000-000000000001', null::date),
  ('aaaaaaaa-0000-0000-0000-000000000002', current_setting('test.today')::date - 5)
) as v(id, ends);
select pg_temp.login('22222222-2222-2222-2222-222222222222');

-- 14-18. Terminar una regla
select throws_ok(
  $$ update public.plan_away_rules set ends_on = current_setting('test.today')::date - 2
     where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  '42501', null, 'no se termina antes de ayer'
);
select throws_ok(
  $$ update public.plan_away_rules set weekdays = '{2}' where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  '42501', null, 'los días de una regla no se editan'
);
select lives_ok(
  $$ update public.plan_away_rules set ends_on = current_setting('test.today')::date - 1
     where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  'una regla activa se termina ayer'
);
select lives_ok(
  $$ update public.plan_away_rules set ends_on = current_setting('test.today')::date + 5
     where id = 'aaaaaaaa-0000-0000-0000-000000000002' $$,
  'actualizar una regla terminada no da error…'
);
select is(
  (select ends_on from public.plan_away_rules where id = 'aaaaaaaa-0000-0000-0000-000000000002'),
  current_setting('test.today')::date - 5, '…pero no la toca'
);

-- 19-21. Borrar
select lives_ok($$ delete from public.plan_away_rules where meal = 'lunch' $$, 'borrar reglas empezadas no da error…');
select is((select count(*)::int from public.plan_away_rules where meal = 'lunch'), 2, '…pero no borra ninguna');
select lives_ok($$ delete from public.plan_away_rules where meal = 'breakfast' and weekdays = '{5}' $$,
  'una regla que empieza hoy se borra');

-- 22-24. set_plan_away sin regla (el domingo: la regla de la pareja es de lunes y miércoles)
select set_config('test.sun', (current_setting('test.next_mon')::date + 6)::text, true);
select lives_ok(pg_temp.toggle(current_setting('test.sun')::date, '22222222-2222-2222-2222-222222222222', true),
  'marcar fuera sin regla');
select lives_ok(pg_temp.toggle(current_setting('test.sun')::date, '22222222-2222-2222-2222-222222222222', true),
  'marcarlo dos veces no es un error');
select is(pg_temp.manual(current_setting('test.sun')::date), 1, 'queda una fila en plan_away');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select public.set_plan_away(current_setting('test.hid_a')::uuid, current_setting('test.sun')::date, 'breakfast',
  '22222222-2222-2222-2222-222222222222', false);
-- 25. Cualquier miembro usa el interruptor
select is(pg_temp.manual(current_setting('test.sun')::date), 0, 'quitarlo borra la fila');

-- 26-29. Con regla, en el lunes que cubre
select public.set_plan_away(current_setting('test.hid_a')::uuid, current_setting('test.next_mon')::date, 'breakfast',
  '22222222-2222-2222-2222-222222222222', false);
select is(pg_temp.manual(current_setting('test.next_mon')::date), 0, 'con regla, quitar no deja fila manual');
select is(pg_temp.skips(current_setting('test.next_mon')::date), 1, 'y guarda una anulación');
select public.set_plan_away(current_setting('test.hid_a')::uuid, current_setting('test.next_mon')::date, 'breakfast',
  '22222222-2222-2222-2222-222222222222', true);
select is(pg_temp.skips(current_setting('test.next_mon')::date), 0, 'volver a marcar borra la anulación');
select is(pg_temp.manual(current_setting('test.next_mon')::date), 0, 'sin crear fila manual');

-- 30-31. Regla y fila manual a la vez
insert into public.plan_away (household_id, plan_date, meal, user_id)
values (current_setting('test.hid_a')::uuid, current_setting('test.next_mon')::date, 'breakfast',
  '22222222-2222-2222-2222-222222222222');
select public.set_plan_away(current_setting('test.hid_a')::uuid, current_setting('test.next_mon')::date, 'breakfast',
  '22222222-2222-2222-2222-222222222222', false);
select is(pg_temp.manual(current_setting('test.next_mon')::date), 0, 'quitar borra la fila manual');
select is(pg_temp.skips(current_setting('test.next_mon')::date), 1, 'y anula la regla ese día');

-- 32-35. Errores y escritura directa
select throws_ok(pg_temp.toggle(current_setting('test.next_mon')::date, '33333333-3333-3333-3333-333333333333', true),
  'P0001', 'invalid_away', 'una persona de otra casa no vale');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok(pg_temp.toggle(current_setting('test.next_mon')::date, '22222222-2222-2222-2222-222222222222', true),
  'P0001', 'not_member', 'el intruso no toca el plan de otra casa');
select is((select count(*)::int from public.plan_away_skips), 0, 'el intruso no ve anulaciones');
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select throws_ok(
  format($$ insert into public.plan_away_skips (household_id, plan_date, meal, user_id) values (%L, %L, 'dinner', %L) $$,
    current_setting('test.hid_a'), current_setting('test.next_mon'), '22222222-2222-2222-2222-222222222222'),
  '42501', null, 'las anulaciones no se escriben desde la API'
);

-- 36-37. Borrar la casa se lleva reglas y anulaciones
reset role;
delete from public.households where id = current_setting('test.hid_a')::uuid;
select is((select count(*)::int from public.plan_away_rules where household_id = current_setting('test.hid_a')::uuid), 0,
  'sin reglas tras borrar la casa');
select is((select count(*)::int from public.plan_away_skips where household_id = current_setting('test.hid_a')::uuid), 0,
  'sin anulaciones tras borrar la casa');

select * from finish();
rollback;
