begin;
create extension if not exists pgtap with schema extensions;
select plan(41);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

create function pg_temp.food(n text) returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110, 'protein_100g', 23,
    'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'butcher', 'default_location', 'fridge',
    'is_pantry_staple', false);
$$;

create function pg_temp.hid_a() returns uuid language sql as $$ select current_setting('test.hid_a')::uuid $$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;

-- Ticket de prueba: week es lunes (26/10/2026); lines se arma en cada llamada.
create function pg_temp.receipt(code text, week text, lines jsonb) returns jsonb language sql as $$
  select jsonb_build_object('code', code, 'purchased_on', '2026-10-24', 'list_week', week, 'lines', lines);
$$;

-- Casa A (admin + pareja) y casa C (intruso)
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid_a', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid_a()), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
select set_config('test.pollo', public.save_food(pg_temp.hid_a(), pg_temp.food('Pollo'), '[]')::text, true);
select set_config('test.atun', public.save_food(pg_temp.hid_a(), pg_temp.food('Atún'), '[]')::text, true);
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select set_config('test.food_c', public.save_food(current_setting('test.hid_c')::uuid, pg_temp.food('Pollo C'), '[]')::text, true);

-- 1-4. RLS activada y nadie escribe directamente
select ok((select relrowsecurity from pg_class where oid = 'public.receipts'::regclass), 'RLS en receipts');
select ok((select relrowsecurity from pg_class where oid = 'public.receipt_aliases'::regclass), 'RLS en receipt_aliases');
select ok(
  not (has_table_privilege('authenticated', 'public.receipts', 'insert')
    or has_table_privilege('authenticated', 'public.receipts', 'update')
    or has_table_privilege('authenticated', 'public.receipts', 'delete')),
  'authenticated no escribe en receipts'
);
select ok(
  not (has_table_privilege('authenticated', 'public.receipt_aliases', 'insert')
    or has_table_privilege('authenticated', 'public.receipt_aliases', 'update')
    or has_table_privilege('authenticated', 'public.receipt_aliases', 'delete')),
  'authenticated no escribe en receipt_aliases'
);

-- 5-8. La pareja importa un ticket: una línea al stock, una ignorada y una saltada
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select set_config('test.rid', public.import_receipt(pg_temp.hid_a(), pg_temp.receipt('T1', '2026-10-26', jsonb_build_array(
  jsonb_build_object('alias', 'pechuga 2 und', 'action', 'stock', 'food_id', current_setting('test.pollo'), 'unit_grams', 450, 'quantity', 450),
  jsonb_build_object('alias', 'higienico doble roll', 'action', 'ignore'),
  jsonb_build_object('alias', 'cosa rara', 'action', 'skip')
)))::text, true);
select is((select count(*)::int from public.receipts), 1, 'se guarda el ticket');
select is((select count(*)::int from public.receipt_aliases), 2, 'se aprenden el alimento y el ignorado (no el saltado)');
select is(
  (select count(*)::int from public.stock_items where food_id = pg_temp.t('pollo') and list_week = '2026-10-26'),
  1, 'la línea entra en el stock con la semana de la lista'
);
select is(
  (select m.delta from public.stock_movements m join public.stock_items i on i.id = m.item_id
   where i.food_id = pg_temp.t('pollo') and m.kind = 'purchase'),
  450.00::numeric, 'entra como compra de 450 g'
);

-- 9-10. El admin (la otra persona de la casa) ve el ticket y las equivalencias
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is((select count(*)::int from public.receipts), 1, 'el otro miembro ve el ticket');
select is((select count(*)::int from public.receipt_aliases), 2, 'el otro miembro ve las equivalencias');

-- 11-13. El intruso no ve nada ni importa en A
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.receipts), 0, 'el intruso no ve los tickets de A');
select is((select count(*)::int from public.receipt_aliases), 0, 'el intruso no ve las equivalencias de A');
select throws_ok(
  format($$ select public.import_receipt(%L, %L) $$, current_setting('test.hid_a'),
    pg_temp.receipt('T9', '2026-10-26', '[]')),
  'P0001', 'not_member', 'el intruso no importa en A'
);

