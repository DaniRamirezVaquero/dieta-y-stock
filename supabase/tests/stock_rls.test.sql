begin;
create extension if not exists pgtap with schema extensions;
select plan(92);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'viewer@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

create function pg_temp.food(n text, extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110, 'protein_100g', 23,
    'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'butcher', 'default_location', 'fridge',
    'is_pantry_staple', false) || extra;
$$;

create function pg_temp.hid_a() returns uuid language sql as $$ select current_setting('test.hid_a')::uuid $$;
create function pg_temp.hid_c() returns uuid language sql as $$ select current_setting('test.hid_c')::uuid $$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;

-- Casa A (admin + pareja) y casa C (intruso)
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid_a', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(current_setting('test.hid_a')::uuid), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select set_config('test.food_c', public.save_food(pg_temp.hid_c(), pg_temp.food('Pollo C'), '[]')::text, true);

-- Platos base como postgres (uno por casa)
reset role;
insert into public.dishes (id, household_id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', current_setting('test.hid_a')::uuid, 'Lentejas'),
  ('cccccccc-0000-0000-0000-000000000001', current_setting('test.hid_c')::uuid, 'Lentejas C');
select set_config('test.dish_a', 'aaaaaaaa-0000-0000-0000-000000000001', true);
select set_config('test.dish_c', 'cccccccc-0000-0000-0000-000000000001', true);

-- 1-3. RLS, vista con security_invoker
select ok((select relrowsecurity from pg_class where oid = 'public.stock_items'::regclass), 'RLS en stock_items');
select ok((select relrowsecurity from pg_class where oid = 'public.stock_movements'::regclass), 'RLS en stock_movements');
select ok(
  (select 'security_invoker=true' = any(reloptions) from pg_class where oid = 'public.stock_levels'::regclass),
  'stock_levels es security_invoker'
);

-- 4-5. Nadie escribe directamente
select ok(
  not (has_table_privilege('authenticated', 'public.stock_items', 'insert')
    or has_table_privilege('authenticated', 'public.stock_items', 'update')
    or has_table_privilege('authenticated', 'public.stock_items', 'delete')),
  'authenticated no escribe en stock_items'
);
select ok(
  not (has_table_privilege('authenticated', 'public.stock_movements', 'insert')
    or has_table_privilege('authenticated', 'public.stock_movements', 'update')
    or has_table_privilege('authenticated', 'public.stock_movements', 'delete')),
  'authenticated no escribe en stock_movements'
);

-- 6-10. Alimentos de la pareja: formato de compra por unidad, por múltiplo, y errores
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select set_config('test.atun', public.save_food(pg_temp.hid_a(),
  pg_temp.food('Atún', '{"purchase_unit":"Lata","purchase_step_g":"50"}'),
  '[{"name":"lata","grams":80}]')::text, true);
select set_config('test.pollo', public.save_food(pg_temp.hid_a(),
  pg_temp.food('Pollo', '{"purchase_step_g":"100","open_days":2}'), '[]')::text, true);
select is(
  (select u.name from public.foods f join public.food_units u on u.id = f.purchase_unit_id where f.id = pg_temp.t('atun')),
  'Lata', 'save_food enlaza el formato de compra por nombre'
);
select is(
  (select purchase_step_g from public.foods where id = pg_temp.t('atun')),
  null, 'con unidad de compra el múltiplo se descarta'
);
select is(
  (select purchase_step_g from public.foods where id = pg_temp.t('pollo')), 100.0::numeric,
  'save_food guarda el múltiplo de compra'
);
select throws_ok(
  format($$ select public.save_food(%L, %L, '[]') $$, current_setting('test.hid_a'),
    pg_temp.food('Arroz', '{"purchase_unit":"caja"}')),
  'P0001', 'purchase_unit_missing', 'una unidad de compra que no existe da purchase_unit_missing'
);
select lives_ok(
  format($$ select public.save_food(%L, %L, '[{"name":"lata","grams":80}]') $$, current_setting('test.hid_a'),
    jsonb_set(pg_temp.food('Atún', '{"purchase_unit":"lata"}'), '{id}', to_jsonb(current_setting('test.atun')))),
  'editar el alimento conserva el formato de compra'
);

-- 11-14. La pareja (no admin) añade un alimento y un plato y los ve con su cantidad
select set_config('test.pollo_item', public.add_stock(pg_temp.hid_a(),
  format('{"food_id":"%s","quantity":500,"location":"fridge","kind":"entry"}', current_setting('test.pollo'))::jsonb)::text, true);
select set_config('test.dish_item', public.add_stock(pg_temp.hid_a(),
  format('{"dish_id":"%s","quantity":3,"location":"freezer","kind":"cooked"}', current_setting('test.dish_a'))::jsonb)::text, true);
select is(
  (select quantity from public.stock_levels where id = pg_temp.t('pollo_item')), 500.00::numeric,
  'la pareja ve el alimento con su cantidad'
);
select is(
  (select quantity from public.stock_levels where id = pg_temp.t('dish_item')), 3.00::numeric,
  'la pareja ve el plato en raciones'
);
select is(
  (select user_id from public.stock_movements where item_id = pg_temp.t('pollo_item')),
  '22222222-2222-2222-2222-222222222222'::uuid, 'el movimiento guarda quién lo hizo'
);
select is(
  (select opened_on from public.stock_items where id = pg_temp.t('pollo_item')), null,
  'un envase nuevo está cerrado'
);

-- 15-16. Escritura directa denegada
select throws_ok(
  format($$ insert into public.stock_items (household_id, food_id, location) values (%L, %L, 'fridge') $$,
    current_setting('test.hid_a'), current_setting('test.pollo')),
  '42501', null, 'no se inserta en stock_items a mano'
);
select throws_ok(
  format($$ update public.stock_movements set delta = 1 where item_id = %L $$, current_setting('test.pollo_item')),
  '42501', null, 'los movimientos no se editan'
);

-- 17-22. Aislamiento: el intruso no ve ni toca nada de A
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.stock_levels), 0, 'el intruso no ve el stock de A');
select is((select count(*)::int from public.stock_movements), 0, 'el intruso no ve los movimientos de A');
select throws_ok(
  format($$ select public.add_stock(%L, %L) $$, current_setting('test.hid_a'),
    format('{"food_id":"%s","quantity":1,"location":"fridge","kind":"entry"}', current_setting('test.pollo'))),
  'P0001', 'not_member', 'el intruso no añade stock a A'
);
select throws_ok(
  format($$ select public.move_stock(%L, %L, 'freezer') $$, current_setting('test.hid_a'), current_setting('test.pollo_item')),
  'P0001', 'not_member', 'el intruso no mueve un envase de A (hid de A)'
);
select throws_ok(
  format($$ select public.move_stock(%L, %L, 'freezer') $$, current_setting('test.hid_c'), current_setting('test.pollo_item')),
  'P0001', 'not_found', 'el intruso no mueve un envase de A (hid propio)'
);
select throws_ok(
  format($$ select public.open_stock(%L, %L) $$, current_setting('test.hid_c'), current_setting('test.pollo_item')),
  'P0001', 'not_found', 'el intruso no abre un envase de A'
);
select throws_ok(
  format($$ select public.set_stock_quantity(%L, %L, 0, 'discard') $$, current_setting('test.hid_c'), current_setting('test.pollo_item')),
  'P0001', 'not_found', 'el intruso no ajusta un envase de A'
);
select throws_ok(
  format($$ select public.undo_purchase(%L, %L) $$, current_setting('test.hid_a'), current_setting('test.pollo_item')),
  'P0001', 'not_member', 'el intruso no deshace compras de A'
);
-- add_stock con alimento de otra casa
select throws_ok(
  format($$ select public.add_stock(%L, %L) $$, current_setting('test.hid_c'),
    format('{"food_id":"%s","quantity":1,"location":"fridge","kind":"entry"}', current_setting('test.pollo'))),
  'P0001', 'not_found', 'añadir con el alimento de otra casa da not_found'
);
select throws_ok(
  format($$ select public.add_stock(%L, %L) $$, current_setting('test.hid_c'),
    format('{"dish_id":"%s","quantity":1,"location":"fridge","kind":"cooked"}', current_setting('test.dish_a'))),
  'P0001', 'not_found', 'añadir con el plato de otra casa da not_found'
);

