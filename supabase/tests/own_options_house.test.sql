begin;
create extension if not exists pgtap with schema extensions;
select plan(87);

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
-- Fase 67: opciones propias de la casa (own_options). Cada dieta las lleva como filas de diet_options con
-- own_option_id; crear, editar y borrar se sincroniza hacia ellas y una dieta nueva las recibe todas.
-- Las fechas de las dietas son relativas a hoy: la 1 ya terminó (la 2 empezó después), la 2 es la vigente y la 3 es
-- futura.

create function pg_temp.dated(k int, days int) returns jsonb language sql as $$
  select jsonb_set(pg_temp.payload(k), '{diet,starts_on}', to_jsonb((current_date + days)::text));
$$;

-- La dieta 3 tiene además cena.
create function pg_temp.dated3() returns jsonb language sql as $$
  select jsonb_set(pg_temp.dated(3, 30), '{diet,slots}',
    (pg_temp.payload(3)->'diet'->'slots') || jsonb_build_array(pg_temp.slot(3, 40, 'dinner', null::int, null::int, array[400])));
$$;

create function pg_temp.su() returns void language sql as $$ select set_config('role', 'postgres', true); $$;

create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid_a')::uuid; $$;

-- Bloques de la dieta k donde está la propia (a través de las filas de diet_options).
create function pg_temp.slots_of(own uuid, k int) returns uuid[] language sql as $$
  select coalesce(array_agg(o.slot_id order by o.slot_id), '{}') from public.diet_options o
  join public.diet_slots s on s.id = o.slot_id join public.diets d on d.id = s.diet_id
  where o.own_option_id = own and d.name = 'Dieta ' || k;
$$;

create function pg_temp.own_id(n text, m text default 'breakfast') returns uuid language sql as $$
  select id from public.own_options where household_id = pg_temp.hid() and meal = m::public.meal_type
    and name_key = private.own_name_key(n);
$$;

create function pg_temp.create_own(m text, n text, items jsonb default pg_temp.items(), slot uuid default null,
  all_days boolean default false) returns text language sql as $$
  select format('select public.create_own_option(%L, %L, %L, %L, %L::jsonb, %L, %L)',
    current_setting('test.hid_a'), m, n, null, items, slot, all_days);
$$;

-- El DETAIL del error que da una llamada (el id de la existente en un duplicado).
create function pg_temp.detail_of(q text) returns text language plpgsql as $$
declare d text;
begin
  execute q;
  return 'sin error';
exception when others then
  get stacked diagnostics d = pg_exception_detail;
  return d;
end;
$$;

-- Casa A (admin + pareja) con la dieta 1 (ya terminada) y casa C (intruso)
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid_a', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid()), true);
select public.import_diet(pg_temp.hid(), pg_temp.dated(1, -60));
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select public.import_diet(current_setting('test.hid_c')::uuid, pg_temp.payload(9));

-- 1-5. Cada casa, la suya
select throws_ok(pg_temp.create_own('breakfast', 'Ajena'), 'P0001', 'not_member', 'un intruso no crea opciones propias en otra casa');
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select set_config('test.own', (public.create_own_option(pg_temp.hid(), 'breakfast', 'Mi tostada', '  con jamón ',
  pg_temp.items())->>'id'), true);
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.own_options), 0, 'el intruso no ve las opciones propias de otra casa');
select is((select count(*)::int from public.own_option_items), 0, 'ni sus elementos');
select throws_ok(
  format('select public.update_own_option(%L, %L, %L, null, %L::jsonb)', current_setting('test.hid_a'),
    current_setting('test.own'), 'Mía', pg_temp.items()), 'P0001', 'not_member', 'ni las edita');
select throws_ok(format('select public.delete_own_option(%L, %L)', current_setting('test.hid_a'), current_setting('test.own')),
  'P0001', 'not_member', 'ni las borra');
