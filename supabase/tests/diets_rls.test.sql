begin;
create extension if not exists pgtap with schema extensions;
select plan(87);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'viewer@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

-- Id determinista: tipo (f alimento, u unidad, d plato, s bloque, o opción) y número dentro del payload k.
create function pg_temp.id(k int, kind text, n int default 1) returns uuid language sql as $$
  select ('0000' || lpad(k::text, 4, '0') || '-0000-0000-' || lpad(ascii(kind)::text, 4, '0') || '-' || lpad(n::text, 12, '0'))::uuid;
$$;

-- Payload mínimo válido: alimento + unidad + plato nuevos y una dieta con desayuno «todos los días»,
-- almuerzo del lunes con dos opciones y cena libre del sábado. Los parámetros pisan lo que cada caso rompe.
create function pg_temp.payload(
  k int, start text, weeks int default 2, lunch_items jsonb default null,
  dinner_week int default 1, dinner_free boolean default true
) returns jsonb language sql as $$
  select jsonb_build_object(
    'foods', jsonb_build_array(jsonb_build_object('id', pg_temp.id(k, 'f'), 'name', 'Curry ' || k,
      'category', 'other', 'kcal_100g', 300, 'protein_100g', 10, 'carbs_100g', 40, 'fat_100g', 10,
      'default_store', 'other', 'default_location', 'pantry', 'is_pantry_staple', true)),
    'units', jsonb_build_array(jsonb_build_object('id', pg_temp.id(k, 'u'), 'food_id', pg_temp.id(k, 'f'),
      'name', 'cucharadita', 'grams', 3)),
    'dishes', jsonb_build_array(jsonb_build_object('id', pg_temp.id(k, 'd'), 'name', 'Plato ' || k,
      'batch_friendly', true, 'fridge_days', 3, 'steps', jsonb_build_array('Corta', ' Cocina '),
      'ingredients', jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(k, 'f'), 'role', 'main_protein')))),
    'diet', jsonb_build_object('name', 'Dieta ' || k, 'starts_on', start, 'first_meal', 'breakfast',
      'rotation_weeks', weeks, 'slots', jsonb_build_array(
        jsonb_build_object('id', pg_temp.id(k, 's', 1), 'meal', 'breakfast', 'week', null, 'weekday', null,
          'is_free', false, 'options', jsonb_build_array(jsonb_build_object('id', pg_temp.id(k, 'o', 1),
            'name', 'Tostada', 'description', 'Una tostada', 'items', jsonb_build_array(jsonb_build_object(
              'food_id', pg_temp.id(k, 'f'), 'amount', 2, 'unit_id', pg_temp.id(k, 'u')))))),
        jsonb_build_object('id', pg_temp.id(k, 's', 2), 'meal', 'lunch', 'week', 1, 'weekday', 1,
          'is_free', false, 'options', jsonb_build_array(
            jsonb_build_object('id', pg_temp.id(k, 'o', 2), 'name', 'Plato', 'items',
              coalesce(lunch_items, jsonb_build_array(jsonb_build_object('dish_id', pg_temp.id(k, 'd'))))),
            jsonb_build_object('id', pg_temp.id(k, 'o', 3), 'name', 'Alternativa', 'items',
              jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(k, 'f'), 'amount', 100))))),
        jsonb_build_object('id', pg_temp.id(k, 's', 3), 'meal', 'dinner', 'week', dinner_week, 'weekday', 6,
          'is_free', dinner_free, 'options', '[]'::jsonb))));
$$;

-- Casa A (admin) y casa C (intruso)
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid_a', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(current_setting('test.hid_a')::uuid), true);
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);

-- 1-9. El admin importa una dieta con todo lo nuevo
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select lives_ok(
  format($$ select public.import_diet(%L, pg_temp.payload(1, '2026-11-02')) $$, current_setting('test.hid_a')),
  'admin importa una dieta'
);
select is((select count(*)::int from public.diets), 1, 'se crea la dieta');
select is((select count(*)::int from public.diet_slots), 3, 'se crean los tres bloques');
select is((select count(*)::int from public.diet_options), 3, 'se crean las tres opciones');
select is((select count(*)::int from public.diet_option_items), 3, 'se crean los tres elementos');
select is((select count(*)::int from public.foods where name = 'Curry 1'), 1, 'se crea el alimento nuevo');
select is((select count(*)::int from public.food_units where name = 'Cucharadita'), 1, 'se crea la unidad nueva');
select is((select count(*)::int from public.dishes where name = 'Plato 1'), 1, 'se crea el plato nuevo');
select is((select count(*)::int from public.dish_ingredients), 1, 'el plato guarda su ingrediente');

