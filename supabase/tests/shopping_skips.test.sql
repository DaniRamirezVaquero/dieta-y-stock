begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.skip(food uuid, week date, house uuid default null) returns text language sql as $$
  select format('insert into public.shopping_skips (household_id, food_id, list_week) values (%L, %L, %L)',
    coalesce(house, pg_temp.t('hid')), food, week)
$$;
create function pg_temp.food(n text) returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110, 'protein_100g', 23,
    'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'butcher', 'default_location', 'fridge',
    'is_pantry_staple', false);
$$;
-- De qué se avisa para una comida de ese día (comensal único), con las necesidades de ese mismo día.
create function pg_temp.missing(d date) returns text[] language sql as $$
  select coalesce(array_agg(i->>'name' order by i->>'name'), '{}')
  from jsonb_array_elements(private.missing_items(
    pg_temp.t('hid'),
    array(select mn from public.meal_needs mn where mn.household_id = pg_temp.t('hid') and mn.need_date = d),
    array(select mn from public.meal_needs mn where mn.household_id = pg_temp.t('hid') and mn.need_date = d)
  )) i
$$;

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select set_config('test.kiwi', public.save_food(pg_temp.t('hid_c'), pg_temp.food('Kiwi'), '[]')::text, true);
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.t('hid')), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.pollo', public.save_food(pg_temp.t('hid'), pg_temp.food('Pollo'), '[]')::text, true);
select set_config('test.atun', public.save_food(pg_temp.t('hid'), pg_temp.food('Atun'), '[]')::text, true);

-- 1-2. Un miembro salta y la pareja lo ve (dato compartido)
select lives_ok(pg_temp.skip(pg_temp.t('pollo'), '2026-12-14'), 'un miembro salta un alimento esa semana');
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select is((select count(*)::int from public.shopping_skips), 1, 'la pareja lo ve');

-- 3-4. Quien salta queda apuntado y repetir el salto no vale
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is((select created_by from public.shopping_skips), '11111111-1111-1111-1111-111111111111'::uuid, 'queda quién lo saltó');
select throws_ok(pg_temp.skip(pg_temp.t('pollo'), '2026-12-14'), '23505', null, 'el mismo salto no se repite');

-- 5-6. Otra semana vale; solo lunes
select lives_ok(pg_temp.skip(pg_temp.t('pollo'), '2026-12-21'), 'la otra semana es otro salto');
select throws_ok(pg_temp.skip(pg_temp.t('atun'), '2026-12-15'), '23514', null, 'la semana tiene que ser lunes');

-- 7-8. El intruso no ve ni salta; otra casa no entra por la FK compuesta
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.shopping_skips), 0, 'el intruso no ve nada');
select throws_ok(pg_temp.skip(pg_temp.t('pollo'), '2026-12-28', pg_temp.t('hid')), '42501', null, 'el intruso no salta en la casa A');

-- 9. Sin update
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok($$ update public.shopping_skips set list_week = '2026-12-28' $$, '42501', null, 'update no está permitido');

-- 10-12. «Falta» ignora lo saltado en la semana de la comida (sin stock, el pollo faltaría)
reset role;
insert into public.meal_needs (household_id, need_date, meal, food_ids, dish_ids, diner_ids, food_grams)
values
  (pg_temp.t('hid'), '2026-12-16', 'lunch', array[pg_temp.t('pollo'), pg_temp.t('atun')], '{}', array['11111111-1111-1111-1111-111111111111'::uuid],
    jsonb_build_object(pg_temp.t('pollo')::text, 200, pg_temp.t('atun')::text, 100)),
  (pg_temp.t('hid'), '2026-12-30', 'lunch', array[pg_temp.t('pollo')], '{}', array['11111111-1111-1111-1111-111111111111'::uuid],
    jsonb_build_object(pg_temp.t('pollo')::text, 200)),
  (pg_temp.t('hid'), '2026-12-23', 'lunch', array[pg_temp.t('pollo')], '{}', array['11111111-1111-1111-1111-111111111111'::uuid],
    jsonb_build_object(pg_temp.t('pollo')::text, 200));
select is(pg_temp.missing('2026-12-16'), array['Atun'], 'el pollo saltado esa semana no se avisa; el atún sí');
select is(pg_temp.missing('2026-12-30'), array['Pollo'], 'el salto de otra semana no vale para esta comida');
select is(pg_temp.missing('2026-12-23'), array[]::text[], 'el salto del 21 cubre las comidas de esa semana');

-- 13. Deshacer el salto vuelve a avisar
delete from public.shopping_skips where list_week = '2026-12-14';
select is(pg_temp.missing('2026-12-16'), array['Atun', 'Pollo'], 'sin el salto, el pollo vuelve a avisar');

-- 14. Borrar el alimento borra sus saltos
delete from public.foods where id = pg_temp.t('pollo');
select is((select count(*)::int from public.shopping_skips), 0, 'borrar el alimento borra sus saltos');

select * from finish();
rollback;