select throws_ok(
  format('insert into public.own_options (household_id, meal, name) values (%L, %L, %L)', current_setting('test.hid_a'),
    'breakfast', 'Directa'), '42501', null, 'ni escribe en la tabla de otra casa');

-- 6-14. Crear sin bloque: a la dieta vigente (entonces la 1), marcada, en cada desayuno que no es libre
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select is((select array[name, description, meal::text] from public.own_options where id = current_setting('test.own')::uuid),
  array['Mi tostada', 'con jamón', 'breakfast'], 'se guarda en la casa con los textos recortados y su comida');
select is(pg_temp.slots_of(current_setting('test.own')::uuid, 1), array[pg_temp.id(1, 10), pg_temp.id(1, 11)],
  'sin bloque llega a cada desayuno no libre de la dieta vigente');
select is(
  (select array_agg(selected and is_own order by slot_id) from public.diet_options
   where own_option_id = current_setting('test.own')::uuid), array[true, true], 'marcadas y propias');
select is(
  (select array_agg(coalesce(dish_id, food_id) order by position) from public.own_option_items
   where option_id = current_setting('test.own')::uuid),
  array[pg_temp.id(1, 3), pg_temp.id(1, 2), pg_temp.id(1, 1)], 'guarda los elementos en su orden');
select is(
  (select count(*)::int from public.diet_option_items i join public.diet_options o on o.id = i.option_id
   where o.own_option_id = current_setting('test.own')::uuid), 6, 'cada fila de la dieta lleva sus elementos');

select set_config('test.res', public.create_own_option(pg_temp.hid(), 'breakfast', 'Otra', null, pg_temp.items(),
  pg_temp.id(1, 11), false)::text, true);
select is(pg_temp.slots_of(pg_temp.own_id('Otra'), 1), array[pg_temp.id(1, 11)], 'con bloque y sin all_days, solo ese bloque');
select is((current_setting('test.res')::jsonb->>'option_id')::uuid,
  (select id from public.diet_options where slot_id = pg_temp.id(1, 11) and own_option_id = pg_temp.own_id('Otra')),
  'devuelve la fila del bloque pedido');
select public.create_own_option(pg_temp.hid(), 'breakfast', 'Todas', null, pg_temp.items(), pg_temp.id(1, 11), true);
select is(pg_temp.slots_of(pg_temp.own_id('Todas'), 1), array[pg_temp.id(1, 10), pg_temp.id(1, 11)], 'con all_days, en todos');
select public.create_own_option(pg_temp.hid(), 'dinner', 'Cena propia', null, pg_temp.items());
select is((select count(*)::int from public.diet_options where own_option_id = pg_temp.own_id('Cena propia', 'dinner')), 0,
  'una comida que la dieta no tiene no se pierde, espera en la casa');

-- 15-22. Entradas que no valen
select throws_ok(pg_temp.create_own('lunch', 'Mal', slot => pg_temp.id(1, 11)), 'P0001', 'invalid_option', 'el bloque debe ser de esa comida');
select throws_ok(pg_temp.create_own('breakfast', 'Mal', slot => pg_temp.id(1, 12)), 'P0001', 'invalid_option', 'un bloque libre no admite opciones');
select throws_ok(pg_temp.create_own('breakfast', 'Mal', slot => pg_temp.id(9, 10)), 'P0001', 'not_found', 'no vale un bloque de otra casa');
select throws_ok(pg_temp.create_own('breakfast', '   '), 'P0001', 'invalid_option', 'sin nombre');
select throws_ok(pg_temp.create_own('breakfast', repeat('a', 121)), 'P0001', 'invalid_option', 'nombre demasiado largo');
select throws_ok(pg_temp.create_own('breakfast', 'Mal', '[]'), 'P0001', 'invalid_option', 'sin elementos');
select throws_ok(pg_temp.create_own('breakfast', 'Mal', jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(9, 1)))),
  'P0001', 'invalid_option', 'no vale un alimento de otra casa');
