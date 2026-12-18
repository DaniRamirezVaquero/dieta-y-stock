begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

-- uuid legible: dieta k, cosa n.
create function pg_temp.id(k int, n int) returns uuid language sql immutable as $$
  select ('000000' || lpad(k::text, 2, '0') || '-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;

-- Bloque n; sin opciones es libre.
create function pg_temp.slot(k int, n int, meal text, week int, weekday int, options int[])
returns jsonb language sql as $$
  select jsonb_build_object('id', pg_temp.id(k, n), 'meal', meal, 'week', week, 'weekday', weekday,
    'is_free', cardinality(options) = 0,
    'options', coalesce((select jsonb_agg(jsonb_build_object('id', pg_temp.id(k, o), 'name', 'Opción ' || o,
        'items', jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(k, 1), 'amount', 30))) order by o)
      from unnest(options) o), '[]'::jsonb));
$$;

-- Dieta k. Alimentos 1 «Pan» (con la unidad 5 «rebanada») y 2 «Jamón» (con la unidad 6); plato 3 «Tostada».
-- Desayuno del lunes (10) y del martes (11), desayuno libre del miércoles (12), almuerzo del lunes (20), merienda
-- de todos los días (30) y la propia del sábado (31).
create function pg_temp.payload(k int) returns jsonb language sql as $$
  select jsonb_build_object(
    'foods', (select jsonb_agg(jsonb_build_object('id', pg_temp.id(k, n), 'name', 'Alimento ' || k || '-' || n,
        'category', 'other', 'kcal_100g', 100, 'protein_100g', 1, 'carbs_100g', 1, 'fat_100g', 1,
        'default_store', 'other', 'default_location', 'pantry', 'is_pantry_staple', false))
      from generate_series(1, 2) n),
    'units', jsonb_build_array(
      jsonb_build_object('id', pg_temp.id(k, 5), 'food_id', pg_temp.id(k, 1), 'name', 'rebanada', 'grams', 40),
      jsonb_build_object('id', pg_temp.id(k, 6), 'food_id', pg_temp.id(k, 2), 'name', 'loncha', 'grams', 20)),
    'dishes', jsonb_build_array(jsonb_build_object('id', pg_temp.id(k, 3), 'name', 'Tostada ' || k, 'fridge_days', 2,
      'ingredients', jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(k, 1), 'role', 'main_carb')))),
    'diet', jsonb_build_object('name', 'Dieta ' || k, 'starts_on', '2026-11-02', 'first_meal', 'breakfast',
      'rotation_weeks', 1, 'slots', jsonb_build_array(
        pg_temp.slot(k, 10, 'breakfast', 1, 1, array[100]),
        pg_temp.slot(k, 11, 'breakfast', 1, 2, array[110, 111]),
        pg_temp.slot(k, 12, 'breakfast', 1, 3, array[]::int[]),
        pg_temp.slot(k, 20, 'lunch', 1, 1, array[200]),
        pg_temp.slot(k, 30, 'snack', null, null, array[300]),
        pg_temp.slot(k, 31, 'snack', 1, 6, array[310]))));
$$;

create function pg_temp.items() returns jsonb language sql as $$
  select jsonb_build_array(
    jsonb_build_object('dish_id', pg_temp.id(1, 3)),
    jsonb_build_object('food_id', pg_temp.id(1, 2), 'amount', 2, 'unit_id', pg_temp.id(1, 6)),
    jsonb_build_object('food_id', pg_temp.id(1, 1)));
$$;

-- Llamada a add_own_option sobre un bloque de la casa A.
create function pg_temp.add(slot int, items jsonb default pg_temp.items(), all_days boolean default false,
  name text default 'Mi tostada') returns text language sql as $$
  select format('select public.add_own_option(%L, %L, %L, %L, %L, %L::jsonb)',
    current_setting('test.hid_a'), pg_temp.id(1, slot), all_days, name, null, items);
$$;

create function pg_temp.own_slots() returns uuid[] language sql as $$
  select coalesce(array_agg(slot_id order by slot_id), '{}') from public.diet_options
  where household_id = current_setting('test.hid_a')::uuid and is_own;
$$;

-- Casa A (admin + pareja) y casa C (intruso)
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid_a', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(current_setting('test.hid_a')::uuid), true);
select public.import_diet(current_setting('test.hid_a')::uuid, pg_temp.payload(1));
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select public.import_diet(current_setting('test.hid_c')::uuid, pg_temp.payload(9));

-- 1. Ni otra casa ni un bloque ajeno
select throws_ok(pg_temp.add(10), 'P0001', 'not_member', 'un intruso no añade opciones a la casa');

select pg_temp.login('22222222-2222-2222-2222-222222222222');
select is(pg_temp.own_slots(), '{}'::uuid[], 'las opciones importadas no son propias');
select throws_ok(
  format('select public.add_own_option(%L, %L, false, %L, null, %L::jsonb)',
    current_setting('test.hid_a'), pg_temp.id(9, 10), 'Ajena', pg_temp.items()),
  'P0001', 'not_found', 'no vale un bloque de otra casa'
);

-- 4-9. Solo ese día (cualquier miembro)
select set_config('test.new', public.add_own_option(current_setting('test.hid_a')::uuid, pg_temp.id(1, 11), false,
  '  Mi tostada  ', '  con jamón ', pg_temp.items())::text, true);
