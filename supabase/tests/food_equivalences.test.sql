-- Mejora 87: grupos de equivalencia y sustituciones.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.food(n text) returns uuid language sql as $$
  select public.save_food(pg_temp.hid(), jsonb_build_object('name', n, 'category', 'other', 'kcal_100g', 20,
    'protein_100g', 2, 'carbs_100g', 2, 'fat_100g', 0, 'default_store', 'greengrocer', 'default_location', 'fridge',
    'is_pantry_staple', false), '[]');
$$;
create function pg_temp.f(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.grp(k text) returns uuid language sql as $$
  select equivalence_group from public.foods where id = pg_temp.f(k);
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Admin')::text, true);
select set_config('test.a', pg_temp.food('Espárragos')::text, true);
select set_config('test.b', pg_temp.food('Espárragos congelados')::text, true);
select set_config('test.c', pg_temp.food('Espárragos de bote')::text, true);

select public.join_food_group(pg_temp.hid(), pg_temp.f('b'), pg_temp.f('a'));
select ok(pg_temp.grp('a') is not null and pg_temp.grp('a') = pg_temp.grp('b'), 'los dos quedan en el mismo grupo');
select public.join_food_group(pg_temp.hid(), pg_temp.f('c'), pg_temp.f('a'));
select is(pg_temp.grp('c'), pg_temp.grp('a'), 'un tercero entra en el grupo');

select lives_ok($$ select public.set_food_swap(pg_temp.hid(), pg_temp.f('a'), pg_temp.f('b'), false, 120) $$, 'se rechaza');
select public.set_food_swap(pg_temp.hid(), pg_temp.f('a'), pg_temp.f('b'), true, 120);
select results_eq($$ select accepted, rejected_grams from public.food_swaps $$, $$ values (true, 0::numeric) $$,
  'aceptar pisa el rechazo');

select public.leave_food_group(pg_temp.hid(), pg_temp.f('b'));
select ok(pg_temp.grp('b') is null and pg_temp.grp('a') = pg_temp.grp('c'), 'sale uno y el resto sigue');
select is((select count(*)::int from public.food_swaps), 0, 'con él se van sus sustituciones');
select public.leave_food_group(pg_temp.hid(), pg_temp.f('c'));
select is(pg_temp.grp('a'), null, 'un grupo de uno se deshace');

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select public.create_household('Casa C', 'Intruso');
select throws_ok($$ select public.set_food_swap(pg_temp.hid(), pg_temp.f('a'), pg_temp.f('c'), true, 0) $$,
  '42501', null, 'otra casa no escribe');

select * from finish();
rollback;