-- Los pasos del plato nuevo se guardan recortados y en orden
select is((select steps from public.dishes where name = 'Plato 1'), array['Corta', 'Cocina'], 'el plato nuevo guarda sus pasos');

-- Guardamos el id de la dieta de A para las pruebas del intruso
select set_config('test.diet_a', (select id::text from public.diets where name = 'Dieta 1'), true);

-- 10. Las opciones respetan el orden
select is(
  (select array_agg(position order by position) from public.diet_options where slot_id = pg_temp.id(1, 's', 2)),
  array[0, 1]::smallint[], 'las opciones del almuerzo quedan en orden'
);

-- La pareja se une
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');

-- 11-14. El viewer ve la dieta entera
select is((select count(*)::int from public.diets), 1, 'viewer ve la dieta');
select is((select count(*)::int from public.diet_slots), 3, 'viewer ve los bloques');
select is((select count(*)::int from public.diet_options), 3, 'viewer ve las opciones');
select is((select count(*)::int from public.diet_option_items), 3, 'viewer ve los elementos');

-- 15. El viewer también importa
select lives_ok(
  format($$ select public.import_diet(%L, pg_temp.payload(2, '2026-11-16')) $$, current_setting('test.hid_a')),
  'viewer importa otra dieta'
);

-- 16-17. Misma fecha de inicio: falla y no queda nada a medias
select throws_ok(
  format($$ select public.import_diet(%L, pg_temp.payload(3, '2026-11-02')) $$, current_setting('test.hid_a')),
  '23505', null, 'misma fecha de inicio es un duplicado'
);
select is((select count(*)::int from public.foods where name = 'Curry 3'), 0, 'la importación fallida no deja alimentos');

-- 18-21. Validaciones del payload
select throws_ok(
  format($$ select public.import_diet(%L, pg_temp.payload(4, '2026-12-01', 1, null, 2)) $$, current_setting('test.hid_a')),
  'P0001', 'invalid_diet', 'semana 2 en una dieta de una semana'
);
select throws_ok(
  format($$ select public.import_diet(%L, pg_temp.payload(5, '2026-12-01', 2, null, 1, false)) $$, current_setting('test.hid_a')),
  'P0001', 'invalid_diet', 'bloque no libre sin opciones'
);
select throws_ok(
  format($$ select public.import_diet(%L, pg_temp.payload(6, '2026-12-01', 2,
    jsonb_build_array(jsonb_build_object('dish_id', pg_temp.id(6, 'd'), 'food_id', pg_temp.id(6, 'f'))))) $$,
    current_setting('test.hid_a')),
  '23514', null, 'un elemento no puede ser plato y alimento a la vez'
);
select throws_ok(
  format($$ select public.import_diet(%L, pg_temp.payload(7, '2026-12-01', 2,
    jsonb_build_array(jsonb_build_object('dish_id', pg_temp.id(7, 'd'), 'amount', 100)))) $$,
    current_setting('test.hid_a')),
  '23514', null, 'un plato no lleva cantidad'
);

