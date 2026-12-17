begin;
create extension if not exists pgtap with schema extensions;
select plan(41);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'viewer@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

-- Alimento de prueba con macros coherentes; extra permite pisar campos.
create function pg_temp.food(n text, extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110, 'protein_100g', 23,
    'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'butcher', 'default_location', 'fridge',
    'is_pantry_staple', false) || extra;
$$;

-- Casa A (admin) y casa C (intruso)
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid_a', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(current_setting('test.hid_a')::uuid), true);
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);

-- 1-2. El admin crea un alimento con unidad y un plato
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select lives_ok(
  format($$ select public.save_food(%L, pg_temp.food('Pollo'), '[{"name":"ud","grams":110}]') $$, current_setting('test.hid_a')),
  'admin crea un alimento con su unidad'
);
select set_config('test.pollo', (select id::text from public.foods where name = 'Pollo'), true);
select set_config('test.pollo_ud', (select id::text from public.food_units where name = 'Ud'), true);
select lives_ok(
  format($$ select public.save_food(%L, pg_temp.food('Zanahoria', '{"category":"other"}'), '[{"name":"ud","grams":80}]') $$, current_setting('test.hid_a')),
  'admin crea un periférico con unidad'
);
select set_config('test.zanahoria', (select id::text from public.foods where name = 'Zanahoria'), true);
select set_config('test.zanahoria_ud', (select u.id::text from public.food_units u where u.food_id = current_setting('test.zanahoria')::uuid), true);
select lives_ok(
  format($$ select public.save_food(%L, pg_temp.food('Lentejas', '{"category":"carb"}'), '[]') $$, current_setting('test.hid_a')),
  'admin crea el segundo alimento'
);
select set_config('test.lentejas', (select id::text from public.foods where name = 'Lentejas'), true);
select lives_ok(
  format($$ select public.save_dish(%L,
    '{"name":"Lentejas con pollo","batch_friendly":true,"fridge_days":3}',
    jsonb_build_array(
      jsonb_build_object('food_id', %L, 'role', 'main_protein'),
      jsonb_build_object('food_id', %L, 'role', 'main_carb'),
      jsonb_build_object('food_id', %L, 'role', 'peripheral', 'amount', 1, 'unit_id', %L, 'basis', 'serving'))) $$,
    current_setting('test.hid_a'), current_setting('test.pollo'), current_setting('test.lentejas'),
    current_setting('test.zanahoria'), current_setting('test.zanahoria_ud')),
  'admin crea un plato con principales y un periférico con unidad'
);
select is(
  (select count(*)::int from public.dish_ingredients), 3, 'el plato guarda sus tres ingredientes'
);

-- La pareja (viewer) se une
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');

-- 3. El viewer ve el catálogo de su casa
select is((select count(*)::int from public.foods), 3, 'viewer ve los alimentos de su casa');
select is((select count(*)::int from public.food_units), 2, 'viewer ve las unidades');
select is((select count(*)::int from public.dishes), 1, 'viewer ve los platos');

-- 4. El viewer SÍ escribe en su casa
select lives_ok(
  format($$ select public.save_food(%L, pg_temp.food('Tomate B'), '[]') $$, current_setting('test.hid_a')),
  'viewer crea un alimento'
);
select set_config('test.tomate', (select id::text from public.foods where name = 'Tomate B'), true);
select lives_ok(
  format($$ select public.save_food(%L, pg_temp.food('Tomate B', jsonb_build_object('id', %L, 'kcal_100g', 120)), '[]') $$,
    current_setting('test.hid_a'), current_setting('test.tomate')),
  'viewer edita un alimento'
);
select isnt_empty(
  format($$ update public.foods set name = 'Tomate B2' where id = %L returning id $$, current_setting('test.tomate')),
  'viewer actualiza una fila del catálogo'
);
select lives_ok(
  format($$ select public.save_dish(%L, '{"name":"Plato B","fridge_days":2}',
    jsonb_build_array(jsonb_build_object('food_id', %L, 'role', 'main_protein'))) $$,
    current_setting('test.hid_a'), current_setting('test.pollo')),
  'viewer crea un plato'
);
select isnt_empty(
  format($$ delete from public.foods where id = %L returning id $$, current_setting('test.tomate')),
  'viewer borra un alimento suyo sin usar'
);

