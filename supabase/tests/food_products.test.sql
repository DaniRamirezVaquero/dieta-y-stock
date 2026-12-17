begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');
insert into public.mercadona_products (id, display_name, size_format, unit_size, approx_size, is_pack, search_name)
values ('9001', 'Pimiento asado A', 'kg', 0.3, false, false, 'pimiento asado a'),
  ('9002', 'Pimiento asado B', 'kg', 0.28, false, false, 'pimiento asado b');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.food(n text) returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'other', 'kcal_100g', 30, 'protein_100g', 1,
    'carbs_100g', 5, 'fat_100g', 0, 'default_store', 'mercadona', 'default_location', 'pantry',
    'is_pantry_staple', false);
$$;

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select set_config('test.kiwi', public.save_food(pg_temp.t('hid_c'), pg_temp.food('Kiwi'), '[]')::text, true);
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.t('hid')), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
select set_config('test.pimiento', public.save_food(pg_temp.t('hid'), pg_temp.food('Pimiento asado'), '[]')::text, true);

select lives_ok(
  format('insert into public.food_products (household_id, food_id, product_id) values (%L, %L, %L)',
    pg_temp.t('hid'), pg_temp.t('pimiento'), '9001'),
  'un miembro añade otro producto a un alimento');
select throws_ok(
  format('insert into public.food_products (household_id, food_id, product_id) values (%L, %L, %L)',
    pg_temp.t('hid'), pg_temp.t('pimiento'), '9001'),
  '23505', null, 'el mismo producto no se repite en un alimento');
select throws_ok(
  format('insert into public.food_products (household_id, food_id, product_id) values (%L, %L, %L)',
    pg_temp.t('hid'), pg_temp.t('pimiento'), '0000'),
  '23503', null, 'el producto tiene que existir en el surtido');
select throws_ok(
  format('insert into public.food_products (household_id, food_id, product_id) values (%L, %L, %L)',
    pg_temp.t('hid'), pg_temp.t('kiwi'), '9002'),
  '23503', null, 'un alimento de otra casa no cabe (FK compuesta)');
select throws_ok(
  format('update public.food_products set product_id = %L where food_id = %L', '9002', pg_temp.t('pimiento')),
  '42501', null, 'no hay update: ni siquiera un miembro cambia la fila');

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is((select count(*)::int from public.food_products where food_id = pg_temp.t('pimiento')), 1,
  'el otro miembro ve el producto');

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.food_products), 0, 'un ajeno no ve nada');
select throws_ok(
  format('insert into public.food_products (household_id, food_id, product_id) values (%L, %L, %L)',
    pg_temp.t('hid'), pg_temp.t('pimiento'), '9002'),
  '42501', null, 'un ajeno no añade productos a una casa que no es suya');

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select lives_ok(format('delete from public.food_products where food_id = %L', pg_temp.t('pimiento')),
  'un miembro quita el producto');

select * from finish();
rollback;
