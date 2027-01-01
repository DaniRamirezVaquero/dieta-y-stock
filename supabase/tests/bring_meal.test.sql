-- Issue 453: traer la comida de otro día (from_date, bring_meal y mcp_bring_meal).
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
-- Lunes de la semana que viene: destino y origen quedan siempre en el futuro y en la misma semana.
create function pg_temp.monday() returns date language sql as $$
  select (date_trunc('week', (now() at time zone 'Europe/Madrid'))::date + 7)
$$;
create function pg_temp.bring(opt text, person uuid default null, src int default 1, dst int default 4, meal public.meal_type default 'lunch')
returns void language sql as $$
  select public.bring_meal(pg_temp.hid(), pg_temp.monday() + dst, meal, pg_temp.monday() + src, opt::uuid, person);
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid()), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');

reset role;
insert into public.diets (id, household_id, name, starts_on) values
  ('aaaaaaaa-0000-0000-0000-0000000000d1', current_setting('test.hid')::uuid, 'Dieta', current_date - 14);
insert into public.diet_slots (id, household_id, diet_id, meal) values
  ('aaaaaaaa-0000-0000-0000-0000000000a1', current_setting('test.hid')::uuid, 'aaaaaaaa-0000-0000-0000-0000000000d1', 'lunch'),
  ('aaaaaaaa-0000-0000-0000-0000000000a2', current_setting('test.hid')::uuid, 'aaaaaaaa-0000-0000-0000-0000000000d1', 'breakfast');
insert into public.diet_options (id, household_id, slot_id, position, name) values
  ('aaaaaaaa-0000-0000-0000-0000000000e1', current_setting('test.hid')::uuid, 'aaaaaaaa-0000-0000-0000-0000000000a1', 0, 'Salmón'),
  ('aaaaaaaa-0000-0000-0000-0000000000e2', current_setting('test.hid')::uuid, 'aaaaaaaa-0000-0000-0000-0000000000a1', 1, 'Merluza'),
  ('aaaaaaaa-0000-0000-0000-0000000000e3', current_setting('test.hid')::uuid, 'aaaaaaaa-0000-0000-0000-0000000000a2', 0, 'Café');

select has_column('public', 'plan_choices', 'from_date', 'la casa guarda de qué día viene');
select has_column('public', 'plan_person_choices', 'from_date', 'y cada persona');

select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.set_person_choices(pg_temp.hid(), jsonb_build_array(jsonb_build_object(
  'plan_date', pg_temp.monday() + 4, 'meal', 'lunch', 'user_id', '22222222-2222-2222-2222-222222222222',
  'option_id', 'aaaaaaaa-0000-0000-0000-0000000000e2')));

-- Para la casa: queda con su día de origen y sin elecciones personales.
select lives_ok($f$select pg_temp.bring('aaaaaaaa-0000-0000-0000-0000000000e1')$f$, 'un miembro la trae para la casa');
select is((select from_date from public.plan_choices where meal = 'lunch'), pg_temp.monday() + 1, 'queda el origen');
select is((select count(*)::int from public.plan_person_choices), 0, 'las personales se borran');

-- Una elección normal encima la deja sin origen.
select public.save_plan(pg_temp.hid(), jsonb_build_array(jsonb_build_object(
  'plan_date', pg_temp.monday() + 4, 'meal', 'lunch', 'option_id', 'aaaaaaaa-0000-0000-0000-0000000000e2')));
select is((select from_date from public.plan_choices where meal = 'lunch'), null::date, 'elegir normal quita el origen');

-- Solo una persona.
select lives_ok($f$select pg_temp.bring('aaaaaaaa-0000-0000-0000-0000000000e1', '11111111-1111-1111-1111-111111111111')$f$,
  'para una persona');
select is((select from_date from public.plan_person_choices), pg_temp.monday() + 1, 'la suya lleva el origen');
select is((select option_id::text from public.plan_choices where meal = 'lunch'), 'aaaaaaaa-0000-0000-0000-0000000000e2',
  'la de la casa no cambia');

-- Rechazos.
select throws_ok($f$select pg_temp.bring('aaaaaaaa-0000-0000-0000-0000000000e1', null, 4, 4)$f$, 'P0001', 'invalid_choice',
  'origen y destino iguales');
select throws_ok($f$select pg_temp.bring('aaaaaaaa-0000-0000-0000-0000000000e1', null, -1, 4)$f$, 'P0001', 'invalid_choice',
  'otra semana');
select throws_ok($f$select pg_temp.bring('aaaaaaaa-0000-0000-0000-0000000000e3', null, 1, 4, 'breakfast')$f$, 'P0001',
  'invalid_choice', 'el desayuno no se trae');
select throws_ok($f$select pg_temp.bring('aaaaaaaa-0000-0000-0000-0000000000e3')$f$, 'P0001', 'invalid_choice',
  'la opción es de esa comida');
select throws_ok($f$select pg_temp.bring('aaaaaaaa-0000-0000-0000-0000000000e1', null, -13, -12)$f$, 'P0001', 'out_of_range',
  'un día pasado no es destino');

-- Con la comida apuntada no se toca (para la casa, la de cualquiera).
reset role;
insert into public.meal_confirmations (household_id, plan_date, meal)
values (pg_temp.hid(), pg_temp.monday() + 4, 'lunch');
insert into public.meal_logs (household_id, plan_date, meal, user_id, status)
values (pg_temp.hid(), pg_temp.monday() + 4, 'lunch', '22222222-2222-2222-2222-222222222222', 'skipped');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok($f$select pg_temp.bring('aaaaaaaa-0000-0000-0000-0000000000e1')$f$, 'P0001', 'already_confirmed',
  'confirmada por alguien: no para la casa');
select lives_ok($f$select pg_temp.bring('aaaaaaaa-0000-0000-0000-0000000000e1', '11111111-1111-1111-1111-111111111111')$f$,
  'quien no la ha apuntado sí puede para sí');

-- Intruso.
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok($f$select pg_temp.bring('aaaaaaaa-0000-0000-0000-0000000000e1')$f$, 'P0001', 'not_member', 'otra casa no');

-- MCP: solo service_role, audita y deshace.
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(
  $f$select public.mcp_bring_meal('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.monday() + 5, 'lunch',
    pg_temp.monday() + 1, 'aaaaaaaa-0000-0000-0000-0000000000e1', true)$f$, '42501', null, 'un usuario no usa la del MCP');
reset role;
select set_config('role', 'service_role', true);
select lives_ok(
  $f$select public.mcp_bring_meal('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.monday() + 5, 'lunch',
    pg_temp.monday() + 1, 'aaaaaaaa-0000-0000-0000-0000000000e1', true)$f$, 'el MCP la trae');
select lives_ok(
  $f$select public.mcp_bring_meal('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.monday() + 5, 'lunch',
    null, null, true)$f$, 'y la deshace');
reset role;
select is(
  (select count(*)::int from public.mcp_audit where tool = 'traer_comida' and household_id = pg_temp.hid()), 2,
  'queda auditado');

select * from finish();
rollback;