-- 5. El intruso no ve ni toca nada de la casa A
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is_empty($$ select id from public.foods $$, 'intruso no ve alimentos ajenos');
select is_empty($$ select id from public.dishes $$, 'intruso no ve platos ajenos');
select throws_ok(
  format($$ select public.save_food(%L, pg_temp.food('Hack'), '[]') $$, current_setting('test.hid_a')),
  'P0001', 'not_member', 'intruso no guarda alimentos en otra casa'
);
select throws_ok(
  format($$ select public.save_dish(%L, '{"name":"Hack","fridge_days":2}', '[]') $$, current_setting('test.hid_a')),
  'P0001', 'not_member', 'intruso no guarda platos en otra casa'
);
select throws_ok(
  format($$ select public.load_starter_catalog(%L) $$, current_setting('test.hid_a')),
  'P0001', 'not_member', 'intruso no carga el catálogo inicial en otra casa'
);
select is_empty(
  $$ update public.foods set name = 'Hack' returning id $$, 'intruso no actualiza alimentos ajenos'
);
select is_empty($$ delete from public.foods returning id $$, 'intruso no borra alimentos ajenos');
select throws_ok(
  format($$ insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g,
    fat_100g, default_store, default_location) values (%L, 'Hack', 'other', 1, 0, 0, 0, 'other', 'pantry') $$,
    current_setting('test.hid_a')),
  '42501', null, 'intruso no inserta directamente en otra casa'
);

-- 6. FK compuesta: un plato de C no puede usar un alimento de A
select throws_ok(
  format($$ select public.save_dish(%L, '{"name":"Cruce","fridge_days":2}',
    jsonb_build_array(jsonb_build_object('food_id', %L, 'role', 'main_protein'))) $$,
    current_setting('test.hid_c'), current_setting('test.pollo')),
  '23503', null, 'un plato no usa alimentos de otra casa'
);

-- 7-13. Restricciones, como admin de A
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(
  format($$ select public.save_food(%L, pg_temp.food('Imposible', '{"protein_100g":60,"carbs_100g":50}'), '[]') $$,
    current_setting('test.hid_a')),
  '23514', null, 'las macros no pueden pasar de 100 g'
);
select throws_ok(
  format($$ select public.save_dish(%L, '{"name":"Dos proteínas","fridge_days":2}',
    jsonb_build_array(jsonb_build_object('food_id', %L, 'role', 'main_protein'),
      jsonb_build_object('food_id', %L, 'role', 'main_protein'))) $$,
    current_setting('test.hid_a'), current_setting('test.pollo'), current_setting('test.lentejas')),
  'P0001', 'invalid_shares', 'dos proteínas principales sin reparto no suman 100'
);
select throws_ok(
  format($$ select public.save_dish(%L, '{"name":"Sin cantidad","fridge_days":2}',
    jsonb_build_array(jsonb_build_object('food_id', %L, 'role', 'peripheral', 'basis', 'serving'))) $$,
    current_setting('test.hid_a'), current_setting('test.pollo')),
  '23514', null, 'un periférico exige cantidad'
);
select throws_ok(
  format($$ select public.save_dish(%L, '{"name":"Unidad ajena","fridge_days":2}',
    jsonb_build_array(jsonb_build_object('food_id', %L, 'role', 'peripheral', 'amount', 1,
      'unit_id', %L, 'basis', 'serving'))) $$,
    current_setting('test.hid_a'), current_setting('test.lentejas'), current_setting('test.pollo_ud')),
  '23503', null, 'la unidad debe ser del mismo alimento'
);
select throws_ok(
  format($$ delete from public.foods where id = %L $$, current_setting('test.pollo')),
  '23503', null, 'no se borra un alimento usado en un plato'
);
select throws_ok(
  format($$ select public.save_food(%L, pg_temp.food('POLLO'), '[]') $$, current_setting('test.hid_a')),
  '23505', null, 'el nombre no se repite aunque cambien las mayúsculas'
);
select throws_ok(
  format($$ select public.save_food(%L, pg_temp.food('Lentejas', jsonb_build_object('id', %L, 'category', 'carb')),
    jsonb_build_array(jsonb_build_object('id', %L, 'name', 'pisada', 'grams', 1))) $$,
    current_setting('test.hid_a'), current_setting('test.lentejas'), current_setting('test.pollo_ud')),
  'P0001', 'not_found', 'save_food no acepta la unidad de otro alimento'
);
select is(
  (select name from public.food_units where id = current_setting('test.pollo_ud')::uuid),
  'Ud', 'la unidad del otro alimento queda intacta'
);