select throws_ok(
  format($$ select public.import_diet(%L, jsonb_set(pg_temp.payload(10, '2026-12-01'), '{diet,slots,2,options}',
    jsonb_build_array(jsonb_build_object('id', pg_temp.id(10, 'o', 9), 'name', 'x', 'items', '[]'::jsonb)))) $$,
    current_setting('test.hid_a')),
  'P0001', 'invalid_diet', 'un bloque libre no lleva opciones'
);
select throws_ok(
  format($$ select public.import_diet(%L, jsonb_set(pg_temp.payload(11, '2026-12-01'), '{diet,slots}', '[]'::jsonb)) $$,
    current_setting('test.hid_a')),
  'P0001', 'invalid_diet', 'una dieta sin bloques no es válida'
);
select throws_ok(
  format($$ select public.import_diet(%L, pg_temp.payload(12, '2026-12-01') #- '{diet,slots}') $$,
    current_setting('test.hid_a')),
  'P0001', 'invalid_diet', 'una dieta sin la clave slots no es válida'
);
select throws_ok(
  format($$ select public.import_diet(%L, jsonb_set(pg_temp.payload(13, '2026-12-01'), '{dishes,0,steps}',
    (select jsonb_agg('Paso ' || n) from generate_series(1, 9) n))) $$, current_setting('test.hid_a')),
  '23514', null, 'un plato no admite más de 8 pasos'
);
select throws_ok(
  format($$ select public.import_diet(%L, jsonb_set(pg_temp.payload(14, '2026-12-01'), '{dishes,0,steps}',
    jsonb_build_array(repeat('x', 201)))) $$, current_setting('test.hid_a')),
  '23514', null, 'un paso no admite más de 200 caracteres'
);
select throws_ok(
  format($$ select public.import_diet(%L, pg_temp.payload(15, '2026-12-01', 2,
    jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(15, 'f'), 'amount', 1, 'unit_id', pg_temp.id(1, 'u'))))) $$,
    current_setting('test.hid_a')),
  '23503', null, 'una unidad de otro alimento no se puede usar'
);
select throws_ok(
  format($$ select public.import_diet(%L, jsonb_set(pg_temp.payload(16, '2026-12-01'), '{foods,0,id}',
    to_jsonb(pg_temp.id(1, 'f')::text))) $$, current_setting('test.hid_a')),
  '23505', null, 'reutilizar el id de un alimento existente falla'
);

-- Rotación de 1 a 4 semanas
select lives_ok(
  format($$ select public.import_diet(%L, jsonb_set(jsonb_set(pg_temp.payload(21, '2027-02-01', 3), '{diet,slots,1,week}', '3'),
    '{diet,slots,2,week}', '2')) $$, current_setting('test.hid_a')),
  'una dieta de 3 semanas con bloques de la semana 3 se importa'
);
select lives_ok(
  format($$ select public.import_diet(%L, pg_temp.payload(22, '2027-03-01', 4, null, 4)) $$, current_setting('test.hid_a')),
  'una dieta de 4 semanas se importa'
);
select is(
  (select array_agg(rotation_weeks order by rotation_weeks) from public.diets where name in ('Dieta 21', 'Dieta 22')),
  array[3, 4]::smallint[], 'se guardan las rotaciones de 3 y 4 semanas'
);
delete from public.diets where name in ('Dieta 21', 'Dieta 22');
select throws_ok(
  format($$ select public.import_diet(%L, pg_temp.payload(23, '2027-04-01', 5, null, 1)) $$, current_setting('test.hid_a')),
  'P0001', 'invalid_diet', 'la RPC rechaza 5 semanas'
);
select throws_ok(
  format($$ select public.import_diet(%L, pg_temp.payload(24, '2027-04-01', 0, null, 1)) $$, current_setting('test.hid_a')),
  'P0001', 'invalid_diet', 'la RPC rechaza 0 semanas'
);
select throws_ok(
  format($$ select public.import_diet(%L, pg_temp.payload(25, '2027-04-01', 3, null, 5)) $$, current_setting('test.hid_a')),
  'P0001', 'invalid_diet', 'la RPC rechaza un bloque de la semana 5'
);
select throws_ok(
  format($$ insert into public.diets (household_id, name, starts_on, rotation_weeks) values (%L, 'Cinco', '2027-05-01', 5) $$,
    current_setting('test.hid_a')),
  '23514', null, 'el check de la tabla rechaza 5 semanas'
);