select is((select count(*)::int from public.own_options), 4, 'no queda nada a medias');

-- 23-30. Sin duplicados: casa + comida + nombre normalizado
select throws_ok(pg_temp.create_own('breakfast', '  MÍ   tostada '), 'P0001', 'duplicate_own_option',
  'mismo nombre sin mayúsculas, tildes ni espacios de más: duplicado');
select is(pg_temp.detail_of(pg_temp.create_own('breakfast', 'mi tostada')), current_setting('test.own'),
  'el error lleva el id de la existente');
select throws_ok(
  format('select public.add_own_option(%L, %L, false, %L, null, %L::jsonb)', current_setting('test.hid_a'),
    pg_temp.id(1, 10), 'Mi Tostada', pg_temp.items()), 'P0001', 'duplicate_own_option', 'add_own_option también lo rechaza');
select lives_ok(pg_temp.create_own('lunch', 'Mi tostada'), 'el mismo nombre en otra comida no es duplicado');
select throws_ok(
  format('select public.update_own_option(%L, %L, %L, null, %L::jsonb)', current_setting('test.hid_a'),
    pg_temp.own_id('Otra'), ' mi tostada', pg_temp.items()), 'P0001', 'duplicate_own_option', 'renombrar sobre otra: duplicado');
select lives_ok(
  format('select public.update_own_option(%L, %L, %L, null, %L::jsonb)', current_setting('test.hid_a'),
    pg_temp.own_id('Otra'), 'OTRA', pg_temp.items()), 'cambiar las mayúsculas de la propia no es duplicado');
select throws_ok(
  format('insert into public.own_options (household_id, meal, name) values (%L, %L, %L)', current_setting('test.hid_a'),
    'breakfast', 'MI TOSTADA'), '23505', null, 'la base también lo impide');
select is((select count(*)::int from public.own_options), 5, 'quedan las cinco');

-- 31-42. Persistencia: la dieta 2 (vigente) y la 3 (futura, con cena) las reciben todas, premarcadas, sin duplicar
select public.import_diet(pg_temp.hid(), pg_temp.dated(2, -20));
select public.import_diet(pg_temp.hid(), pg_temp.dated3());
select is((select count(*)::int from public.own_options), 5, 'importar no crea ni duplica propias de la casa');
select is(pg_temp.slots_of(pg_temp.own_id('Mi tostada'), 2), array[pg_temp.id(2, 10), pg_temp.id(2, 11)],
  'la dieta nueva trae la propia en cada desayuno no libre');
select is(pg_temp.slots_of(pg_temp.own_id('Otra'), 2), array[pg_temp.id(2, 10), pg_temp.id(2, 11)],
  'también la que se creó solo para un día de la dieta anterior');
select is(pg_temp.slots_of(pg_temp.own_id('Mi tostada', 'lunch'), 2), array[pg_temp.id(2, 20)], 'y la del almuerzo');
select is(pg_temp.slots_of(pg_temp.own_id('Cena propia', 'dinner'), 2), '{}'::uuid[], 'sin cena en la dieta 2, la de la cena espera');
select is(pg_temp.slots_of(pg_temp.own_id('Cena propia', 'dinner'), 3), array[pg_temp.id(3, 40)], 'y llega con la dieta que sí tiene cena');
select is(
  (select count(*)::int from public.diet_options o join public.diet_slots s on s.id = o.slot_id
   where o.is_own and s.is_free), 0, 'ningún bloque libre recibe propias');
select is(
  (select bool_and(o.selected and o.is_own) from public.diet_options o where o.own_option_id is not null
   and o.slot_id in (select id from public.diet_slots where diet_id in
     (select id from public.diets where name in ('Dieta 2', 'Dieta 3')))), true, 'premarcadas en las dietas nuevas');