-- Quitar una unidad no usada la borra (la del pollo la usa el plato, así que se prueba con otra)
select lives_ok(
  format($$ select public.save_food(%L, pg_temp.food('Lentejas', jsonb_build_object('id', %L, 'category', 'carb')),
    '[{"name":"vasito","grams":70},{"name":"cazo","grams":90}]') $$,
    current_setting('test.hid_a'), current_setting('test.lentejas')),
  'admin añade dos unidades a un alimento'
);
select lives_ok(
  format($$ select public.save_food(%L, pg_temp.food('Lentejas', jsonb_build_object('id', %L, 'category', 'carb')),
    jsonb_build_array(jsonb_build_object('id', (select id from public.food_units where name = 'Vasito'),
      'name', 'vasito', 'grams', 70))) $$,
    current_setting('test.hid_a'), current_setting('test.lentejas')),
  'admin quita una unidad'
);
select is(
  (select count(*)::int from public.food_units where food_id = current_setting('test.lentejas')::uuid),
  1, 'la unidad quitada se borra'
);

-- Conservación: nuevo con 'weekly', nuevo sin la clave (freezes), actualizar sin la clave conserva, con 'keeps' cambia
select lives_ok(
  format($$ select set_config('test.keeping', public.save_food(%L, pg_temp.food('Canónigos', '{"keeping":"weekly"}'), '[]')::text, true) $$,
    current_setting('test.hid_a')),
  'save_food crea un alimento con keeping weekly'
);
select is(
  (select keeping::text from public.foods where id = current_setting('test.keeping')::uuid),
  'weekly', 'keeping queda en weekly'
);
select is(
  (select keeping::text from public.foods where id = current_setting('test.pollo')::uuid),
  'freezes', 'sin la clave keeping, un alimento nuevo queda en freezes'
);
select lives_ok(
  format($$ select public.save_food(%L, pg_temp.food('Canónigos', jsonb_build_object('id', %L, 'kcal_100g', 120)), '[]') $$,
    current_setting('test.hid_a'), current_setting('test.keeping')),
  'save_food actualiza sin la clave keeping'
);
select is(
  (select keeping::text from public.foods where id = current_setting('test.keeping')::uuid),
  'weekly', 'sin la clave se conserva keeping'
);
select lives_ok(
  format($$ select public.save_food(%L, pg_temp.food('Canónigos', jsonb_build_object('id', %L, 'keeping', 'keeps')), '[]') $$,
    current_setting('test.hid_a'), current_setting('test.keeping')),
  'save_food actualiza con keeping keeps'
);
select is(
  (select keeping::text from public.foods where id = current_setting('test.keeping')::uuid),
  'keeps', 'keeping pasa a keeps'
);

-- 14. Borrar la casa en cascada no choca con las FK (NO ACTION)
reset role;
select lives_ok(
  format($$ delete from public.households where id = %L $$, current_setting('test.hid_a')),
  'borrar una casa con platos en uso funciona en cascada'
);

select * from finish();
rollback;