-- Varias principales con reparto en %
select lives_ok(
  format($$ select public.import_diet(%L, jsonb_set(pg_temp.payload(26, '2027-06-01'), '{dishes,0,ingredients}',
    jsonb_build_array(
      jsonb_build_object('food_id', pg_temp.id(26, 'f'), 'role', 'main_protein', 'share_pct', 60),
      jsonb_build_object('food_id', pg_temp.id(1, 'f'), 'role', 'main_protein', 'share_pct', 40)))) $$,
    current_setting('test.hid_a')),
  'import_diet acepta dos proteínas principales 60/40'
);
select is(
  (select array_agg(share_pct order by share_pct) from public.dish_ingredients di join public.dishes d on d.id = di.dish_id
   where d.name = 'Plato 26'),
  array[40, 60]::numeric[], 'se guardan los porcentajes'
);
delete from public.diets where name = 'Dieta 26';
select throws_ok(
  format($$ select public.import_diet(%L, jsonb_set(pg_temp.payload(27, '2027-06-01'), '{dishes,0,ingredients}',
    jsonb_build_array(
      jsonb_build_object('food_id', pg_temp.id(27, 'f'), 'role', 'main_protein', 'share_pct', 60),
      jsonb_build_object('food_id', pg_temp.id(1, 'f'), 'role', 'main_protein', 'share_pct', 30)))) $$,
    current_setting('test.hid_a')),
  'P0001', 'invalid_shares', 'import_diet rechaza 60/30'
);
select lives_ok(
  format($$ select public.import_diet(%L, jsonb_set(pg_temp.payload(28, '2027-06-01'), '{dishes,0,ingredients}',
    jsonb_build_array(
      jsonb_build_object('food_id', pg_temp.id(28, 'f'), 'role', 'main_protein'),
      jsonb_build_object('food_id', pg_temp.id(1, 'f'), 'role', 'main_carb')))) $$,
    current_setting('test.hid_a')),
  'sin share_pct, una principal de cada tipo vale 100'
);
delete from public.diets where name = 'Dieta 28';
select throws_ok(
  format($$ select public.save_dish(%L, jsonb_build_object('name', 'Mal repartido', 'fridge_days', 3),
    jsonb_build_array(
      jsonb_build_object('food_id', pg_temp.id(1, 'f'), 'role', 'main_carb', 'share_pct', 70),
      jsonb_build_object('food_id', pg_temp.id(26, 'f'), 'role', 'main_carb', 'share_pct', 20))) $$,
    current_setting('test.hid_a')),
  'P0001', 'invalid_shares', 'save_dish rechaza 70/20'
);
select lives_ok(
  format($$ select public.save_dish(%L, jsonb_build_object('name', 'Bien repartido', 'fridge_days', 3),
    jsonb_build_array(
      jsonb_build_object('food_id', pg_temp.id(1, 'f'), 'role', 'main_carb', 'share_pct', 70),
      jsonb_build_object('food_id', pg_temp.id(26, 'f'), 'role', 'main_carb', 'share_pct', 30.4),
      jsonb_build_object('food_id', pg_temp.id(28, 'f'), 'role', 'staple', 'share_pct', 5))) $$,
    current_setting('test.hid_a')),
  'save_dish acepta 70/30,4 (tolerancia ±0,5) y ignora el % de un básico'
);
select is(
  (select share_pct from public.dish_ingredients di join public.dishes d on d.id = di.dish_id
   where d.name = 'Bien repartido' and di.role = 'staple'),
  100::numeric, 'el % de un básico se queda en 100'
);
select throws_ok(
  format($$ select public.save_dish(%L, jsonb_build_object('name', 'Cero', 'fridge_days', 3),
    jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(1, 'f'), 'role', 'main_carb', 'share_pct', 0))) $$,
    current_setting('test.hid_a')),
  'P0001', 'invalid_shares', 'un solo principal con 0 % no suma 100'
);
select lives_ok(
  format($$ select public.load_starter_catalog(%L) $$, current_setting('test.hid_a')),
  'se carga el catálogo inicial'
);
select is(
  (select count(*)::int from public.dish_ingredients where role in ('main_protein', 'main_carb') and share_pct <> 100
     and dish_id in (select id from public.dishes where name not in ('Bien repartido', 'Plato 26'))),
  0, 'los platos del catálogo inicial quedan con 100 %'
);