select is(
  (select max(c)::int from (select count(*) c from public.diet_options where own_option_id is not null
   group by slot_id, own_option_id) x), 1, 'ninguna repetida en un bloque');
select is(
  (select o.position::int from public.diet_options o where o.slot_id = pg_temp.id(2, 10) and o.own_option_id = pg_temp.own_id('Mi tostada')),
  1, 'va después de las de el nutricionista');
select is(
  (select array_agg(coalesce(i.dish_id, i.food_id) order by i.position) from public.diet_option_items i join public.diet_options o on o.id = i.option_id
   where o.slot_id = pg_temp.id(3, 10) and o.own_option_id = pg_temp.own_id('Mi tostada')),
  array[pg_temp.id(1, 3), pg_temp.id(1, 2), pg_temp.id(1, 1)], 'con sus elementos');
-- Una dieta que se importa y se borra no toca la casa
select public.import_diet(pg_temp.hid(), pg_temp.dated(4, 60));
delete from public.diets where household_id = pg_temp.hid() and name = 'Dieta 4';
select is((select count(*)::int from public.own_options), 5, 'borrar una dieta no borra las propias de la casa');

-- 43-52. Editar: se refleja en las dietas vivas con las mismas filas; la ya terminada se queda como estaba
select set_config('test.rows', (select array_agg(id order by id)::text from public.diet_options
  where own_option_id = current_setting('test.own')::uuid), true);
select public.update_own_option(pg_temp.hid(), current_setting('test.own')::uuid, ' Mi tostada rica ', 'nueva',
  jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(1, 1), 'amount', 50)));
select is((select array[name, description] from public.own_options where id = current_setting('test.own')::uuid),
  array['Mi tostada rica', 'nueva'], 'cambia nombre y descripción en la casa');
select is(
  (select array_agg(distinct name) from public.diet_options o where o.own_option_id = current_setting('test.own')::uuid
   and o.slot_id in (select id from public.diet_slots where diet_id in
     (select id from public.diets where name in ('Dieta 2', 'Dieta 3')))), array['Mi tostada rica'],
  'se refleja en la vigente y en la futura');
select is(
  (select array_agg(distinct i.amount::text) from public.diet_option_items i join public.diet_options o on o.id = i.option_id
   where o.own_option_id = current_setting('test.own')::uuid and o.slot_id = pg_temp.id(3, 11)), array['50.00'],
  'también los elementos');
select is(
  (select count(*)::int from public.diet_option_items i join public.diet_options o on o.id = i.option_id
   where o.own_option_id = current_setting('test.own')::uuid and o.slot_id = pg_temp.id(2, 10)), 1,
  'y no quedan los viejos');
select is(
  (select array_agg(distinct name) from public.diet_options o where o.own_option_id = current_setting('test.own')::uuid
   and o.slot_id in (select id from public.diet_slots where diet_id = (select id from public.diets where name = 'Dieta 1'))),
  array['Mi tostada'], 'la dieta ya terminada conserva lo que se comió');
select is(
  (select count(*)::int from public.diet_option_items i join public.diet_options o on o.id = i.option_id
   where o.own_option_id = current_setting('test.own')::uuid and o.slot_id = pg_temp.id(1, 10)), 3,
  'también sus elementos');
select is((select array_agg(id order by id)::text from public.diet_options where own_option_id = current_setting('test.own')::uuid),
  current_setting('test.rows'), 'las filas son las mismas (no se rompen marcas ni elecciones)');
select throws_ok(
  format('select public.update_own_option(%L, %L, %L, null, %L::jsonb)', current_setting('test.hid_a'),
    gen_random_uuid(), 'X', pg_temp.items()), 'P0001', 'not_found', 'editar una que no existe');
select throws_ok(
  format('select public.update_own_option(%L, %L, %L, null, %L::jsonb)', current_setting('test.hid_a'),
    current_setting('test.own'), 'X', '[]'), 'P0001', 'invalid_option', 'sin elementos');