-- 14-18. Errores: duplicado, alimento de otra casa (atómico), semana que no es lunes, alias repetido
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select throws_ok(
  format($$ select public.import_receipt(%L, %L) $$, current_setting('test.hid_a'),
    pg_temp.receipt('T1', '2026-10-26', jsonb_build_array(jsonb_build_object('alias', 'z', 'action', 'skip')))),
  'P0001', 'receipt_already_imported', 'el mismo ticket no se importa dos veces'
);
select throws_ok(
  format($$ select public.import_receipt(%L, %L) $$, current_setting('test.hid_a'),
    pg_temp.receipt('T2', '2026-10-26', jsonb_build_array(
      jsonb_build_object('alias', 'a', 'action', 'stock', 'food_id', current_setting('test.atun'), 'unit_grams', 100, 'quantity', 100),
      jsonb_build_object('alias', 'b', 'action', 'stock', 'food_id', current_setting('test.food_c'), 'unit_grams', 100, 'quantity', 100)))),
  'P0001', 'not_found', 'un alimento de otra casa da not_found'
);
select is((select count(*)::int from public.receipts where code = 'T2'), 0, 'si una línea falla no queda el ticket');
select is(
  (select count(*)::int from public.stock_items where food_id = pg_temp.t('atun')), 0,
  'si una línea falla tampoco queda stock de las anteriores'
);
select throws_ok(
  format($$ select public.import_receipt(%L, %L) $$, current_setting('test.hid_a'),
    pg_temp.receipt('T4', '2026-10-27', jsonb_build_array(jsonb_build_object('alias', 'z', 'action', 'skip')))),
  'P0001', 'invalid_receipt', 'la semana de la lista debe ser un lunes'
);
select throws_ok(
  format($$ select public.import_receipt(%L, %L) $$, current_setting('test.hid_a'),
    pg_temp.receipt('T5', '2026-10-26', jsonb_build_array(
      jsonb_build_object('alias', 'x', 'action', 'ignore'),
      jsonb_build_object('alias', 'x', 'action', 'ignore')))),
  'P0001', 'invalid_receipt', 'un alias repetido en el mismo ticket no vale'
);

-- 19b. lines ausente, null, objeto o vacío: invalid_receipt (antes de escribir nada)
select throws_ok(
  format($$ select public.import_receipt(%L, %L) $$, current_setting('test.hid_a'),
    jsonb_build_object('code', 'L1', 'purchased_on', '2026-10-24', 'list_week', '2026-10-26')),
  'P0001', 'invalid_receipt', 'lines ausente no vale'
);
select throws_ok(
  format($$ select public.import_receipt(%L, %L) $$, current_setting('test.hid_a'),
    jsonb_build_object('code', 'L2', 'purchased_on', '2026-10-24', 'list_week', '2026-10-26', 'lines', null)),
  'P0001', 'invalid_receipt', 'lines null no vale'
);
select throws_ok(
  format($$ select public.import_receipt(%L, %L) $$, current_setting('test.hid_a'),
    pg_temp.receipt('L3', '2026-10-26', '{"alias": "x"}'::jsonb)),
  'P0001', 'invalid_receipt', 'lines como objeto no vale'
);
select throws_ok(
  format($$ select public.import_receipt(%L, %L) $$, current_setting('test.hid_a'),
    pg_temp.receipt('L4', '2026-10-26', '[]'::jsonb)),
  'P0001', 'invalid_receipt', 'un ticket sin líneas no vale'
);
select is((select count(*)::int from public.receipts where code like 'L%'), 0, 'ninguno de esos tickets se guarda');

