begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.food(n text) returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110, 'protein_100g', 23,
    'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'mercadona', 'default_location', 'fridge',
    'is_pantry_staple', false);
$$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid_a', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.pollo', public.save_food(pg_temp.t('hid_a'), pg_temp.food('Pollo'), '[]')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.t('hid_a')), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Ana');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select set_config('test.food_c', public.save_food(pg_temp.t('hid_c'), pg_temp.food('Pollo C'), '[]')::text, true);

-- 1-2. Un miembro (no solo el admin) cambia el comercio
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok(format('select public.set_food_store(%L, %L, %L)', pg_temp.t('hid_a'), pg_temp.t('pollo'), 'butcher'),
  'un miembro cambia el comercio de un alimento de su casa');
select is((select default_store::text from public.foods where id = pg_temp.t('pollo')), 'butcher',
  'el alimento queda en la carnicería');

-- 3-5. Otro hogar y alimentos ajenos
select throws_ok(format('select public.set_food_store(%L, %L, %L)', pg_temp.t('hid_c'), pg_temp.t('food_c'), 'other'),
  'P0001', 'not_member', 'no cambia los alimentos de otra casa');
select throws_ok(format('select public.set_food_store(%L, %L, %L)', pg_temp.t('hid_a'), pg_temp.t('food_c'), 'other'),
  'P0001', 'not_found', 'un alimento de otra casa con el hogar propio no existe');
select throws_ok(format('select public.set_food_store(%L, %L, %L)', pg_temp.t('hid_a'), gen_random_uuid(), 'other'),
  'P0001', 'not_found', 'un alimento que no existe da not_found');

-- 6. Valor inválido
select throws_ok(format('select public.set_food_store(%L, %L, %L)', pg_temp.t('hid_a'), pg_temp.t('pollo'), 'super'),
  '22P02', null, 'un comercio que no existe falla');

-- 7-8. Permisos de ejecución
reset role;
select ok(not has_function_privilege('anon', 'public.set_food_store(uuid, uuid, public.store_kind)', 'execute'),
  'anon no ejecuta set_food_store');
select ok(has_function_privilege('authenticated', 'public.set_food_store(uuid, uuid, public.store_kind)', 'execute'),
  'authenticated ejecuta set_food_store');

select * from finish();
rollback;