-- 29-38. Validaciones de add_stock
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select throws_ok(
  format($$ select public.add_stock(%L, %L) $$, current_setting('test.hid_a'),
    format('{"food_id":"%s","quantity":0,"location":"fridge","kind":"entry"}', current_setting('test.pollo'))),
  'P0001', 'invalid_stock', 'cantidad 0'
);
select throws_ok(
  format($$ select public.add_stock(%L, %L) $$, current_setting('test.hid_a'),
    format('{"food_id":"%s","quantity":100001,"location":"fridge","kind":"entry"}', current_setting('test.pollo'))),
  'P0001', 'invalid_stock', 'cantidad enorme'
);
select throws_ok(
  format($$ select public.add_stock(%L, %L) $$, current_setting('test.hid_a'),
    format('{"dish_id":"%s","quantity":2.5,"location":"fridge","kind":"cooked"}', current_setting('test.dish_a'))),
  'P0001', 'invalid_stock', 'plato con raciones decimales'
);
select throws_ok(
  format($$ select public.add_stock(%L, %L) $$, current_setting('test.hid_a'),
    format('{"food_id":"%s","quantity":5,"location":"fridge","kind":"purchase","list_week":"2026-11-10"}', current_setting('test.pollo'))),
  'P0001', 'invalid_stock', 'list_week que no es lunes'
);
select throws_ok(
  format($$ select public.add_stock(%L, %L) $$, current_setting('test.hid_a'),
    format('{"food_id":"%s","quantity":5,"location":"fridge","kind":"cooked"}', current_setting('test.pollo'))),
  'P0001', 'invalid_stock', 'un alimento no puede ser cooked'
);
select throws_ok(
  format($$ select public.add_stock(%L, %L) $$, current_setting('test.hid_a'),
    format('{"dish_id":"%s","quantity":2,"location":"fridge","kind":"entry"}', current_setting('test.dish_a'))),
  'P0001', 'invalid_stock', 'un plato solo es cooked'
);
select throws_ok(
  format($$ select public.add_stock(%L, %L) $$, current_setting('test.hid_a'),
    format('{"dish_id":"%s","quantity":2,"location":"fridge","kind":"cooked","opened":true}', current_setting('test.dish_a'))),
  'P0001', 'invalid_stock', 'un plato no se abre'
);
select throws_ok(
  format($$ select public.add_stock(%L, %L) $$, current_setting('test.hid_a'),
    format('{"food_id":"%s","dish_id":"%s","quantity":2,"location":"fridge","kind":"entry"}', current_setting('test.pollo'), current_setting('test.dish_a'))),
  'P0001', 'invalid_stock', 'alimento y plato a la vez'
);
select throws_ok(
  format($$ select public.add_stock(%L, '{"quantity":"abc","location":"fridge","kind":"entry"}') $$, current_setting('test.hid_a')),
  'P0001', 'invalid_stock', 'JSON con cantidad ilegible'
);
select throws_ok(
  format($$ select public.add_stock(%L, '[]') $$, current_setting('test.hid_a')),
  'P0001', 'invalid_stock', 'JSON que no es un objeto'
);

