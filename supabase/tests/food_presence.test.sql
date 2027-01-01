begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.food(n text, extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'other', 'kcal_100g', 50, 'protein_100g', 1,
    'carbs_100g', 10, 'fat_100g', 0, 'default_store', 'greengrocer', 'default_location', 'pantry',
    'is_pantry_staple', false) || extra;
$$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
-- SQL de una llamada a set_food_presence (para lives_ok y throws_ok).
create function pg_temp.mark(food uuid, present boolean, week date default null, house uuid default null)
returns text language sql as $$
  select format('select public.set_food_presence(%L, %L, %L, %L)', coalesce(house, pg_temp.hid()), food, present, week)
$$;

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select set_config('test.fruta_c',
  public.save_food(pg_temp.t('hid_c'), pg_temp.food('Fruta C', '{"stock_mode":"presence"}'), '[]')::text, true);

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid()), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');

select set_config('test.fruta',
  public.save_food(pg_temp.hid(), pg_temp.food('Fruta', '{"stock_mode":"presence"}'), '[]')::text, true);
select set_config('test.arroz', public.save_food(pg_temp.hid(), pg_temp.food('Arroz'), '[]')::text, true);

-- 1-3. save_food: por defecto se pesa; sin la clave conserva el valor y con ella lo cambia
select is((select stock_mode::text from public.foods where id = pg_temp.t('arroz')), 'weighed', 'por defecto se pesa');
select public.save_food(pg_temp.hid(), pg_temp.food('Fruta', jsonb_build_object('id', pg_temp.t('fruta'))), '[]');
select is((select stock_mode::text from public.foods where id = pg_temp.t('fruta')), 'presence',
  'sin la clave stock_mode se conserva');
select public.save_food(pg_temp.hid(),
  pg_temp.food('Arroz', jsonb_build_object('id', pg_temp.t('arroz'), 'stock_mode', 'by_pack')), '[]');
select is((select stock_mode::text from public.foods where id = pg_temp.t('arroz')), 'by_pack', 'con la clave cambia');

-- 4-6. Un miembro marca «hay» a mano y desde la lista de un lunes
select lives_ok(pg_temp.mark(pg_temp.t('fruta'), true), 'un miembro marca que hay');
select lives_ok(pg_temp.mark(pg_temp.t('fruta'), true, '2026-12-07'), 'marca comprado con el lunes de la lista');
select results_eq(
  format($$ select in_stock, list_week from public.food_presence where food_id = %L $$, pg_temp.t('fruta')),
  $$ values (true, '2026-12-07'::date) $$,
  'la fila guarda hay y la semana'
);

-- 7-8. «No hay» limpia la semana
select lives_ok(pg_temp.mark(pg_temp.t('fruta'), false), 'un miembro marca que no hay');
select results_eq(
  format($$ select in_stock, list_week from public.food_presence where food_id = %L $$, pg_temp.t('fruta')),
  $$ values (false, null::date) $$,
  'sin semana al no haber'
);

-- 9-13. Lo que no vale
select throws_ok(pg_temp.mark(pg_temp.t('fruta'), true, '2026-12-08'), 'P0001', 'invalid_presence', 'la semana es un lunes');
select throws_ok(pg_temp.mark(pg_temp.t('fruta'), false, '2026-12-07'), 'P0001', 'invalid_presence', 'sin semana si no hay');
select throws_ok(pg_temp.mark(pg_temp.t('fruta'), null), 'P0001', 'invalid_presence', 'hay o no hay');
select throws_ok(pg_temp.mark(pg_temp.t('arroz'), true), 'P0001', 'invalid_presence', 'solo alimentos de hay o no hay');
select throws_ok(pg_temp.mark(pg_temp.t('fruta_c'), true), 'P0001', 'invalid_presence', 'alimento de otra casa');

-- 14. La otra persona de la casa la lee
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is((select count(*)::int from public.food_presence where food_id = pg_temp.t('fruta')), 1, 'la casa la lee');

-- 15-17. Nadie escribe directamente
select throws_ok(
  format('insert into public.food_presence (household_id, food_id, in_stock) values (%L, %L, true)',
    pg_temp.hid(), pg_temp.t('fruta')),
  '42501', null, 'insert directo denegado'
);
select throws_ok('update public.food_presence set in_stock = true', '42501', null, 'update directo denegado');
select throws_ok('delete from public.food_presence', '42501', null, 'delete directo denegado');

-- 18-19. Otra casa no la lee ni la escribe
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.food_presence where food_id = pg_temp.t('fruta')), 0, 'otra casa no la lee');
select throws_ok(pg_temp.mark(pg_temp.t('fruta'), true), 'P0001', 'not_member', 'no miembro');

-- 20. Sin ejecutar como anónimo
reset role;
select ok(not has_function_privilege('anon', 'public.set_food_presence(uuid, uuid, boolean, date, timestamptz)', 'execute'),
  'anon no marca');

select * from finish();
rollback;