select is((select name from public.own_options where id = current_setting('test.own')::uuid), 'Mi tostada rica', 'no queda nada a medias');

-- 53-55. «Copiar de…» y «Cambiar alimento» respetan el enlace
select public.copy_diet_days(pg_temp.hid(), (select id from public.diets where name = 'Dieta 2'), jsonb_build_array(
  jsonb_build_object('meal', 'breakfast', 'from_week', 1, 'from_weekday', 1, 'to_week', 1, 'to_weekday', 4)));
select is(
  (select count(*)::int from public.diet_options o join public.diet_slots s on s.id = o.slot_id
   where s.weekday = 4 and o.own_option_id is not null), 3, 'copiar un día conserva el enlace de las propias');
select public.replace_diet_food(pg_temp.hid(), pg_temp.id(1, 2), pg_temp.id(2, 2));
select is(
  (select array[i.food_id::text, i.unit_id::text, i.amount::text] from public.own_option_items i
   where i.option_id = pg_temp.own_id('Otra') and i.food_id is not null order by i.position limit 1),
  array[pg_temp.id(2, 2)::text, pg_temp.id(2, 6)::text, '2.00'], 'cambiar un alimento de la dieta cambia también las propias de la casa');
select is(
  (select count(*)::int from public.own_option_items where food_id = pg_temp.id(1, 2)), 0, 'y no queda ninguna con el viejo');

-- 56-70. Borrar: sale de lo futuro y de la dieta vigente sin tocar lo pasado
select pg_temp.su();
select set_config('test.row_a', (select id::text from public.diet_options
  where slot_id = pg_temp.id(2, 10) and own_option_id = current_setting('test.own')::uuid), true);
select set_config('test.row_b', (select id::text from public.diet_options
  where slot_id = pg_temp.id(2, 11) and own_option_id = current_setting('test.own')::uuid), true);
select set_config('test.row_old', (select id::text from public.diet_options
  where slot_id = pg_temp.id(1, 10) and own_option_id = pg_temp.own_id('Todas')), true);
insert into public.plan_choices (household_id, plan_date, meal, option_id) values
  (pg_temp.hid(), current_date - 5, 'breakfast', current_setting('test.row_a')::uuid),
  (pg_temp.hid(), current_date + 3, 'breakfast', current_setting('test.row_b')::uuid),
  (pg_temp.hid(), current_date - 50, 'breakfast', current_setting('test.row_old')::uuid);
insert into public.plan_person_choices (household_id, plan_date, meal, user_id, option_id) values
  (pg_temp.hid(), current_date - 5, 'breakfast', '22222222-2222-2222-2222-222222222222', current_setting('test.row_a')::uuid),
  (pg_temp.hid(), current_date + 3, 'breakfast', '22222222-2222-2222-2222-222222222222', current_setting('test.row_b')::uuid);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.delete_own_option(pg_temp.hid(), current_setting('test.own')::uuid);
select is((select count(*)::int from public.own_options where id = current_setting('test.own')::uuid), 0, 'la propia se borra de la casa');
select is((select count(*)::int from public.own_option_items where option_id = current_setting('test.own')::uuid), 0, 'con sus elementos');
select is((select count(*)::int from public.diet_options where own_option_id = current_setting('test.own')::uuid), 0,
  'ninguna fila sigue enlazada');
select is((select count(*)::int from public.diet_options where slot_id in (pg_temp.id(1, 10), pg_temp.id(1, 11), pg_temp.id(3, 10), pg_temp.id(3, 11))
  and name like 'Mi tostada%'), 0, 'sin elecciones, las filas de las demás dietas desaparecen');
select is((select array[own_option_id::text, selected::text, is_own::text] from public.diet_options
  where id = current_setting('test.row_a')::uuid), array[null, 'false', 'true'],
  'la que tiene una elección pasada se archiva: suelta el enlace y se desmarca (vigente)');