-- 39-43. Mover
select lives_ok(
  format($$ select public.move_stock(%L, %L, 'freezer') $$, current_setting('test.hid_a'), current_setting('test.pollo_item')),
  'mover a otro sitio'
);
select is((select location::text from public.stock_items where id = pg_temp.t('pollo_item')), 'freezer', 'el envase cambia de sitio');
select is(
  (select count(*)::int from public.stock_movements where item_id = pg_temp.t('pollo_item') and kind = 'move'),
  1, 'queda un movimiento move'
);
select public.move_stock(pg_temp.hid_a(), pg_temp.t('pollo_item'), 'freezer');
select is(
  (select count(*)::int from public.stock_movements where item_id = pg_temp.t('pollo_item') and kind = 'move'),
  1, 'mover al mismo sitio no deja movimiento'
);
select public.move_stock(pg_temp.hid_a(), pg_temp.t('pollo_item'), 'fridge');
select is(
  (select count(*)::int from public.stock_movements where item_id = pg_temp.t('pollo_item') and kind = 'move'),
  2, 'ir y volver deja dos movimientos move'
);

-- 44-52. Abrir
select is(public.open_stock(pg_temp.hid_a(), pg_temp.t('pollo_item')), pg_temp.t('pollo_item'),
  'sin unidad de compra se abre el lote entero (mismo id)');