-- Rango por ración de las principales
select lives_ok(
  format($$ select public.save_dish(%L, jsonb_build_object('name', 'Con rango', 'fridge_days', 3),
    jsonb_build_array(
      jsonb_build_object('food_id', pg_temp.id(1, 'f'), 'role', 'main_protein', 'min_amount', 120, 'max_amount', 200),
      jsonb_build_object('food_id', pg_temp.id(26, 'f'), 'role', 'main_carb', 'min_amount', 60))) $$,
    current_setting('test.hid_a')),
  'save_dish guarda el rango de las principales'
);
select is(
  (select array_agg(min_amount::text || '-' || coalesce(max_amount::text, 'null') order by role)
     from public.dish_ingredients di join public.dishes d on d.id = di.dish_id where d.name = 'Con rango'),
  array['120.00-200.00', '60.00-null'], 'se guardan mínimo y máximo, también con uno solo'
);
select lives_ok(
  format($$ select public.import_diet(%L, jsonb_set(pg_temp.payload(29, '2027-07-01'), '{dishes,0,ingredients,0}',
    jsonb_build_object('food_id', pg_temp.id(29, 'f'), 'role', 'main_protein', 'min_amount', 100, 'max_amount', 180))) $$,
    current_setting('test.hid_a')),
  'import_diet guarda el rango de una principal'
);
select is(
  (select max_amount from public.dish_ingredients di join public.dishes d on d.id = di.dish_id where d.name = 'Plato 29'),
  180.00, 'el máximo importado queda guardado'
);
delete from public.diets where name = 'Dieta 29';
select throws_ok(
  format($$ select public.save_dish(%L, jsonb_build_object('name', 'Rango al revés', 'fridge_days', 3),
    jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(1, 'f'), 'role', 'main_protein', 'min_amount', 200, 'max_amount', 120))) $$,
    current_setting('test.hid_a')),
  '23514', null, 'el máximo no puede ser menor que el mínimo'
);
select throws_ok(
  format($$ select public.save_dish(%L, jsonb_build_object('name', 'Rango cero', 'fridge_days', 3),
    jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(1, 'f'), 'role', 'main_protein', 'min_amount', 0))) $$,
    current_setting('test.hid_a')),
  '23514', null, 'el mínimo tiene que ser mayor que 0'
);
select throws_ok(
  format($$ select public.save_dish(%L, jsonb_build_object('name', 'Rango enorme', 'fridge_days', 3),
    jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(1, 'f'), 'role', 'main_protein', 'max_amount', 1001))) $$,
    current_setting('test.hid_a')),
  '23514', null, 'el máximo no pasa de 1000 g'
);
select throws_ok(
  format($$ select public.save_dish(%L, jsonb_build_object('name', 'Rango en periférico', 'fridge_days', 3),
    jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(1, 'f'), 'role', 'peripheral', 'amount', 10, 'basis', 'serving', 'max_amount', 50))) $$,
    current_setting('test.hid_a')),
  '23514', null, 'el rango solo vale en principales'
);
select throws_ok(
  format($$ select public.save_dish(%L, jsonb_build_object('name', 'Rango en básico', 'fridge_days', 3),
    jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(1, 'f'), 'role', 'staple', 'min_amount', 5))) $$,
    current_setting('test.hid_a')),
  '23514', null, 'un básico tampoco lleva rango'
);
select lives_ok(
  format($$ select public.save_dish(%L, jsonb_build_object('id', (select id from public.dishes where name = 'Con rango'), 'name', 'Con rango', 'fridge_days', 3),
    jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(1, 'f'), 'role', 'main_protein'))) $$,
    current_setting('test.hid_a')),
  'editar un plato sin rango lo deja vacío'
);
select is(
  (select count(*)::int from public.dish_ingredients di join public.dishes d on d.id = di.dish_id
    where d.name = 'Con rango' and (min_amount is not null or max_amount is not null)),
  0, 'los rangos antiguos se reemplazan'
);

-- Pasos desde la biblioteca (save_dish)
select lives_ok(
  format($$ select set_config('test.dish_steps', public.save_dish(%L,
    jsonb_build_object('name', 'Manual', 'fridge_days', 3, 'steps', jsonb_build_array(' Uno ', 'Dos')),
    jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(1, 'f'), 'role', 'main_protein')))::text, true) $$,
    current_setting('test.hid_a')),
  'save_dish crea un plato con pasos'
);
select is((select steps from public.dishes where name = 'Manual'), array['Uno', 'Dos'], 'save_dish guarda los pasos recortados');
select lives_ok(
  format($$ select public.save_dish(%L,
    jsonb_build_object('id', current_setting('test.dish_steps'), 'name', 'Manual', 'fridge_days', 4),
    jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(1, 'f'), 'role', 'main_protein'))) $$,
    current_setting('test.hid_a')),
  'save_dish edita sin tocar los pasos'
);
select is((select steps from public.dishes where name = 'Manual'), array['Uno', 'Dos'], 'sin la clave steps se conservan');
select lives_ok(
  format($$ select public.save_dish(%L,
    jsonb_build_object('id', current_setting('test.dish_steps'), 'name', 'Manual', 'fridge_days', 4, 'steps', '[]'::jsonb),
    jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(1, 'f'), 'role', 'main_protein'))) $$,
    current_setting('test.hid_a')),
  'save_dish quita los pasos'
);
select is((select steps from public.dishes where name = 'Manual'), '{}'::text[], 'con steps vacío se borran');

