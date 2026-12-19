begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;

delete from public.mercadona_products;
delete from public.mercadona_categories;
insert into public.mercadona_products (id, display_name, packaging, size_format, unit_size, search_name)
values ('9101', 'Agua mineral', 'Pack', 'l', 9, 'agua mineral pack');

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid()), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');

-- 1-3. Un texto libre crea un producto de casa «hay / no hay», sin macros, con unidad y cantidad, ya en la lista
select set_config('test.fid', public.create_household_item(pg_temp.hid(), 'Lejía', 'botella', 'other', null, 2)::text, true);
select results_eq(
  $$ select name, is_household, stock_mode::text, default_store::text, household_unit, kcal_100g::int, mercadona_product_id
     from public.foods where id = current_setting('test.fid')::uuid $$,
  $$ values ('Lejía'::text, true, 'presence', 'other', 'botella'::text, 0, null::text) $$,
  'nace como producto de casa sin macros, en «Otra», con su unidad'
);
select results_eq(
  $$ select in_stock, list_week, want_qty from public.food_presence where food_id = current_setting('test.fid')::uuid $$,
  $$ values (false, null::date, 2.00::numeric) $$,
  'queda en «no hay» con la cantidad'
);
select is((select count(*)::int from public.foods where household_id = pg_temp.hid() and not is_household), 0,
  'no cuela nada en el catálogo de comida');

-- 4-6. Se reutiliza por nombre; la cantidad recordada sobrevive a comprarlo y al «no hay»
select is(public.create_household_item(pg_temp.hid(), 'lejía'), current_setting('test.fid')::uuid, 'mismo nombre, mismo producto');
select public.set_food_presence(pg_temp.hid(), current_setting('test.fid')::uuid, true, '2026-12-07');
select is((select want_qty from public.food_presence where food_id = current_setting('test.fid')::uuid), 2.00::numeric,
  'comprarlo no borra la cantidad recordada');
select public.set_food_presence(pg_temp.hid(), current_setting('test.fid')::uuid, false);
select results_eq(
  $$ select in_stock, want_qty from public.food_presence where food_id = current_setting('test.fid')::uuid $$,
  $$ values (false, 2.00::numeric) $$,
  '«No hay» lo devuelve a la lista con la cantidad de la última vez'
);

-- 7-9. Cambiar y borrar la cantidad
select public.set_household_quantity(pg_temp.hid(), current_setting('test.fid')::uuid, 3);
select is((select want_qty from public.food_presence where food_id = current_setting('test.fid')::uuid), 3.00::numeric, 'cambia la cantidad');
select public.set_household_quantity(pg_temp.hid(), current_setting('test.fid')::uuid, null);
select is((select want_qty from public.food_presence where food_id = current_setting('test.fid')::uuid), null::numeric, 'la borra');
select throws_ok(
  format($$ select public.set_household_quantity(%L, %L, 0) $$, pg_temp.hid(), current_setting('test.fid')),
  'P0001', 'invalid_item', 'cantidad 0 no vale');

-- 10-11. Vínculo con Mercadona, también sin nombre
select lives_ok(
  format($$ select public.create_household_item(%L, null, 'pack', 'mercadona', '9101') $$, pg_temp.hid()),
  'se crea desde un producto de Mercadona');
select results_eq(
  $$ select name, mercadona_product_id, default_store::text from public.foods
     where household_id = pg_temp.hid() and mercadona_product_id = '9101' $$,
  $$ values ('Agua mineral'::text, '9101'::text, 'mercadona') $$,
  'toma el nombre del producto y guarda el vínculo'
);

-- 12-14. Lo que no vale
select throws_ok(format($$ select public.create_household_item(%L, 'Pan', null, 'butcher') $$, pg_temp.hid()),
  'P0001', 'invalid_item', 'nunca frutería ni carnicería');
select throws_ok(format($$ select public.create_household_item(%L, 'Vacío', null, 'other', '0000') $$, pg_temp.hid()),
  'P0001', 'product_not_found', 'un producto de Mercadona que no existe');
insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g, default_store,
  default_location) values (pg_temp.hid(), 'Pollo', 'protein', 150, 25, 0, 5, 'butcher', 'fridge');
select throws_ok(format($$ select public.create_household_item(%L, 'pollo') $$, pg_temp.hid()),
  'P0001', 'name_taken', 'un nombre de comida ya está cogido');

-- 15-16. Casa ajena
select throws_ok(format($$ select public.create_household_item(%L, 'Lejía') $$, current_setting('test.hid_c')),
  'P0001', 'not_member', 'no se crea en una casa ajena');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.foods where is_household), 0, 'otra casa no ve los productos');

select * from finish();
rollback;