select is((select opened_on from public.stock_items where id = pg_temp.t('pollo_item')), current_date, 'queda abierto hoy');
select is((select quantity from public.stock_levels where id = pg_temp.t('pollo_item')), 500.00::numeric, 'abrir no cambia la cantidad');
select throws_ok(
  format($$ select public.open_stock(%L, %L) $$, current_setting('test.hid_a'), current_setting('test.pollo_item')),
  'P0001', 'invalid_stock', 'un envase abierto no se vuelve a abrir'
);
select throws_ok(
  format($$ select public.open_stock(%L, %L) $$, current_setting('test.hid_a'), current_setting('test.dish_item')),
  'P0001', 'invalid_stock', 'un plato no se abre'
);
select set_config('test.atun_item', public.add_stock(pg_temp.hid_a(),
  format('{"food_id":"%s","quantity":240,"location":"pantry","kind":"entry"}', current_setting('test.atun'))::jsonb)::text, true);
select set_config('test.atun_open', public.open_stock(pg_temp.hid_a(), pg_temp.t('atun_item'))::text, true);
select isnt(pg_temp.t('atun_open'), pg_temp.t('atun_item'), 'con unidad de compra se separa un envase nuevo');
select is((select quantity from public.stock_levels where id = pg_temp.t('atun_open')), 80.00::numeric, 'el envase abierto es de una lata');
select is(
  (select quantity from public.stock_levels where id = pg_temp.t('atun_item')), 160.00::numeric,
  'quedan 160 g cerrados'
);
select is(
  (select opened_on from public.stock_items where id = pg_temp.t('atun_item')), null,
  'el lote original sigue cerrado'
);

