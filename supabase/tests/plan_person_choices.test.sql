begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

-- Casa A (admin + pareja) y casa C (intruso)
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid_a', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(current_setting('test.hid_a')::uuid), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);

-- Filas base como postgres: almuerzo con dos opciones y desayuno con una (casa A), almuerzo de la casa C.
reset role;
insert into public.diets (id, household_id, name, starts_on) values
  ('aaaaaaaa-0000-0000-0000-0000000000d1', current_setting('test.hid_a')::uuid, 'Dieta A', '2026-11-02'),
  ('cccccccc-0000-0000-0000-0000000000d1', current_setting('test.hid_c')::uuid, 'Dieta C', '2026-11-02');
insert into public.diet_slots (id, household_id, diet_id, meal) values
  ('aaaaaaaa-0000-0000-0000-0000000000a1', current_setting('test.hid_a')::uuid, 'aaaaaaaa-0000-0000-0000-0000000000d1', 'lunch'),
  ('aaaaaaaa-0000-0000-0000-0000000000a2', current_setting('test.hid_a')::uuid, 'aaaaaaaa-0000-0000-0000-0000000000d1', 'breakfast'),
  ('cccccccc-0000-0000-0000-0000000000a1', current_setting('test.hid_c')::uuid, 'cccccccc-0000-0000-0000-0000000000d1', 'lunch');
insert into public.diet_options (id, household_id, slot_id, position, name) values
  ('aaaaaaaa-0000-0000-0000-0000000000e1', current_setting('test.hid_a')::uuid, 'aaaaaaaa-0000-0000-0000-0000000000a1', 0, 'Jamón'),
  ('aaaaaaaa-0000-0000-0000-0000000000e2', current_setting('test.hid_a')::uuid, 'aaaaaaaa-0000-0000-0000-0000000000a1', 1, 'Aguacate'),
  ('aaaaaaaa-0000-0000-0000-0000000000e3', current_setting('test.hid_a')::uuid, 'aaaaaaaa-0000-0000-0000-0000000000a2', 0, 'Café'),
  ('cccccccc-0000-0000-0000-0000000000e1', current_setting('test.hid_c')::uuid, 'cccccccc-0000-0000-0000-0000000000a1', 0, 'Otra');

-- Llamada a la RPC con una sola elección en la casa A.
create function pg_temp.sql_choice(person text, opt text, meal text default 'lunch') returns text language sql as $$
  select format('select public.set_person_choices(%L, %L)', current_setting('test.hid_a'),
    jsonb_build_array(jsonb_build_object('plan_date', '2026-11-02', 'meal', meal, 'user_id', person, 'option_id', opt))::text);
$$;

select ok((select relrowsecurity from pg_class where oid = 'public.plan_person_choices'::regclass), 'RLS activado');
select is(
  (select count(*)::int from pg_constraint
    where conrelid = 'public.plan_person_choices'::regclass and confrelid = 'public.households'::regclass),
  0, 'no apunta a households (evita PGRST201)'
);

-- Un miembro (no admin) elige para la otra persona, cambia y vuelve a la de la casa
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok(
  pg_temp.sql_choice('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-0000000000e2'),
  'miembro guarda la elección de una persona'
);
select is((select option_id from public.plan_person_choices), 'aaaaaaaa-0000-0000-0000-0000000000e2'::uuid, 'queda la elección');
select lives_ok(
  pg_temp.sql_choice('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-0000000000e1'),
  'la cambia'
);
select is(
  (select array_agg(option_id) from public.plan_person_choices), array['aaaaaaaa-0000-0000-0000-0000000000e1']::uuid[],
  'upsert: una sola fila con la nueva opción'
);
select lives_ok(pg_temp.sql_choice('11111111-1111-1111-1111-111111111111', null), 'option_id null');
select is((select count(*)::int from public.plan_person_choices), 0, 'null borra la elección');

-- Validación
select throws_ok(
  pg_temp.sql_choice('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-0000000000e3'),
  'P0001', 'invalid_choice', 'opción de otro bloque (desayuno en almuerzo)'
);
select throws_ok(
  pg_temp.sql_choice('33333333-3333-3333-3333-333333333333', 'aaaaaaaa-0000-0000-0000-0000000000e1'),
  'P0001', 'invalid_choice', 'persona que no es de la casa'
);
select throws_ok(
  format($$ select public.set_person_choices(%L, '[
    {"plan_date":"2026-11-02","meal":"lunch","user_id":"11111111-1111-1111-1111-111111111111","option_id":"aaaaaaaa-0000-0000-0000-0000000000e1"},
    {"plan_date":"2026-11-02","meal":"lunch","user_id":"11111111-1111-1111-1111-111111111111","option_id":null}]') $$,
    current_setting('test.hid_a')),
  'P0001', 'invalid_choice', 'misma fecha, comida y persona dos veces'
);
select throws_ok(
  format($$ select public.set_person_choices(%L, '[{"plan_date":"ayer","meal":"lunch","user_id":"x"}]') $$,
    current_setting('test.hid_a')),
  'P0001', 'invalid_choice', 'formato inválido'
);
select throws_ok(
  format($$ select public.set_person_choices(%L, '[]') $$, current_setting('test.hid_a')),
  'P0001', 'invalid_choice', 'lista vacía'
);
select throws_ok(
  format($$ insert into public.plan_person_choices (household_id, plan_date, meal, user_id, option_id)
    values (%L, '2026-11-02', 'lunch', '22222222-2222-2222-2222-222222222222', 'aaaaaaaa-0000-0000-0000-0000000000e1') $$,
    current_setting('test.hid_a')),
  '42501', null, 'insert directo denegado'
);

-- Otra casa: ni escribe ni ve
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.set_person_choices(current_setting('test.hid_a')::uuid, '[{"plan_date":"2026-11-02","meal":"lunch","user_id":"22222222-2222-2222-2222-222222222222","option_id":"aaaaaaaa-0000-0000-0000-0000000000e2"}]');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok(
  pg_temp.sql_choice('33333333-3333-3333-3333-333333333333', null),
  'P0001', 'not_member', 'no miembro'
);
select is((select count(*)::int from public.plan_person_choices), 0, 'otra casa no ve las filas');

-- Cascadas
reset role;
delete from public.diet_options where id = 'aaaaaaaa-0000-0000-0000-0000000000e2';
-- Como postgres se ven todas las casas (también la del seed): se cuenta solo la de prueba.
select is(
  (select count(*)::int from public.plan_person_choices where household_id = current_setting('test.hid_a')::uuid),
  0, 'borrar la opción borra la elección'
);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.set_person_choices(current_setting('test.hid_a')::uuid, '[{"plan_date":"2026-11-02","meal":"lunch","user_id":"22222222-2222-2222-2222-222222222222","option_id":"aaaaaaaa-0000-0000-0000-0000000000e1"}]');
reset role;
delete from public.households where id = current_setting('test.hid_a')::uuid;
select is(
  (select count(*)::int from public.plan_person_choices where household_id = current_setting('test.hid_a')::uuid),
  0, 'borrar la casa borra en cascada'
);

select * from finish();
rollback;
