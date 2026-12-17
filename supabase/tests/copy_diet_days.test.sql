begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

-- uuid legible.
create function pg_temp.id(n int) returns uuid language sql immutable as $$
  select ('00000001-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;

-- Bloque n con las opciones dadas; sin opciones es libre. Cada opción: Pan 30 g y un «o» Pan | Jamón (se come el
-- segundo); la opción 61 está sin marcar.
create function pg_temp.slot(n int, meal text, week int, weekday int, options int[])
returns jsonb language sql as $$
  select jsonb_build_object('id', pg_temp.id(n), 'meal', meal, 'week', week, 'weekday', weekday,
    'is_free', cardinality(options) = 0,
    'options', coalesce((select jsonb_agg(jsonb_build_object('id', pg_temp.id(o), 'name', 'Opción ' || o,
        'description', 'Frase ' || o, 'selected', o <> 61,
        'items', jsonb_build_array(
          jsonb_build_object('food_id', pg_temp.id(1), 'amount', 2, 'unit_id', pg_temp.id(5)),
          jsonb_build_object('food_id', pg_temp.id(1), 'amount', 30, 'alt_group', 1, 'selected', false),
          jsonb_build_object('food_id', pg_temp.id(2), 'amount', 20, 'alt_group', 1, 'selected', true))) order by o)
      from unnest(options) o), '[]'::jsonb));
$$;

-- Dieta de 2 semanas: sábado de la semana 1 con almuerzo (2 opciones) y cena libre; lunes de la semana 2 con almuerzo.
create function pg_temp.payload() returns jsonb language sql as $$
  select jsonb_build_object(
    'foods', (select jsonb_agg(jsonb_build_object('id', pg_temp.id(n), 'name', 'Alimento ' || n,
        'category', 'other', 'kcal_100g', 100, 'protein_100g', 1, 'carbs_100g', 1, 'fat_100g', 1,
        'default_store', 'other', 'default_location', 'pantry', 'is_pantry_staple', false))
      from generate_series(1, 2) n),
    'units', jsonb_build_array(
      jsonb_build_object('id', pg_temp.id(5), 'food_id', pg_temp.id(1), 'name', 'rebanada', 'grams', 40)),
    'dishes', '[]'::jsonb,
    'diet', jsonb_build_object('name', 'Dieta', 'starts_on', '2026-11-02', 'first_meal', 'breakfast',
      'rotation_weeks', 2, 'slots', jsonb_build_array(
        pg_temp.slot(10, 'lunch', 1, 6, array[60, 61]),
        pg_temp.slot(11, 'dinner', 1, 6, array[]::int[]),
        pg_temp.slot(12, 'lunch', 2, 1, array[70]))));
$$;

create function pg_temp.copy(meal text, fw int, fd int, tw int, td int) returns jsonb language sql as $$
  select jsonb_build_object('meal', meal, 'from_week', fw, 'from_weekday', fd, 'to_week', tw, 'to_weekday', td);
$$;

create function pg_temp.call(copies jsonb) returns text language sql as $$
  select format('select public.copy_diet_days(%L, %L, %L::jsonb)',
    current_setting('test.hid_a'), current_setting('test.diet'), copies);
$$;

create function pg_temp.slot_id(meal public.meal_type, week int, weekday int) returns uuid language sql as $$
  select s.id from public.diet_slots s
  where s.household_id = current_setting('test.hid_a')::uuid and s.meal = slot_id.meal
    and s.week = slot_id.week and s.weekday = slot_id.weekday;
$$;

-- Lo que lleva un bloque, sin ids.
create function pg_temp.content(slot uuid) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('position', o.position, 'name', o.name, 'description', o.description,
      'selected', o.selected, 'own', o.is_own,
      'items', (select jsonb_agg(jsonb_build_object('food', i.food_id, 'dish', i.dish_id, 'amount', i.amount,
          'unit', i.unit_id, 'position', i.position, 'alt', i.alt_group, 'selected', i.selected) order by i.position)
        from public.diet_option_items i where i.option_id = o.id)) order by o.position), '[]'::jsonb)
  from public.diet_options o where o.slot_id = content.slot;
$$;

