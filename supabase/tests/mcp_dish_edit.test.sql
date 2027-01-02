-- Issue 474: consultar, editar y borrar platos y opciones propias por el MCP.
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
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

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid_a', public.create_household('Casa A', 'Admin demo')::text, true);
select public.import_diet(current_setting('test.hid_a')::uuid, pg_temp.payload(1));
reset role;

create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid_a')::uuid $$;
create function pg_temp.me() returns uuid language sql as $$ select '11111111-1111-1111-1111-111111111111'::uuid $$;

-- El plato 3, puesto en un bloque de la dieta.
insert into public.diet_option_items (household_id, option_id, dish_id, position)
values (pg_temp.hid(), pg_temp.id(1, 100), pg_temp.id(1, 3), 5);

-- Un plato que no usa nadie, con raciones guardadas.
insert into public.dishes (id, household_id, name, fridge_days) values (pg_temp.id(1, 40), pg_temp.hid(), 'Guiso de prueba', 3);
insert into public.dish_ingredients (household_id, dish_id, food_id, role, position)
values (pg_temp.hid(), pg_temp.id(1, 40), pg_temp.id(1, 1), 'main_carb', 0);

create function pg_temp.dstate(n int) returns jsonb language sql as $$
  select public.mcp_dish_state(pg_temp.me(), pg_temp.hid(), pg_temp.id(1, n));
$$;
create function pg_temp.sheet(n int, name text) returns jsonb language sql as $$
  select jsonb_build_object('id', pg_temp.id(1, n), 'name', name, 'fridge_days', 4, 'batch_friendly', false, 'steps', '[]'::jsonb);
$$;
create function pg_temp.ings() returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(1, 1), 'role', 'main_carb'));
$$;
create function pg_temp.edit(n int, name text, version text default null) returns jsonb language sql as $$
  select public.mcp_edit_dish(pg_temp.me(), pg_temp.hid(), pg_temp.id(1, n),
    coalesce(version, pg_temp.dstate(n)->>'version'), pg_temp.sheet(n, name), pg_temp.ings());
$$;

-- 1-3. Nadie salvo service_role las ejecuta
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(format($f$select public.mcp_dish_state(%L, %L, %L)$f$, pg_temp.me(), pg_temp.hid(), pg_temp.id(1, 40)),
  '42501', null, 'un usuario normal no consulta por el MCP');
select throws_ok(format($f$select public.mcp_delete_dish(%L, %L, %L, 'x')$f$, pg_temp.me(), pg_temp.hid(), pg_temp.id(1, 40)),
  '42501', null, 'ni borra platos');
select throws_ok(format($f$select public.mcp_delete_own_option(%L, %L, %L, 'x')$f$, pg_temp.me(), pg_temp.hid(), pg_temp.id(1, 40)),
  '42501', null, 'ni opciones');
reset role;

-- 4-5. Otra casa
select throws_ok(format($f$select public.mcp_dish_state('33333333-3333-3333-3333-333333333333', %L, %L)$f$,
  pg_temp.hid(), pg_temp.id(1, 40)), 'P0001', 'not_member', 'otra casa no consulta');
select throws_ok(format($f$select public.mcp_dish_state('33333333-3333-3333-3333-333333333333', %L, %L)$f$,
  current_setting('test.hid_c'), pg_temp.id(1, 40)), 'P0001', 'not_found', 'ni con su propia casa');

-- 6-11. Editar un plato
select is(pg_temp.edit(40, 'Guiso nuevo', 'vieja')->>'changed', 'true', 'con la versión vieja no guarda');
select is((select name from public.dishes where id = pg_temp.id(1, 40)), 'Guiso de prueba', 'y sigue igual');
select is(pg_temp.edit(40, 'tostada 1')->>'duplicate', 'true', 'no toma el nombre de otro');
select is(pg_temp.edit(3, 'Tostada nueva')->>'updated', 'true', 'renombra un plato que usa la dieta');
select is((select count(*)::int from public.diet_option_items i join public.dishes d on d.id = i.dish_id
  where d.name = 'Tostada nueva'), 1,
  'y sigue enlazado');
select is((select tool from public.mcp_audit where household_id = pg_temp.hid() order by created_at desc, tool limit 1),
  'editar_plato', 'queda auditado');