-- 22-27. El intruso no ve ni toca la casa A
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.diets), 0, 'intruso no ve dietas ajenas');
select is((select count(*)::int from public.diet_slots), 0, 'intruso no ve bloques ajenos');
select is((select count(*)::int from public.diet_options), 0, 'intruso no ve opciones ajenas');
select is((select count(*)::int from public.diet_option_items), 0, 'intruso no ve elementos ajenos');
select throws_ok(
  format($$ select public.import_diet(%L, pg_temp.payload(8, '2026-12-01')) $$, current_setting('test.hid_a')),
  'P0001', 'not_member', 'intruso no importa en la casa A'
);
select throws_ok(
  format($$ select public.import_diet(%L, pg_temp.payload(9, '2026-12-01', 2,
    jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(1, 'f'))))) $$, current_setting('test.hid_c')),
  '23503', null, 'intruso no referencia alimentos de otra casa'
);

select throws_ok(
  format($$ select public.import_diet(%L, pg_temp.payload(17, '2026-12-01', 2,
    jsonb_build_array(jsonb_build_object('dish_id', pg_temp.id(1, 'd'))))) $$, current_setting('test.hid_c')),
  '23503', null, 'intruso no referencia platos de otra casa'
);
select throws_ok(
  format($$ select public.import_diet(%L, pg_temp.payload(18, '2026-12-01', 2,
    jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(18, 'f'), 'amount', 1, 'unit_id', pg_temp.id(1, 'u'))))) $$,
    current_setting('test.hid_c')),
  '23503', null, 'intruso no usa unidades de otra casa'
);
select throws_ok(
  format($$ select public.import_diet(%L, jsonb_set(pg_temp.payload(19, '2026-12-01'), '{dishes,0,ingredients,0,food_id}',
    to_jsonb(pg_temp.id(1, 'f')::text))) $$, current_setting('test.hid_c')),
  '23503', null, 'el plato nuevo del intruso no lleva alimentos de otra casa'
);
select throws_ok(
  format($$ insert into public.diets (household_id, name, starts_on) values (%L, 'Colada', '2027-01-01') $$,
    current_setting('test.hid_a')),
  '42501', null, 'intruso no inserta dietas en la casa A'
);
select throws_ok(
  format($$ insert into public.diet_slots (household_id, diet_id, meal) values (%L, %L, 'snack') $$,
    current_setting('test.hid_a'), current_setting('test.diet_a')),
  '42501', null, 'intruso no inserta bloques en la dieta de A'
);
select lives_ok($$ update public.diets set name = 'Hackeada' $$, 'el update del intruso no alcanza ninguna fila');

-- 28-29. El intruso no borra la dieta de A
select lives_ok($$ delete from public.diets $$, 'el borrado del intruso no alcanza ninguna fila');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is((select count(*)::int from public.diets), 2, 'las dietas de A siguen ahí');
select is((select count(*)::int from public.diets where name = 'Hackeada'), 0, 'ninguna dieta de A ha cambiado de nombre');

-- 30-31. Lo que usa una dieta no se borra
select throws_ok(
  format($$ delete from public.dishes where id = %L $$, pg_temp.id(1, 'd')),
  '23503', null, 'no se borra un plato usado por una dieta'
);
select throws_ok(
  format($$ delete from public.foods where id = %L $$, pg_temp.id(1, 'f')),
  '23503', null, 'no se borra un alimento usado por una dieta'
);

-- 32-37. El viewer borra una dieta: cae en cascada y el catálogo se queda
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok(
  $$ delete from public.diets where name = 'Dieta 1' $$,
  'viewer borra una dieta'
);
select is((select count(*)::int from public.diets), 1, 'queda una dieta');
select is((select count(*)::int from public.diet_slots), 3, 'sus bloques se borran en cascada');
select is((select count(*)::int from public.diet_options), 3, 'sus opciones se borran en cascada');
select is((select count(*)::int from public.diet_option_items), 3, 'sus elementos se borran en cascada');
select is((select count(*)::int from public.dishes where name = 'Plato 1'), 1, 'el plato sigue en la biblioteca');

-- 38. Borrar la casa en cascada no choca con las FK
reset role;
select lives_ok(
  format($$ delete from public.households where id = %L $$, current_setting('test.hid_a')),
  'borrar una casa con dietas funciona en cascada'
);

select * from finish();
rollback;
