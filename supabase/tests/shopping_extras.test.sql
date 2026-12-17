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
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.food(name text) returns uuid language sql as $$
  select (current_setting('test.' || name))::uuid $$;
create function pg_temp.extra(food uuid, week date, grams numeric, house uuid default null) returns text language sql as $$
  select format('insert into public.shopping_extras (household_id, food_id, list_week, grams) values (%L, %L, %L, %s)',
    coalesce(house, pg_temp.hid()), food, week, coalesce(grams::text, 'null'))
$$;

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid()), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');

-- Alimentos de prueba (como postgres): normal, «hay / no hay», de casa y uno de la casa del intruso.
reset role;
insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g, default_store, default_location)
values (current_setting('test.hid')::uuid, 'Naranja de prueba', 'other', 47, 1, 12, 0, 'greengrocer', 'fridge'),
       (current_setting('test.hid')::uuid, 'Pera de prueba', 'other', 57, 0.4, 15, 0.1, 'greengrocer', 'fridge'),
       (current_setting('test.hid_c')::uuid, 'Kiwi de prueba', 'other', 61, 1, 15, 0.5, 'greengrocer', 'fridge');
insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g, default_store, default_location, stock_mode)
values (current_setting('test.hid')::uuid, 'Perejil de prueba', 'other', 36, 3, 6, 0.8, 'greengrocer', 'fridge', 'presence');
insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g, default_store, default_location, is_household, stock_mode)
values (current_setting('test.hid')::uuid, 'Papel de prueba', 'other', 0, 0, 0, 0, 'mercadona', 'pantry', true, 'presence');
select set_config('test.naranja', (select id::text from public.foods where name = 'Naranja de prueba'), true),
       set_config('test.pera', (select id::text from public.foods where name = 'Pera de prueba'), true),
       set_config('test.kiwi', (select id::text from public.foods where name = 'Kiwi de prueba'), true),
       set_config('test.perejil', (select id::text from public.foods where name = 'Perejil de prueba'), true),
       set_config('test.papel', (select id::text from public.foods where name = 'Papel de prueba'), true);

-- 1-3. Un miembro y la pareja añaden; «a ojo» (grams null) vale
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select lives_ok(pg_temp.extra(pg_temp.food('naranja'), '2026-12-07', 500), 'un miembro añade 500 g para un lunes');
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok(pg_temp.extra(pg_temp.food('pera'), '2026-12-07', null), '«a ojo» (sin gramos) vale');
select is((select count(*)::int from public.shopping_extras), 2, 'la pareja ve lo añadido');

-- 4-5. El intruso no ve ni añade
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.shopping_extras), 0, 'el intruso no ve nada');
select throws_ok(pg_temp.extra(pg_temp.food('naranja'), '2026-12-07', 100), '42501', null, 'el intruso no añade en la casa A');

-- 6-9. Restricciones
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(pg_temp.extra(pg_temp.food('naranja'), '2026-12-07', 0), '23514', null, 'gramos = 0 no vale');
select throws_ok(pg_temp.extra(pg_temp.food('naranja'), '2026-12-08', 100), '23514', null, 'la semana tiene que ser lunes');
select throws_ok(pg_temp.extra(pg_temp.food('papel'), '2026-12-07', null), '42501', null, 'un producto de casa no entra');
select throws_ok(pg_temp.extra(pg_temp.food('kiwi'), '2026-12-07', 100), '23503', null, 'un alimento de otra casa no entra (FK compuesta)');

-- 10. Sin update
select throws_ok($$ update public.shopping_extras set grams = 1 $$, '42501', null, 'update no está permitido');

-- 11. La pareja borra uno y quedan los demás
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok($$ delete from public.shopping_extras where grams is null $$, 'la pareja borra uno');
select is((select count(*)::int from public.shopping_extras), 1, 'queda el otro');

-- 12-13. Comprar el alimento desde una lista (add_stock) borra sus extras de esa semana y anteriores, y solo esos
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select lives_ok(pg_temp.extra(pg_temp.food('pera'), '2026-12-07', 300), 'añade pera');
select lives_ok(pg_temp.extra(pg_temp.food('pera'), '2026-12-21', 300), 'añade pera para una semana posterior');
select public.add_stock(pg_temp.hid(), jsonb_build_object('food_id', pg_temp.food('pera'), 'quantity', 300,
  'location', 'fridge', 'kind', 'purchase', 'list_week', '2026-12-14'));
select is(
  (select array_agg(list_week::text order by list_week) from public.shopping_extras where food_id = pg_temp.food('pera')),
  array['2026-12-21'],
  'comprar para la lista del 14 borra el extra del 7 y deja el del 21'
);
select is((select count(*)::int from public.shopping_extras where food_id = pg_temp.food('naranja')), 1, 'otros alimentos no se tocan');

-- 14. Una entrada de stock sin lista no borra nada
select public.add_stock(pg_temp.hid(), jsonb_build_object('food_id', pg_temp.food('naranja'), 'quantity', 100,
  'location', 'fridge', 'kind', 'entry'));
select is((select count(*)::int from public.shopping_extras where food_id = pg_temp.food('naranja')), 1, 'una entrada sin lista no borra el extra');

-- 15. «Hay» marcado desde la lista borra los extras de un alimento «hay / no hay»
reset role;
insert into public.shopping_extras (household_id, food_id, list_week, grams)
values (pg_temp.hid(), pg_temp.food('perejil'), '2026-12-07', null);
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select public.set_food_presence(pg_temp.hid(), pg_temp.food('perejil'), true, '2026-12-07');
select is((select count(*)::int from public.shopping_extras where food_id = pg_temp.food('perejil')), 0, 'marcar «hay» desde la lista borra el extra');

-- 16. Borrar el alimento borra lo añadido; anon no lee
reset role;
delete from public.foods where id = pg_temp.food('naranja');
select is((select count(*)::int from public.shopping_extras where food_id = pg_temp.food('naranja')), 0, 'borrar el alimento borra lo añadido');
select set_config('role', 'anon', true);
select throws_ok($$ select count(*) from public.shopping_extras $$, '42501', null, 'anon no lee');

select * from finish();
rollback;