-- 53-61. Ajustar y desechar
select lives_ok(
  format($$ select public.set_stock_quantity(%L, %L, 300, 'adjust') $$, current_setting('test.hid_a'), current_setting('test.pollo_item')),
  'ajustar la cantidad'
);
select is(
  (select delta from public.stock_movements where item_id = pg_temp.t('pollo_item') and kind = 'adjust'), -200.00::numeric,
  'el ajuste guarda la diferencia'
);
select public.set_stock_quantity(pg_temp.hid_a(), pg_temp.t('pollo_item'), 300, 'adjust');
select is(
  (select count(*)::int from public.stock_movements where item_id = pg_temp.t('pollo_item') and kind = 'adjust'), 1,
  'ajustar a la misma cantidad no deja movimiento'
);
select throws_ok(
  format($$ select public.set_stock_quantity(%L, %L, 400, 'discard') $$, current_setting('test.hid_a'), current_setting('test.pollo_item')),
  'P0001', 'invalid_stock', 'desechar hacia arriba no vale'
);
select throws_ok(
  format($$ select public.set_stock_quantity(%L, %L, 1, 'move') $$, current_setting('test.hid_a'), current_setting('test.pollo_item')),
  'P0001', 'invalid_stock', 'el motivo solo puede ser adjust, discard o consume'
);
select throws_ok(
  format($$ select public.set_stock_quantity(%L, %L, -5, 'adjust') $$, current_setting('test.hid_a'), current_setting('test.pollo_item')),
  'P0001', 'invalid_stock', 'cantidad negativa'
);
select throws_ok(
  format($$ select public.set_stock_quantity(%L, %L, 2.5, 'adjust') $$, current_setting('test.hid_a'), current_setting('test.dish_item')),
  'P0001', 'invalid_stock', 'un plato se ajusta en raciones enteras'
);
select throws_ok(
  format($$ select public.set_stock_quantity(%L, %L, 400, 'consume') $$, current_setting('test.hid_a'), current_setting('test.pollo_item')),
  'P0001', 'invalid_stock', 'consumir hacia arriba no vale'
);
select lives_ok(
  format($$ select public.set_stock_quantity(%L, %L, 250, 'consume') $$, current_setting('test.hid_a'), current_setting('test.pollo_item')),
  'consumir una parte'
);
select ok(
  exists (
    select 1 from public.stock_movements
    where item_id = pg_temp.t('pollo_item') and kind = 'consume' and delta = -50.00 and plan_date is null and meal is null
  ),
  'el consumo manual guarda la diferencia como consume, sin comida enlazada'
);
select lives_ok(
  format($$ select public.set_stock_quantity(%L, %L, 0, 'discard') $$, current_setting('test.hid_a'), current_setting('test.pollo_item')),
  'desechar todo'
);
select is(
  (select count(*)::int from public.stock_levels where id = pg_temp.t('pollo_item')), 0,
  'un envase a 0 desaparece de stock_levels'
);

-- 62-67. Compras de la lista y deshacer
select set_config('test.buy1', public.add_stock(pg_temp.hid_a(),
  format('{"food_id":"%s","quantity":400,"location":"fridge","kind":"purchase","list_week":"2026-11-09"}', current_setting('test.pollo'))::jsonb)::text, true);
select is(
  (select list_week from public.stock_levels where id = pg_temp.t('buy1')), '2026-11-09'::date,
  'la compra guarda la semana de la lista'
);
select lives_ok(
  format($$ select public.undo_purchase(%L, %L) $$, current_setting('test.hid_a'), current_setting('test.buy1')),
  'deshacer una compra intacta'
);
select is(
  (select count(*)::int from public.stock_items where id = pg_temp.t('buy1')), 0,
  'la compra deshecha desaparece con sus movimientos'
);
select set_config('test.buy2', public.add_stock(pg_temp.hid_a(),
  format('{"food_id":"%s","quantity":400,"location":"fridge","kind":"purchase","list_week":"2026-11-09"}', current_setting('test.pollo'))::jsonb)::text, true);
select public.move_stock(pg_temp.hid_a(), pg_temp.t('buy2'), 'freezer');
select set_config('test.buy_moved', public.add_stock(pg_temp.hid_a(),
  format('{"food_id":"%s","quantity":400,"location":"fridge","kind":"purchase","list_week":"2026-11-09"}', current_setting('test.pollo'))::jsonb)::text, true);