select is((select count(*)::int from public.plan_choices where option_id = current_setting('test.row_a')::uuid), 1,
  'la elección pasada de la casa se conserva');
select is((select count(*)::int from public.plan_person_choices where option_id = current_setting('test.row_a')::uuid), 1,
  'y la pasada por persona');
select is((select count(*)::int from public.diet_options where id = current_setting('test.row_b')::uuid), 0,
  'la fila con solo elecciones futuras se borra');
select is((select count(*)::int from public.plan_choices where plan_date > current_date), 0, 'las elecciones futuras se quitan');
select is((select count(*)::int from public.plan_person_choices where plan_date > current_date), 0, 'también las de cada persona');
select lives_ok(format('select public.delete_own_option(%L, %L)', current_setting('test.hid_a'), pg_temp.own_id('Todas')),
  'borrar otra propia con una elección en una dieta ya terminada');
select is((select array[own_option_id::text, selected::text] from public.diet_options where id = current_setting('test.row_old')::uuid),
  array[null, 'true'], 'en la dieta terminada se archiva sin desmarcar (no cambia su rotación pasada)');
select throws_ok(format('select public.delete_own_option(%L, %L)', current_setting('test.hid_a'), current_setting('test.own')),
  'P0001', 'not_found', 'borrar dos veces');
select is((select count(*)::int from public.own_options), 3, 'quedan las otras tres');

-- 71-78. Rescate de lo que ya había (migración E)
select pg_temp.su();
insert into public.diet_options (id, household_id, slot_id, position, name, is_own) values
  ('99999999-0000-0000-0000-000000000001', pg_temp.hid(), pg_temp.id(1, 10), 90, 'Vieja', true),
  ('99999999-0000-0000-0000-000000000002', pg_temp.hid(), pg_temp.id(2, 10), 90, 'vieja ', true),
  ('99999999-0000-0000-0000-000000000003', pg_temp.hid(), pg_temp.id(2, 11), 90, 'Doble', true),
  ('99999999-0000-0000-0000-000000000004', pg_temp.hid(), pg_temp.id(2, 11), 91, 'doble', true);
insert into public.diet_option_items (household_id, option_id, food_id, amount, position) values
  (pg_temp.hid(), '99999999-0000-0000-0000-000000000001', pg_temp.id(1, 1), 10, 0),
  (pg_temp.hid(), '99999999-0000-0000-0000-000000000002', pg_temp.id(2, 1), 20, 0),
  (pg_temp.hid(), '99999999-0000-0000-0000-000000000003', pg_temp.id(1, 1), 30, 0),
  (pg_temp.hid(), '99999999-0000-0000-0000-000000000004', pg_temp.id(1, 1), 40, 0);
select private.rescue_own_options();
select is((select count(*)::int from public.own_options where household_id = pg_temp.hid() and name_key = 'vieja'), 1,
  'las dos copias de una misma propia pasan a una sola de la casa');
select is((select name from public.own_options where name_key = 'vieja'), 'vieja', 'con el nombre de la más reciente, recortado');
select is((select food_id from public.own_option_items where option_id = pg_temp.own_id('Vieja')), pg_temp.id(2, 1),
  'y la composición de la más reciente');
select is(
  (select array_agg(own_option_id order by id) from public.diet_options where id in
    ('99999999-0000-0000-0000-000000000001', '99999999-0000-0000-0000-000000000002')),
  array[pg_temp.own_id('Vieja'), pg_temp.own_id('Vieja')], 'las filas existentes se enlazan');
select is((select selected from public.diet_options where id = '99999999-0000-0000-0000-000000000001'), true,
  'y siguen marcadas como estaban');
select is((select array_agg(own_option_id is not null order by id) from public.diet_options where id in
    ('99999999-0000-0000-0000-000000000003', '99999999-0000-0000-0000-000000000004')), array[true, false],
  'dos con el mismo nombre en un bloque: una enlazada y la otra queda sin enlace');
