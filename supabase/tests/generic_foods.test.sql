begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid()), true);
-- Otra casa, con dos alimentos propios (otra mayúscula y un pan sin «tostada»).
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_b', public.create_household('Casa B', 'Intruso')::text, true);
select set_config('test.fruta_b', public.save_food(pg_temp.t('hid_b'),
  '{"name":"FRUTA","category":"other","kcal_100g":10,"protein_100g":0,"carbs_100g":0,"fat_100g":0,
    "default_store":"mercadona","default_location":"fridge","is_pantry_staple":false}', '[]')::text, true);
select set_config('test.pan_b', public.save_food(pg_temp.t('hid_b'),
  '{"name":"pan integral","category":"carb","kcal_100g":200,"protein_100g":8,"carbs_100g":40,"fat_100g":2,
    "default_store":"mercadona","default_location":"pantry","is_pantry_staple":false,"portion_unit":"rebanada"}',
  '[{"name":"rebanada","grams":40}]')::text, true);

-- 1. Quien no es de la casa no puede
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok(
  format($$ select public.load_generic_foods(%L) $$, pg_temp.hid()),
  'P0001', 'not_member', 'intruso no crea genéricos en otra casa'
);

-- 2-3. Casa vacía: seis, y la segunda vez ninguno
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is(public.load_generic_foods(pg_temp.hid()), 6, 'crea los seis en una casa vacía');
select is(public.load_generic_foods(pg_temp.hid()), 0, 'una segunda llamada no duplica nada');

-- 4-5. Cada uno con su modo de gasto y su unidad de ración
select results_eq(
  format($$
    select f.name, f.stock_mode::text, u.name, u.grams
    from public.foods f join public.food_units u on u.food_id = f.id and u.id = f.portion_unit_id
    where f.household_id = %L order by f.name collate "C"
  $$, pg_temp.hid()),
  $$ values
    ('Ensalada verde', 'presence', 'Ración', 60.0),
    ('Fruta', 'presence', 'Pieza', 150.0),
    ('Fruta congelada', 'presence', 'Puñado', 80.0),
    ('Frutos secos', 'presence', 'Puñado', 25.0),
    ('Pan integral', 'weighed', 'Tostada', 30.0),
    ('Semillas', 'presence', 'Cucharada', 10.0) $$,
  'unidades, ración y modo de gasto'
);
select results_eq(
  format($$ select default_store::text, default_location::text, keeping::text, kcal_100g
    from public.foods where household_id = %L and name = 'Ensalada verde' $$, pg_temp.hid()),
  $$ values ('greengrocer', 'fridge', 'weekly', 17.0) $$,
  'tienda, sitio, conservación y kcal'
);

-- 6-7. Otra persona de la casa también puede, sin duplicar
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
select is(public.load_generic_foods(pg_temp.hid()), 0, 'un miembro cualquiera: ya están');
select is((select count(*)::int from public.foods where household_id = pg_temp.hid()), 6, 'siguen siendo seis');

-- 8-12. Los alimentos propios no se pisan
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is(public.load_generic_foods(pg_temp.t('hid_b')), 4, 'no duplica los que ya existen con otra mayúscula');
select results_eq(
  format($$ select name, stock_mode::text, kcal_100g, portion_unit_id from public.foods where id = %L $$,
    pg_temp.t('fruta_b')),
  $$ values ('FRUTA', 'weighed', 10.0, null::uuid) $$,
  'el alimento propio no cambia'
);
select is(
  (select count(*)::int from public.food_units where food_id = pg_temp.t('fruta_b')),
  0, 'ni gana unidades'
);
select results_eq(
  format($$ select name, grams from public.food_units where food_id = %L order by name $$, pg_temp.t('pan_b')),
  $$ values ('Rebanada', 40.0), ('Tostada', 30.0) $$,
  'al pan integral que había se le añade la tostada'
);
select is(
  (select u.name from public.foods f join public.food_units u on u.id = f.portion_unit_id
   where f.id = pg_temp.t('pan_b')),
  'Rebanada', 'sin cambiar su unidad de ración'
);

select * from finish();
rollback;