select public.move_stock(pg_temp.hid_a(), pg_temp.t('buy_moved'), 'freezer');
select lives_ok(
  format($$ select public.undo_purchase(%L, %L) $$, current_setting('test.hid_a'), current_setting('test.buy_moved')),
  'una compra solo movida de sitio sí se deshace'
);
select is(
  (select count(*)::int from public.stock_items where id = pg_temp.t('buy_moved')), 0,
  'la compra movida y deshecha desaparece con sus movimientos'
);
select public.set_stock_quantity(pg_temp.hid_a(), pg_temp.t('buy2'), 300, 'consume');
select throws_ok(
  format($$ select public.undo_purchase(%L, %L) $$, current_setting('test.hid_a'), current_setting('test.buy2')),
  'P0001', 'stock_changed', 'una compra movida y gastada no se deshace'
);
select throws_ok(
  format($$ select public.undo_purchase(%L, %L) $$, current_setting('test.hid_a'), current_setting('test.dish_item')),
  'P0001', 'stock_changed', 'lo que no viene de la lista no se deshace'
);
select throws_ok(
  format($$ select public.undo_purchase(%L, %L) $$, current_setting('test.hid_a'), gen_random_uuid()),
  'P0001', 'not_found', 'deshacer un envase que no existe'
);

-- 68-70. El stock agregado y el borrado en cascada
select is(
  (select count(*)::int from public.stock_levels where household_id = pg_temp.hid_a()), 4,
  'quedan 4 envases con cantidad (plato, atún cerrado, atún abierto y la compra movida)'
);
-- 71-81. Envases vacíos, compras abiertas, redondeo y permisos de las funciones
select ok(
  not (has_function_privilege('anon', 'public.add_stock(uuid, jsonb)', 'execute')
    or has_function_privilege('anon', 'public.undo_purchase(uuid, uuid)', 'execute')
    or has_function_privilege('anon', 'public.move_stock(uuid, uuid, public.storage_location)', 'execute')
    or has_function_privilege('anon', 'public.open_stock(uuid, uuid)', 'execute')
    or has_function_privilege('anon', 'public.set_stock_quantity(uuid, uuid, numeric, public.stock_movement_kind)', 'execute')),
  'anon no ejecuta ninguna RPC de stock'
);
select ok(
  not (has_function_privilege('authenticated', 'private.stock_quantity(uuid, uuid)', 'execute')
    or has_function_privilege('authenticated', 'private.locked_stock_item(uuid, uuid)', 'execute')),
  'authenticated no ejecuta los auxiliares privados'
);

select set_config('test.empty_item', public.add_stock(pg_temp.hid_a(),
  format('{"food_id":"%s","quantity":100,"location":"fridge","kind":"entry"}', current_setting('test.pollo'))::jsonb)::text, true);
select public.set_stock_quantity(pg_temp.hid_a(), pg_temp.t('empty_item'), 0, 'discard');
select throws_ok(
  format($$ select public.move_stock(%L, %L, 'freezer') $$, current_setting('test.hid_a'), current_setting('test.empty_item')),
  'P0001', 'invalid_stock', 'un envase vacío no se mueve'
);
select throws_ok(
  format($$ select public.open_stock(%L, %L) $$, current_setting('test.hid_a'), current_setting('test.empty_item')),
  'P0001', 'invalid_stock', 'un envase vacío no se abre'
);
select throws_ok(
  format($$ select public.set_stock_quantity(%L, %L, 50, 'adjust') $$, current_setting('test.hid_a'), current_setting('test.empty_item')),
  'P0001', 'invalid_stock', 'un envase vacío no revive con un ajuste'
);

select throws_ok(
  format($$ select public.add_stock(%L, %L) $$, current_setting('test.hid_a'),
    format('{"food_id":"%s","quantity":5,"location":"fridge","kind":"purchase","list_week":"2026-11-09","opened":true}', current_setting('test.pollo'))),
  'P0001', 'invalid_stock', 'una compra de la lista no llega abierta'
);
select set_config('test.buy3', public.add_stock(pg_temp.hid_a(),
  format('{"food_id":"%s","quantity":400,"location":"fridge","kind":"purchase","list_week":"2026-11-09"}', current_setting('test.pollo'))::jsonb)::text, true);
select public.open_stock(pg_temp.hid_a(), pg_temp.t('buy3'));
select throws_ok(
  format($$ select public.undo_purchase(%L, %L) $$, current_setting('test.hid_a'), current_setting('test.buy3')),
  'P0001', 'stock_changed', 'una compra abierta no se deshace'
);