select private.rescue_own_options();
select is((select count(*)::int from public.own_options where name_key in ('vieja', 'doble')), 2, 'rescatar otra vez no duplica');

-- Sin bloque llega a la dieta vigente y a las futuras (las que diet_is_live acepta), no a las terminadas
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select set_config('test.res', public.create_own_option(pg_temp.hid(), 'breakfast', 'Futura', null, pg_temp.items())::text, true);
-- (la dieta 2 tiene además el jueves copiado más arriba: tres desayunos no libres)
select is(cardinality(pg_temp.slots_of(pg_temp.own_id('Futura'), 2)), 3, 'sin bloque, en la dieta vigente');
select is(pg_temp.slots_of(pg_temp.own_id('Futura'), 3), array[pg_temp.id(3, 10), pg_temp.id(3, 11)], 'y en la futura');
select is(pg_temp.slots_of(pg_temp.own_id('Futura'), 1), '{}'::uuid[], 'pero no en la ya terminada');

-- Borrar no deja un bloque vivo sin ninguna marcada
select public.create_own_option(pg_temp.hid(), 'snack', 'Merienda propia', null, pg_temp.items(), pg_temp.id(3, 31), false);
select pg_temp.su();
update public.diet_options set selected = false where id = pg_temp.id(3, 310);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.delete_own_option(pg_temp.hid(), pg_temp.own_id('Merienda propia', 'snack'));
select is((select selected from public.diet_options where id = pg_temp.id(3, 310)), true,
  'si el bloque se queda sin marcadas, vuelve a marcarse su primera opción ofrecida');
select public.create_own_option(pg_temp.hid(), 'snack', 'Sola', null, pg_temp.items(), pg_temp.id(3, 30), false);
select pg_temp.su();
delete from public.diet_options where id = pg_temp.id(3, 300);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select throws_ok(format('select public.delete_own_option(%L, %L)', current_setting('test.hid_a'), pg_temp.own_id('Sola', 'snack')),
  'P0001', 'last_option', 'si no queda ninguna opción ofrecida, el borrado falla');
select is((select array[count(*)::text, bool_and(selected)::text] from public.diet_options
  where slot_id = pg_temp.id(3, 30)), array['1', 'true'], 'y no cambia nada: la propia sigue enlazada y marcada');

-- Rescate: la duplicada archivada de una dieta viva se desmarca; si ella tenía la marca, pasa a la enlazada
select pg_temp.su();
select is((select array_agg(selected order by id) from public.diet_options where id in
    ('99999999-0000-0000-0000-000000000003', '99999999-0000-0000-0000-000000000004')), array[true, false],
  'la duplicada archivada de una dieta viva queda desmarcada');
insert into public.diet_options (id, household_id, slot_id, position, name, is_own, selected) values
  ('99999999-0000-0000-0000-000000000005', pg_temp.hid(), pg_temp.id(2, 10), 92, 'Mixta', true, false),
  ('99999999-0000-0000-0000-000000000006', pg_temp.hid(), pg_temp.id(2, 10), 93, 'mixta', true, true);
select private.rescue_own_options();
select is((select array_agg(selected order by id) from public.diet_options where id in
    ('99999999-0000-0000-0000-000000000005', '99999999-0000-0000-0000-000000000006')), array[true, false],
  'si la archivada tenía la marca, la enlazada la hereda y el bloque no se queda sin ninguna');

-- Nombre normalizado: NFC y espacios Unicode, como ownNameKey
select is(private.own_name_key(E'\u00a0 Jamo\u0301n\u2003\u3000'), 'jamon', 'own_name_key: NFC y espacios Unicode recortados');
select is(private.own_name_key(E'pan\u00a0\u2009con   tomate'), 'pan con tomate', 'y colapsados dentro');

select * from finish();
rollback;