-- 19c. Cantidad y gramos fuera de rango
select throws_ok(
  format($$ select public.import_receipt(%L, %L) $$, current_setting('test.hid_a'),
    pg_temp.receipt('Q1', '2026-10-26', jsonb_build_array(
      jsonb_build_object('alias', 'q', 'action', 'stock', 'food_id', current_setting('test.atun'), 'quantity', 0)))),
  'P0001', 'invalid_receipt', 'la cantidad debe ser mayor que 0'
);
select throws_ok(
  format($$ select public.import_receipt(%L, %L) $$, current_setting('test.hid_a'),
    pg_temp.receipt('Q2', '2026-10-26', jsonb_build_array(
      jsonb_build_object('alias', 'q', 'action', 'stock', 'food_id', current_setting('test.atun'), 'unit_grams', 50001, 'quantity', 100)))),
  'P0001', 'invalid_receipt', 'los gramos por unidad no pasan de 50000'
);
select ok(
  not has_function_privilege('anon', 'public.import_receipt(uuid, jsonb)', 'execute'),
  'anon no puede ejecutar import_receipt'
);

-- 19d. El mismo alias en la casa C no toca el de A
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select lives_ok(
  format($$ select public.import_receipt(%L, %L) $$, current_setting('test.hid_c'),
    pg_temp.receipt('T1', '2026-10-26', jsonb_build_array(
      jsonb_build_object('alias', 'pechuga 2 und', 'action', 'stock', 'food_id', current_setting('test.food_c'), 'unit_grams', 200, 'quantity', 200)))),
  'la casa C importa su ticket con el mismo alias'
);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select is(
  (select food_id from public.receipt_aliases where alias = 'pechuga 2 und'), pg_temp.t('pollo'),
  'el alias de A sigue con su alimento'
);

-- 19-20. Corregir un «ignorar»: otro ticket con esa línea como alimento actualiza la equivalencia
select lives_ok(
  format($$ select public.import_receipt(%L, %L) $$, current_setting('test.hid_a'),
    pg_temp.receipt('T3', '2026-10-26', jsonb_build_array(
      jsonb_build_object('alias', 'higienico doble roll', 'action', 'stock', 'food_id', current_setting('test.atun'), 'unit_grams', 80, 'quantity', 160)))),
  'se reimporta con otro código'
);
select is(
  (select ignored from public.receipt_aliases where alias = 'higienico doble roll'), false,
  'la línea ya no se ignora'
);

-- 21-22. Deshacer una compra importada, como en la lista
select lives_ok(
  format($$ select public.undo_purchase(%L, %L) $$, current_setting('test.hid_a'),
    (select id from public.stock_items where food_id = pg_temp.t('pollo'))),
  'undo_purchase deshace el envase importado'
);
select is((select count(*)::int from public.stock_items where food_id = pg_temp.t('pollo')), 0, 'el envase ya no está');

-- 22b. «Ignorar» pisa un alias que tenía alimento
select lives_ok(
  format($$ select public.import_receipt(%L, %L) $$, current_setting('test.hid_a'),
    pg_temp.receipt('T6', '2026-10-26', jsonb_build_array(
      jsonb_build_object('alias', 'pechuga 2 und', 'action', 'ignore')))),
  'se reimporta ignorando un alias con alimento'
);
select ok(
  (select ignored and food_id is null and unit_grams is null from public.receipt_aliases where alias = 'pechuga 2 und'),
  'el alias queda ignorado y sin alimento'
);

-- 23-25. Borrar el alimento borra su equivalencia (la línea vuelve a salir como nueva)
reset role;
delete from public.foods where id = current_setting('test.atun')::uuid;
select is((select count(*)::int from public.receipt_aliases where household_id = pg_temp.hid_a() and alias = 'higienico doble roll'), 0, 'borrar el alimento borra su alias');
select is((select count(*)::int from public.receipt_aliases where household_id = pg_temp.hid_a() and alias = 'pechuga 2 und'), 1, 'los demás alias siguen');
select is((select count(*)::int from public.receipts where household_id = pg_temp.hid_a()), 3, 'los tickets importados se conservan');

-- Borrar el hogar con alias y tickets dentro funciona (cascada)
select lives_ok(format($$ delete from public.households where id = %L $$, current_setting('test.hid_a')), 'borrar el hogar con tickets y alias');
select is((select count(*)::int from public.receipts where household_id = pg_temp.hid_a()), 0, 'sus tickets se borran con él');
select is((select count(*)::int from public.receipt_aliases where household_id = pg_temp.hid_a()), 0, 'sus alias se borran con él');

select * from finish();
rollback;