-- Casa A (admin + pareja) y casa C (intruso)
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid_a', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(current_setting('test.hid_a')::uuid), true);
select set_config('test.diet',
  public.import_diet(current_setting('test.hid_a')::uuid, pg_temp.payload())::text, true);
-- Una opción propia, para ver que la marca se copia.
select public.add_own_option(current_setting('test.hid_a')::uuid, pg_temp.id(10), false, 'Mía', null,
  jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(2))));
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');

select is(
  public.copy_diet_days(current_setting('test.hid_a')::uuid, current_setting('test.diet')::uuid,
    jsonb_build_array(pg_temp.copy('lunch', 1, 6, 2, 6), pg_temp.copy('dinner', 1, 6, 2, 6))),
  2, 'un miembro que no es admin copia almuerzo y cena del sábado');

select is(
  (select array_agg(s.is_free order by s.meal) from public.diet_slots s
   where s.household_id = current_setting('test.hid_a')::uuid and s.week = 2 and s.weekday = 6),
  array[false, true], 'los bloques nuevos conservan si son libres');

select is(
  pg_temp.content(pg_temp.slot_id('lunch', 2, 6)), pg_temp.content(pg_temp.slot_id('lunch', 1, 6)),
  'mismas opciones y elementos, con sus marcas, «o» y opción propia');

select is(
  (select count(*)::int from public.diet_options o
   where o.slot_id = pg_temp.slot_id('lunch', 2, 6) and (not o.selected or o.is_own)),
  2, 'la descartada y la propia siguen siéndolo en la copia');

select is(
  (select count(distinct i.id)::int from public.diet_option_items i join public.diet_options o on o.id = i.option_id
   where o.slot_id in (pg_temp.slot_id('lunch', 1, 6), pg_temp.slot_id('lunch', 2, 6))),
  14, 'las filas copiadas son nuevas');

update public.diet_options set name = 'Cambiada' where slot_id = pg_temp.slot_id('lunch', 2, 6) and position = 0;
select is(
  (select o.name from public.diet_options o where o.slot_id = pg_temp.slot_id('lunch', 1, 6) and o.position = 0),
  'Opción 60', 'cambiar la copia no cambia la original');

select throws_ok(
  pg_temp.call(jsonb_build_array(pg_temp.copy('lunch', 1, 6, 2, 6))),
  'invalid_copy', 'no pisa un bloque que ya existe');

select throws_ok(
  pg_temp.call(jsonb_build_array(pg_temp.copy('lunch', 1, 6, 1, 7), pg_temp.copy('lunch', 1, 6, 2, 1))),
  'invalid_copy', 'una copia mala tumba la llamada');
select is(pg_temp.slot_id('lunch', 1, 7), null, 'todo o nada: la copia buena no se queda');

select throws_ok(
  pg_temp.call(jsonb_build_array(pg_temp.copy('lunch', 1, 6, 1, 7), pg_temp.copy('lunch', 1, 6, 1, 7))),
  'invalid_copy', 'dos copias al mismo destino');
select throws_ok(
  pg_temp.call(jsonb_build_array(pg_temp.copy('lunch', 1, 5, 1, 7))), 'invalid_copy', 'origen inexistente');
select throws_ok(
  pg_temp.call(jsonb_build_array(pg_temp.copy('lunch', 1, 6, 3, 6))), 'invalid_copy',
  'semana fuera de la rotación');
select throws_ok(
  pg_temp.call(jsonb_build_array(pg_temp.copy('lunch', 1, 6, 2, 8))), 'invalid_copy', 'día fuera de rango');
select throws_ok(
  pg_temp.call(jsonb_build_array(jsonb_build_object('meal', 'brunch'))), 'invalid_copy', 'datos que no son');
select throws_ok(pg_temp.call('[]'::jsonb), 'invalid_copy', 'lista vacía');
select throws_ok(pg_temp.call('{}'::jsonb), 'invalid_copy', 'no es una lista');

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok(
  pg_temp.call(jsonb_build_array(pg_temp.copy('lunch', 1, 6, 1, 7))), 'not_member', 'un intruso no copia');

reset role;
select ok(
  not has_function_privilege('anon', 'public.copy_diet_days(uuid, uuid, jsonb)', 'execute'),
  'anon no puede ejecutarla');

select * from finish();
rollback;