-- 12-17. Borrar un plato
select ok(jsonb_array_length(pg_temp.dstate(40)->'blockers'->'batches') = 0, 'sin tandas, nada lo impide');
insert into public.cooking_batches (household_id, dish_id, cook_on) values (pg_temp.hid(), pg_temp.id(1, 40), '2027-03-01');
select is(public.mcp_delete_dish(pg_temp.me(), pg_temp.hid(), pg_temp.id(1, 40), pg_temp.dstate(40)->>'key')->>'blocked',
  'true', 'una tanda lo bloquea');
select set_config('test.key', pg_temp.dstate(40)->>'key', true);
delete from public.cooking_batches where household_id = pg_temp.hid();
select is(public.mcp_delete_dish(pg_temp.me(), pg_temp.hid(), pg_temp.id(1, 40), current_setting('test.key'))->>'changed',
  'true', 'con la clave de otro estado no borra');
select ok(exists (select 1 from public.dishes where id = pg_temp.id(1, 40)), 'sigue estando');
select is(public.mcp_delete_dish(pg_temp.me(), pg_temp.hid(), pg_temp.id(1, 40), pg_temp.dstate(40)->>'key')->>'deleted',
  'true', 'con la clave actual borra');
select ok(not exists (select 1 from public.dishes where id = pg_temp.id(1, 40)), 'ya no está');

-- Una dieta puede conservar un plato puesto por una opción propia que ya no lo lleva: también impide borrarlo.
select ok(pg_temp.dstate(3)->'blockers'->'diets' ? 'Dieta 1', 'la dieta que usa el plato sale como impedimento');

-- Una opción propia de desayuno, puesta en un bloque que ya tiene otra opción.
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.own', public.create_own_option(pg_temp.hid(), 'breakfast', 'Mi tazón', '',
  jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(1, 2))), pg_temp.id(1, 10), false)->>'id', true);
reset role;

create function pg_temp.oid() returns uuid language sql as $$ select current_setting('test.own')::uuid $$;
create function pg_temp.ostate() returns jsonb language sql as $$
  select public.mcp_own_option_state(pg_temp.me(), pg_temp.hid(), pg_temp.oid());
$$;
create function pg_temp.oedit(name text, version text default null, light boolean default null) returns jsonb language sql as $$
  select public.mcp_edit_own_option(pg_temp.me(), pg_temp.hid(), pg_temp.oid(),
    coalesce(version, pg_temp.ostate()->>'version'), name, 'Con fruta',
    jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(1, 1))), light);
$$;

-- 18-21. Editar una opción propia
select is(pg_temp.oedit('Otro', 'vieja')->>'changed', 'true', 'con la versión vieja no guarda');
select throws_ok($f$select pg_temp.oedit('Otro', null, true)$f$, 'P0001', 'invalid_option',
  'la cena ligera solo va en cenas');
select is(pg_temp.oedit('Tazón nuevo')->>'updated', 'true', 'edita nombre, descripción y elementos');
select is((select o.name || ' · ' || o.description || ' · ' || i.food_id::text from public.own_options o
  join public.own_option_items i on i.option_id = o.id where o.id = pg_temp.oid()),
  'Tazón nuevo · Con fruta · ' || pg_temp.id(1, 1)::text, 'todo guardado');

-- 22-26. Borrar una opción propia
select set_config('test.okey', pg_temp.ostate()->>'key', true);
delete from public.diet_options where household_id = pg_temp.hid() and slot_id = pg_temp.id(1, 10)
  and own_option_id is distinct from pg_temp.oid();
select is(public.mcp_delete_own_option(pg_temp.me(), pg_temp.hid(), pg_temp.oid(), current_setting('test.okey'))->>'changed',
  'true', 'si pasa a ser la única, la clave ya no vale');
select is(public.mcp_delete_own_option(pg_temp.me(), pg_temp.hid(), pg_temp.oid(), pg_temp.ostate()->>'key')->>'blocked',
  'true', 'la única opción de una comida no se borra');
insert into public.diet_options (household_id, slot_id, name, position)
values (pg_temp.hid(), pg_temp.id(1, 10), 'Otra opción', 9);
select is(public.mcp_delete_own_option(pg_temp.me(), pg_temp.hid(), pg_temp.oid(), pg_temp.ostate()->>'key')->>'deleted',
  'true', 'con otra opción al lado, se borra');
select ok(not exists (select 1 from public.own_options where id = pg_temp.oid()), 'ya no está');
select ok(exists (select 1 from public.mcp_audit where household_id = pg_temp.hid() and tool = 'borrar_opcion_propia'),
  'queda auditado');

select * from finish();
rollback;