select set_config('test.round_item', public.add_stock(pg_temp.hid_a(),
  format('{"food_id":"%s","quantity":100.126,"location":"fridge","kind":"entry"}', current_setting('test.pollo'))::jsonb)::text, true);
select is(
  (select quantity from public.stock_levels where id = pg_temp.t('round_item')), 100.13::numeric,
  'add_stock guarda la cantidad redondeada a 2 decimales'
);
select public.set_stock_quantity(pg_temp.hid_a(), pg_temp.t('round_item'), 100.134, 'adjust');
select is(
  (select count(*)::int from public.stock_movements where item_id = pg_temp.t('round_item') and kind = 'adjust'), 0,
  'ajustar a la misma cantidad con más decimales no deja movimiento'
);
select public.set_stock_quantity(pg_temp.hid_a(), pg_temp.t('round_item'), 50.005, 'adjust');
select is(
  (select delta from public.stock_movements where item_id = pg_temp.t('round_item') and kind = 'adjust'), -50.12::numeric,
  'el ajuste guarda la diferencia con la cantidad redondeada'
);
select public.set_stock_quantity(pg_temp.hid_a(), pg_temp.t('round_item'), 50.005, 'adjust');
select is(
  (select count(*)::int from public.stock_movements where item_id = pg_temp.t('round_item') and kind = 'adjust'), 1,
  'repetir el mismo ajuste con 3 decimales no crea otro movimiento'
);

reset role;
select is(
  (select count(*)::int from public.stock_movements where household_id = pg_temp.hid_c()), 0,
  'la casa C no tiene movimientos'
);
delete from public.foods where id = pg_temp.t('pollo');
select is(
  (select count(*)::int from public.stock_items where food_id = pg_temp.t('pollo')), 0,
  'borrar un alimento borra su stock'
);
select is(
  (select count(*)::int from public.stock_movements where item_id = pg_temp.t('pollo_item')), 0,
  'y sus movimientos'
);
delete from public.dishes where id = pg_temp.t('dish_a');
select is(
  (select count(*)::int from public.stock_items where dish_id = pg_temp.t('dish_a')), 0,
  'borrar un plato borra su stock'
);
select is(
  (select count(*)::int from public.stock_items where household_id = pg_temp.hid_a()), 2,
  'solo quedan los envases de atún'
);
select is(
  (select count(*)::int from public.stock_movements where household_id = pg_temp.hid_a() and kind = 'open'), 2,
  'los movimientos open del atún siguen'
);
select is(
  (select sum(delta) from public.stock_movements where household_id = pg_temp.hid_a()), 240.00::numeric,
  'el atún suma 240 g entre sus envases'
);

-- 85-87. Abrir una compra de la lista: el envase separado conserva la semana de la lista
select set_config('test.buy_atun', public.add_stock(pg_temp.hid_a(),
  format('{"food_id":"%s","quantity":240,"location":"pantry","kind":"purchase","list_week":"2026-11-09"}', current_setting('test.atun'))::jsonb)::text, true);
select set_config('test.buy_atun_open', public.open_stock(pg_temp.hid_a(), pg_temp.t('buy_atun'))::text, true);
select is(
  (select list_week from public.stock_levels where id = pg_temp.t('buy_atun_open')), '2026-11-09'::date,
  'el envase separado al abrir una compra conserva la semana de la lista'
);
select is(
  (select list_week from public.stock_levels where id = pg_temp.t('buy_atun')), '2026-11-09'::date,
  'y el original también'
);
select throws_ok(
  format($$ select public.undo_purchase(%L, %L) $$, current_setting('test.hid_a'), current_setting('test.buy_atun_open')),
  'P0001', 'stock_changed', 'el envase abierto de una compra no se deshace'
);

select * from finish();
rollback;