select is(pg_temp.own_slots(), array[pg_temp.id(1, 11)], 'sin all_days solo toca ese bloque');
select is(
  (select array[name, description, selected::text, position::text] from public.diet_options
   where id = current_setting('test.new')::uuid),
  array['Mi tostada', 'con jamón', 'true', '2'], 'queda marcada, al final y con los textos recortados'
);
select is(
  (select array_agg(coalesce(dish_id, food_id) order by position) from public.diet_option_items
   where option_id = current_setting('test.new')::uuid),
  array[pg_temp.id(1, 3), pg_temp.id(1, 2), pg_temp.id(1, 1)], 'guarda los elementos en su orden'
);
select is(
  (select array_agg(coalesce(amount::text, '-') || '/' || coalesce(unit_id::text, '-') order by position)
   from public.diet_option_items where option_id = current_setting('test.new')::uuid),
  array['-/-', '2.00/' || pg_temp.id(1, 6), '-/-'], 'guarda cantidad y unidad; sin cantidad se queda vacía'
);

-- 8-10. Todos los días: cada bloque no libre de esa comida
delete from public.diet_options where is_own;
delete from public.own_options;
select set_config('test.new', public.add_own_option(current_setting('test.hid_a')::uuid, pg_temp.id(1, 11), true,
  'Para todos', null, pg_temp.items())::text, true);
select is(pg_temp.own_slots(), array[pg_temp.id(1, 10), pg_temp.id(1, 11)],
  'con all_days va a cada desayuno que no es libre y a ninguna otra comida');
select is(
  (select slot_id from public.diet_options where id = current_setting('test.new')::uuid),
  pg_temp.id(1, 11), 'devuelve la opción del bloque pedido'
);
select is(
  (select count(*)::int from public.diet_option_items i join public.diet_options o on o.id = i.option_id
   where o.is_own), 6, 'cada copia lleva sus elementos'
);

-- 11-13. «Todos los días» incluye el bloque general y los días con bloque propio, se pida desde donde se pida
delete from public.diet_options where is_own;
delete from public.own_options;
select public.add_own_option(current_setting('test.hid_a')::uuid, pg_temp.id(1, 30), true,
  'Merienda', null, pg_temp.items());
select is(pg_temp.own_slots(), array[pg_temp.id(1, 30), pg_temp.id(1, 31)],
  'desde el bloque general llega también al día con bloque propio');
delete from public.diet_options where is_own;
delete from public.own_options;
select public.add_own_option(current_setting('test.hid_a')::uuid, pg_temp.id(1, 31), true,
  'Merienda', null, pg_temp.items());
select is(pg_temp.own_slots(), array[pg_temp.id(1, 30), pg_temp.id(1, 31)],
  'desde un día con bloque propio llega también al general');
delete from public.diet_options where is_own;
delete from public.own_options;
select public.add_own_option(current_setting('test.hid_a')::uuid, pg_temp.id(1, 30), false,
  'Merienda', null, pg_temp.items());
select is(pg_temp.own_slots(), array[pg_temp.id(1, 30)], 'sin all_days, solo el bloque general');

-- 12-21. Entradas que no valen: no se guarda nada
delete from public.diet_options where is_own;
delete from public.own_options;
select throws_ok(pg_temp.add(12), 'P0001', 'invalid_option', 'un bloque libre no admite opciones');
select throws_ok(pg_temp.add(10, '[]'), 'P0001', 'invalid_option', 'sin elementos');
select throws_ok(
  pg_temp.add(10, (select jsonb_agg(jsonb_build_object('food_id', pg_temp.id(1, 1))) from generate_series(1, 13))),
  'P0001', 'invalid_option', 'más de 12 elementos'
);
select throws_ok(
  pg_temp.add(10, jsonb_build_array(jsonb_build_object('dish_id', pg_temp.id(1, 3), 'amount', 10))),
  'P0001', 'invalid_option', 'un plato no lleva cantidad'
);
select throws_ok(
  pg_temp.add(10, jsonb_build_array(
    jsonb_build_object('dish_id', pg_temp.id(1, 3), 'food_id', pg_temp.id(1, 1)))),
  'P0001', 'invalid_option', 'o plato o alimento, no los dos'
);
select throws_ok(
  pg_temp.add(10, jsonb_build_array(
    jsonb_build_object('food_id', pg_temp.id(1, 1), 'amount', 1, 'unit_id', pg_temp.id(1, 6)))),
  'P0001', 'invalid_option', 'la unidad tiene que ser del alimento'
);
select throws_ok(
  pg_temp.add(10, jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(9, 1)))),
  'P0001', 'invalid_option', 'no vale un alimento de otra casa'
);
select throws_ok(
  pg_temp.add(10, jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(1, 1), 'amount', 'mucho'))),
  'P0001', 'invalid_option', 'una cantidad que no es un número'
);
select throws_ok(pg_temp.add(10, name => '   '), 'P0001', 'invalid_option', 'sin nombre');
select throws_ok(pg_temp.add(10, name => repeat('a', 121)), 'P0001', 'invalid_option', 'nombre demasiado largo');
select is(pg_temp.own_slots(), '{}'::uuid[], 'no queda nada a medias');

select * from finish();
rollback;
