-- Fase 26 (issue 69): cambiar comida del plan, stock a mano y confirmar con otros gramos por el MCP.
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.food(name text) returns uuid language sql as $$ select (current_setting('test.' || name))::uuid $$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'Europe/Madrid')::date $$;
create function pg_temp.qty(loc public.storage_location) returns int language sql as $$
  select coalesce(sum(quantity), 0)::int from public.stock_levels
  where household_id = pg_temp.hid() and food_id = pg_temp.food('pollo') and location = loc;
$$;
-- Las llamadas, como la primera persona.
create function pg_temp.choose(option uuid, house boolean) returns void language sql as $$
  select public.mcp_set_plan_choice('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.today(), 'lunch', option, house);
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid()), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');

reset role;
insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g, default_store, default_location)
values (current_setting('test.hid')::uuid, 'Pollo de prueba', 'other', 110, 23, 0, 2, 'butcher', 'fridge');
select set_config('test.pollo', (select id::text from public.foods where name = 'Pollo de prueba'), true);
insert into public.diets (id, household_id, name, starts_on) values
  ('aaaaaaaa-0000-0000-0000-0000000000d1', current_setting('test.hid')::uuid, 'Dieta', (now() at time zone 'Europe/Madrid')::date - 7);
insert into public.diet_slots (id, household_id, diet_id, meal) values
  ('aaaaaaaa-0000-0000-0000-0000000000a1', current_setting('test.hid')::uuid, 'aaaaaaaa-0000-0000-0000-0000000000d1', 'lunch');
insert into public.diet_options (id, household_id, slot_id, position, name) values
  ('aaaaaaaa-0000-0000-0000-0000000000e1', current_setting('test.hid')::uuid, 'aaaaaaaa-0000-0000-0000-0000000000a1', 0, 'Jamón'),
  ('aaaaaaaa-0000-0000-0000-0000000000e2', current_setting('test.hid')::uuid, 'aaaaaaaa-0000-0000-0000-0000000000a1', 1, 'Aguacate');

-- 1. Solo service_role
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok($f$select pg_temp.choose('aaaaaaaa-0000-0000-0000-0000000000e2', true)$f$, '42501', null,
  'un usuario normal no cambia el plan por el MCP');
reset role;
select set_config('role', 'service_role', true);

-- 2-5. Cambiar comida
select lives_ok($f$select pg_temp.choose('aaaaaaaa-0000-0000-0000-0000000000e2', true)$f$, 'cambia la de la casa');
select is((select option_id::text from public.plan_choices where household_id = pg_temp.hid() and meal = 'lunch'),
  'aaaaaaaa-0000-0000-0000-0000000000e2', 'queda elegida');
select lives_ok($f$select pg_temp.choose('aaaaaaaa-0000-0000-0000-0000000000e1', false)$f$, 'cambia solo la mía');
select is((select count(*)::int from public.plan_person_choices where household_id = pg_temp.hid()), 1, 'una elección propia');

-- 6-9. Stock a mano: añadir, mover una parte al congelador y tirar
select lives_ok($f$select public.mcp_add_stock('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.food('pollo'), 500, 'fridge')$f$,
  'añade a mano');
select is(public.mcp_move_stock('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.food('pollo'), null, 'fridge', 'freezer', 200),
  200::numeric, 'mueve 200 g');
select is(pg_temp.qty('fridge') || '/' || pg_temp.qty('freezer'), '300/200', 'partido entre nevera y congelador');
select is(public.mcp_remove_stock('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.food('pollo'), 100, 'discard', 'fridge'),
  100::numeric, 'tira 100 g de la nevera');

-- 10-13. Quitar sin pasarse, y errores
select is(public.mcp_remove_stock('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.food('pollo'), null, 'consume', null),
  400::numeric, 'quita todo lo que queda');
select throws_ok($f$select public.mcp_remove_stock('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.food('pollo'), null, 'consume', null)$f$,
  'P0001', 'nothing_in_stock', 'sin stock no hay nada que quitar');
select throws_ok($f$select public.mcp_move_stock('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.food('pollo'), null, 'fridge', 'freezer', null)$f$,
  'P0001', 'nothing_in_stock', 'ni que mover');
select throws_ok($f$select public.mcp_add_stock('11111111-1111-1111-1111-111111111111', pg_temp.hid(), gen_random_uuid(), 10, 'fridge')$f$,
  'P0001', 'invalid_food', 'un alimento ajeno no entra');

-- 14-17. Confirmar con otros gramos queda «adjusted»; y con la comida registrada el plan ya no se cambia
select lives_ok($f$select public.mcp_confirm_meal('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.today(), 'lunch', 'comida',
  '[{"quien":"yo","kcal":700,"protein":50,"carbs":60,"fat":20,"adjusted":true}]'::jsonb, '[]'::jsonb, null)$f$, 'confirma ajustada');
select is((select status::text from public.meal_logs where household_id = pg_temp.hid() and meal = 'lunch'), 'adjusted', 'queda ajustada');
select throws_ok($f$select pg_temp.choose('aaaaaaaa-0000-0000-0000-0000000000e1', true)$f$, 'P0001', 'already_confirmed',
  'confirmada no se cambia');
select throws_ok($f$select public.mcp_set_plan_choice('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.today() + 60,
  'lunch', null, true)$f$, 'P0001', 'out_of_range', 'ni fuera de plazo');

-- 18-19. Auditoría
select is((select count(*)::int from public.mcp_audit where household_id = pg_temp.hid() and tool = 'cambiar_comida'), 2, 'cambios auditados');
select is((select count(distinct tool)::int from public.mcp_audit where household_id = pg_temp.hid()
  and tool in ('anadir_stock', 'quitar_stock', 'mover_stock')), 3, 'stock auditado');

select * from finish();
rollback;
