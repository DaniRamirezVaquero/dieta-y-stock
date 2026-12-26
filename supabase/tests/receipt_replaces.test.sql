begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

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

-- Casa A: lo marcado a mano en la lista (fuera de transacción tendría otra hora que cualquier ticket).
create function pg_temp.mark(food text, grams numeric) returns uuid language sql as $$
  select public.add_stock(pg_temp.hid_a(), jsonb_build_object('food_id', pg_temp.t(food), 'quantity', grams,
    'location', 'fridge', 'kind', 'purchase', 'list_week', '2026-10-26'));
$$;
create function pg_temp.total(food text) returns numeric language sql as $$
  select coalesce(sum(m.delta), 0) from public.stock_movements m
  join public.stock_items s on s.id = m.item_id where s.food_id = pg_temp.t(food);
$$;
create function pg_temp.line(alias text, food text, grams numeric, replaces uuid) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('alias', alias, 'action', 'stock', 'food_id', pg_temp.t(food),
    'quantity', grams, 'replaces', jsonb_build_array(replaces)));
$$;

select pg_temp.login('22222222-2222-2222-2222-222222222222');
select set_config('test.marked', pg_temp.mark('pollo', 500)::text, true);
select public.move_stock(pg_temp.hid_a(), pg_temp.t('marked'), 'freezer');
reset role;
update public.stock_items set created_at = now() - interval '1 hour';
select pg_temp.login('22222222-2222-2222-2222-222222222222');

select lives_ok(
  $$ select public.import_receipt(pg_temp.hid_a(), pg_temp.receipt('R1', '2026-10-26', pg_temp.line('pollo', 'pollo', 600, pg_temp.t('marked')))) $$,
  'importa sustituyendo lo marcado');
select is(pg_temp.total('pollo'), 600::numeric, 'manda el ticket: no se suman');
select is((select location::text from public.stock_items where food_id = pg_temp.t('pollo')), 'freezer',
  'va donde se había guardado lo marcado');

-- Lo ya gastado de lo marcado no se devuelve: solo entra la diferencia.
select set_config('test.used', pg_temp.mark('atun', 500)::text, true);
select public.set_stock_quantity(pg_temp.hid_a(), pg_temp.t('used'), 300, 'consume');
reset role;
update public.stock_items set created_at = now() - interval '1 hour' where id = pg_temp.t('used');
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.import_receipt(pg_temp.hid_a(), pg_temp.receipt('R2', '2026-10-26', pg_temp.line('atun', 'atun', 600, pg_temp.t('used'))));
select is(pg_temp.total('atun'), 400::numeric, '300 que quedan y 100 de diferencia');

-- Un envase de otro ticket no se sustituye aunque se pida.
select public.import_receipt(pg_temp.hid_a(), pg_temp.receipt('R3', '2026-10-26',
  pg_temp.line('pollo', 'pollo', 100, (select id from public.stock_items where food_id = pg_temp.t('pollo') limit 1))));
select is(pg_temp.total('pollo'), 700::numeric, 'lo de un ticket anterior se conserva');

select throws_ok(
  $$ select public.import_receipt(pg_temp.hid_a(), pg_temp.receipt('R4', '2026-10-26', jsonb_build_array(
    jsonb_build_object('alias', 'x', 'action', 'stock', 'food_id', pg_temp.t('pollo'), 'quantity', 1, 'replaces', 'no')))) $$,
  'P0001', 'invalid_receipt', 'replaces mal formado');

-- repack_purchase: todo o nada.
select set_config('test.pack', pg_temp.mark('atun', 600)::text, true);
select lives_ok(
  $$ select public.repack_purchase(pg_temp.hid_a(), pg_temp.t('pack'), jsonb_build_object('food_id', pg_temp.t('atun'),
    'quantity', 600, 'location', 'freezer', 'kind', 'purchase', 'list_week', '2026-10-26',
    'packs', jsonb_build_array(jsonb_build_object('grams', 300, 'cut', 'a'), jsonb_build_object('grams', 300, 'cut', 'b')))) $$,
  'reparte en paquetes');
select is(pg_temp.total('atun'), 1000::numeric, 'sin duplicar');
select throws_ok(
  $$ select public.repack_purchase(pg_temp.hid_a(), pg_temp.t('pack'), jsonb_build_object('food_id', pg_temp.t('atun'),
    'quantity', 600, 'location', 'freezer', 'kind', 'purchase', 'list_week', '2026-10-26',
    'packs', jsonb_build_array(jsonb_build_object('grams', 600, 'cut', 'c')))) $$);
select is(pg_temp.total('atun'), 1000::numeric, 'reintentar no mete los paquetes otra vez');

-- Dos líneas del mismo alimento: lo gastado de lo marcado se descuenta entre las dos.
select set_config('test.two', pg_temp.mark('atun', 1000)::text, true);
select public.set_stock_quantity(pg_temp.hid_a(), pg_temp.t('two'), 200, 'consume');
reset role;
update public.stock_items set created_at = now() - interval '2 hours' where id = pg_temp.t('two');
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.import_receipt(pg_temp.hid_a(), pg_temp.receipt('R5', '2026-10-26',
  pg_temp.line('atun a', 'atun', 500, pg_temp.t('two'))
  || jsonb_build_array(jsonb_build_object('alias', 'atun b', 'action', 'stock', 'food_id', pg_temp.t('atun'), 'quantity', 500))));
select is(pg_temp.total('atun'), 1200::numeric, 'de 1000 marcados y comprados en dos líneas no entra nada más');

-- Cosas de casa: se recuerda el alias, pero no entra ningún envase.
reset role;
insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g,
  default_store, default_location, keeping, stock_mode, is_household)
values (pg_temp.hid_a(), 'Papel higiénico', 'other', 0, 0, 0, 0, 'mercadona', 'pantry', 'keeps', 'presence', true);
select set_config('test.papel', (select id::text from public.foods where name = 'Papel higiénico'), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.import_receipt(pg_temp.hid_a(), pg_temp.receipt('R6', '2026-10-26',
  jsonb_build_array(jsonb_build_object('alias', 'papel', 'action', 'stock', 'food_id', pg_temp.t('papel'), 'quantity', 2))));
select is((select count(*)::int from public.stock_items where food_id = pg_temp.t('papel')), 0, 'lo de casa no mete envases');
select is((select food_id from public.receipt_aliases where alias = 'papel'), pg_temp.t('papel'), 'y el alias queda aprendido');

select * from finish();
rollback;
