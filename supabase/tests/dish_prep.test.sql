begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'admin@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.food(n text) returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110, 'protein_100g', 23,
    'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'butcher', 'default_location', 'fridge',
    'is_pantry_staple', false);
$$;
create function pg_temp.ing(prep text) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('food_id', pg_temp.t('pechuga'), 'role', 'main_protein', 'prep', prep))
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.pechuga', public.save_food(pg_temp.t('hid'), pg_temp.food('Pechuga'), '[]')::text, true);

-- 1-2. save_dish guarda el corte recortado
select set_config('test.dish', public.save_dish(pg_temp.t('hid'),
  jsonb_build_object('name', 'Pechuga a la plancha', 'fridge_days', 3), pg_temp.ing('  en filetes '))::text, true);
select is((select prep from public.dish_ingredients where dish_id = pg_temp.t('dish')), 'en filetes', 'guarda el corte recortado');

-- 3. Vacío = sin corte
select public.save_dish(pg_temp.t('hid'),
  jsonb_build_object('id', pg_temp.t('dish'), 'name', 'Pechuga a la plancha', 'fridge_days', 3), pg_temp.ing('   '));
select is((select prep from public.dish_ingredients where dish_id = pg_temp.t('dish')), null, 'un corte vacío es null');

-- 4. Sin la clave (cliente viejo) tampoco hay corte
select public.save_dish(pg_temp.t('hid'),
  jsonb_build_object('id', pg_temp.t('dish'), 'name', 'Pechuga a la plancha', 'fridge_days', 3),
  jsonb_build_array(jsonb_build_object('food_id', pg_temp.t('pechuga'), 'role', 'main_protein')));
select is((select prep from public.dish_ingredients where dish_id = pg_temp.t('dish')), null, 'sin la clave no hay corte');

-- 5-6. Más de 40 caracteres no vale y la columna la ven los miembros
select throws_ok(
  format('select public.save_dish(%L, %L, %L)', pg_temp.t('hid'),
    jsonb_build_object('id', pg_temp.t('dish'), 'name', 'x', 'fridge_days', 3), pg_temp.ing(repeat('x', 41))),
  '23514', null, 'el corte admite hasta 40 caracteres');
select public.save_dish(pg_temp.t('hid'),
  jsonb_build_object('id', pg_temp.t('dish'), 'name', 'x', 'fridge_days', 3), pg_temp.ing('en tiras'));
select is((select prep from public.dish_ingredients where dish_id = pg_temp.t('dish')), 'en tiras', 'un miembro lo lee');
select lives_ok($$ select prep from public.dish_ingredients $$, 'la columna se puede leer');

select * from finish();
rollback;
