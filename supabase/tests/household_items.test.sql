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
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.add(product text, house uuid default null) returns text language sql as $$
  select format('select public.add_household_item(%L, %L)', coalesce(house, pg_temp.hid()), product)
$$;

-- Productos de prueba: se vacía la copia del seed (todo se deshace con el rollback).
delete from public.mercadona_products;
delete from public.mercadona_categories;
insert into public.mercadona_products (id, display_name, packaging, size_format, unit_size, search_name)
values
  ('9101', 'Papel higiénico doble rollo', 'Paquete', 'ud', 12, 'papel higienico doble rollo paquete'),
  ('9102', 'Detergente ropa', 'Botella', 'l', 3, 'detergente ropa botella');

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid()), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');

-- 1-4. Un miembro apunta un producto: nace como producto de casa, «a ojo», vinculado y en «no hay»
select lives_ok(pg_temp.add('9101'), 'un miembro apunta un producto de Mercadona');
select results_eq(
  $$ select name, is_household, stock_mode::text, mercadona_product_id, default_store::text
     from public.foods where household_id = pg_temp.hid() $$,
  $$ values ('Papel higiénico doble rollo'::text, true, 'presence', '9101'::text, 'mercadona') $$,
  'el alimento lleva el nombre del producto y es de casa'
);
select results_eq(
  $$ select in_stock, list_week from public.food_presence where household_id = pg_temp.hid() $$,
  $$ values (false, null::date) $$,
  'queda en «no hay»'
);
select is((select count(*)::int from public.foods where household_id = pg_temp.hid() and not is_household), 0,
  'no cuela nada en el catálogo de comida');

-- 5-7. Repetirlo no duplica; si estaba «hay», vuelve a «no hay» (y a la lista)
select public.set_food_presence(pg_temp.hid(),
  (select id from public.foods where household_id = pg_temp.hid()), true, '2026-12-07');
select lives_ok(pg_temp.add('9101'), 'apuntarlo otra vez no falla');
select is((select count(*)::int from public.foods where household_id = pg_temp.hid()), 1, 'sin duplicados');
select results_eq(
  $$ select in_stock, list_week from public.food_presence where household_id = pg_temp.hid() $$,
  $$ values (false, null::date) $$,
  'si estaba «hay», vuelve a «no hay»'
);

-- 8-10. Lo que no vale
select throws_ok(pg_temp.add('0000'), 'P0001', 'product_not_found', 'un producto que no existe');
select throws_ok(pg_temp.add('9102', current_setting('test.hid_c')::uuid), 'P0001', 'not_member', 'no se apunta en una casa ajena');
select throws_ok(
  format($$ update public.foods set stock_mode = 'weighed' where household_id = %L $$, pg_temp.hid()),
  '23514', null, 'un producto de casa no sale del modo «hay / no hay»'
);

-- 11-12. Los productos de casa se ven en la casa y no en otra
select is((select count(*)::int from public.foods where household_id = pg_temp.hid() and is_household), 1,
  'la pareja ve el producto de casa');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.foods where is_household), 0, 'otra casa no lo ve');

-- 13-14. Otro producto: queda aparte
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok(pg_temp.add('9102'), 'otro producto');
select is((select count(*)::int from public.foods where household_id = pg_temp.hid() and is_household), 2, 'dos productos de casa');

select * from finish();
rollback;
