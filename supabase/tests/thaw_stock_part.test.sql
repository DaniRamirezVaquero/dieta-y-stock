begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.as_service() returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true),
         set_config('role', 'service_role', true);
$$;
create function pg_temp.food(n text, extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110, 'protein_100g', 23,
    'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'butcher', 'default_location', 'fridge',
    'is_pantry_staple', false) || extra;
$$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.qty(item uuid) returns numeric language sql as $$
  select coalesce((select quantity from public.stock_levels where id = item), 0)
$$;
create function pg_temp.add(hid uuid, food uuid, q numeric, loc text, kind text default 'entry', week text default null)
returns uuid language sql as $$
  -- pack_grams null: un solo envase (la fase 35b parte B reparte en paquetes lo que entra cerrado al congelador).
  select public.add_stock(hid, jsonb_strip_nulls(jsonb_build_object('food_id', food, 'quantity', q, 'location', loc,
    'kind', kind, 'list_week', week)) || '{"pack_grams": null}'::jsonb)
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select set_config('test.food_c', public.save_food(pg_temp.t('hid_c'), pg_temp.food('Pollo C'), '[]')::text, true);
select set_config('test.item_c', pg_temp.add(pg_temp.t('hid_c'), pg_temp.t('food_c'), 500, 'freezer')::text, true);
select pg_temp.login('11111111-1111-1111-1111-111111111111');

-- 1-4. thaw_needed y opened_location en save_food
select set_config('test.pollo', public.save_food(pg_temp.t('hid'), pg_temp.food('Pollo'), '[]')::text, true);
select ok((select thaw_needed and opened_location is null from public.foods where id = pg_temp.t('pollo')),
  'alimento nuevo: thaw_needed true y opened_location null');
select set_config('test.pan', public.save_food(pg_temp.t('hid'),
  pg_temp.food('Pan integral', '{"thaw_needed": false, "opened_location": "fridge"}'), '[]')::text, true);
select ok((select not thaw_needed and opened_location = 'fridge' from public.foods where id = pg_temp.t('pan')),
  'thaw_needed false y opened_location se guardan al crear');
select public.save_food(pg_temp.t('hid'), pg_temp.food('Pan integral') || jsonb_build_object('id', pg_temp.t('pan')), '[]');
select ok((select not thaw_needed and opened_location = 'fridge' from public.foods where id = pg_temp.t('pan')),
  'edición sin esas claves: no se tocan');
select public.save_food(pg_temp.t('hid'),
  pg_temp.food('Pan integral', jsonb_build_object('id', pg_temp.t('pan'), 'opened_location', '', 'thaw_needed', '')), '[]');
select ok((select thaw_needed and opened_location is null from public.foods where id = pg_temp.t('pan')),
  'claves vacías: se descongela y opened_location null');

-- 5-8. sync_meal_needs con food_grams
select set_config('test.arroz', public.save_food(pg_temp.t('hid'), pg_temp.food('Arroz'), '[]')::text, true);
select public.sync_meal_needs(pg_temp.t('hid'), '2026-11-17', '2026-11-17', jsonb_build_array(jsonb_build_object(
  'date', '2026-11-17', 'meal', 'lunch', 'food_ids', jsonb_build_array(pg_temp.t('pollo')), 'dish_ids', '[]'::jsonb,
  'diner_ids', '[]'::jsonb, 'food_grams', jsonb_build_object(pg_temp.t('pollo')::text, 300))));
select is((select food_grams from public.meal_needs where household_id = pg_temp.t('hid') and meal = 'lunch'),
  jsonb_build_object(pg_temp.t('pollo')::text, 300.0), 'food_grams guarda los gramos del alimento');
select public.sync_meal_needs(pg_temp.t('hid'), '2026-11-17', '2026-11-17', jsonb_build_array(jsonb_build_object(
  'date', '2026-11-17', 'meal', 'lunch', 'food_ids', jsonb_build_array(pg_temp.t('pollo')), 'dish_ids', '[]'::jsonb,
  'diner_ids', '[]'::jsonb, 'food_grams', jsonb_build_object(pg_temp.t('arroz')::text, 100, pg_temp.t('pollo')::text, 0))));
select is((select food_grams from public.meal_needs where household_id = pg_temp.t('hid') and meal = 'lunch'),
  '{}'::jsonb, 'se descarta el alimento que no está en la comida y el de 0 g');
select public.sync_meal_needs(pg_temp.t('hid'), '2026-11-17', '2026-11-17', jsonb_build_array(jsonb_build_object(
  'date', '2026-11-17', 'meal', 'lunch', 'food_ids', jsonb_build_array(pg_temp.t('pollo')), 'dish_ids', '[]'::jsonb,
  'diner_ids', '[]'::jsonb)));
select is((select food_grams from public.meal_needs where household_id = pg_temp.t('hid') and meal = 'lunch'),
  '{}'::jsonb, 'sin clave food_grams (cliente viejo): vacío');
select throws_ok(
  format($$ select public.sync_meal_needs(%L, '2026-11-17', '2026-11-17', %L::jsonb) $$, pg_temp.t('hid'),
    jsonb_build_array(jsonb_build_object('date', '2026-11-17', 'meal', 'lunch', 'food_ids', '[]'::jsonb,
      'dish_ids', '[]'::jsonb, 'diner_ids', '[]'::jsonb, 'food_grams', '[1]'::jsonb))),
  'P0001', 'invalid_needs', 'food_grams que no es un objeto: invalid_needs');

-- 9-11. move_stock_part parte un envase comprado (con list_week)
select set_config('test.gambas', public.save_food(pg_temp.t('hid'), pg_temp.food('Gambas',
  '{"purchase_unit": "Paquete"}'), '[{"name": "Paquete", "grams": 360}]')::text, true);
select set_config('test.big', pg_temp.add(pg_temp.t('hid'), pg_temp.t('gambas'), 1080, 'freezer', 'purchase', '2026-11-16')::text, true);
select set_config('test.part', public.move_stock_part(pg_temp.t('hid'), pg_temp.t('big'), 360, 'fridge')::text, true);
select isnt(pg_temp.t('part'), pg_temp.t('big'), 'partir devuelve un envase nuevo');
select ok((select s.location = 'fridge' and s.list_week = '2026-11-16' and s.created_at = o.created_at
    and pg_temp.qty(s.id) = 360
  from public.stock_items s, public.stock_items o where s.id = pg_temp.t('part') and o.id = pg_temp.t('big')),
  'el nuevo: 360 en la nevera, con la list_week y la created_at del origen');
select ok((select location = 'freezer' and quantity = 720 from public.stock_levels where id = pg_temp.t('big')),
  'el origen se queda con 720 en el congelador');
select is((select array_agg(m.delta order by m.delta) from public.stock_movements m
  where m.kind = 'move' and m.item_id in (pg_temp.t('big'), pg_temp.t('part'))),
  array[-360, 360]::numeric[], 'dos movimientos move: -360 y +360');
select lives_ok(format('select public.undo_purchase(%L, %L)', pg_temp.t('hid'), pg_temp.t('part')),
  'deshacer la mitad movida');
select lives_ok(format('select public.undo_purchase(%L, %L)', pg_temp.t('hid'), pg_temp.t('big')),
  'deshacer la mitad que quedó');

-- 12. cantidad que cubre el envase: se mueve entero
select set_config('test.small', pg_temp.add(pg_temp.t('hid'), pg_temp.t('gambas'), 720, 'freezer')::text, true);
select is(public.move_stock_part(pg_temp.t('hid'), pg_temp.t('small'), 719.6, 'fridge'), pg_temp.t('small'),
  'cubre el envase (holgura 0,5 g): devuelve el mismo id');
select ok((select location = 'fridge' from public.stock_items where id = pg_temp.t('small'))
  and (select count(*) = 1 and min(delta) = 0 from public.stock_movements where item_id = pg_temp.t('small') and kind = 'move'),
  'el envase entero está en la nevera con un move de 0');

-- 13-15. Rechazos
select throws_ok(format('select public.move_stock_part(%L, %L, 100, %L)', pg_temp.t('hid'), pg_temp.t('small'), 'fridge'),
  'P0001', 'invalid_stock', 'mismo sitio');
select throws_ok(format('select public.move_stock_part(%L, %L, 0, %L)', pg_temp.t('hid'), pg_temp.t('small'), 'pantry'),
  'P0001', 'invalid_stock', 'cantidad 0');
select throws_ok(format('select public.move_stock_part(%L, %L, null, %L)', pg_temp.t('hid'), pg_temp.t('small'), 'pantry'),
  'P0001', 'invalid_stock', 'cantidad nula');
reset role;
insert into public.dishes (id, household_id, name) values ('dddddddd-0000-0000-0000-000000000001', pg_temp.t('hid'), 'Lentejas');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.dish_item', public.add_stock(pg_temp.t('hid'),
  '{"dish_id":"dddddddd-0000-0000-0000-000000000001","quantity":3,"location":"freezer","kind":"cooked"}'::jsonb)::text, true);
select throws_ok(format('select public.move_stock_part(%L, %L, 1, %L)', pg_temp.t('hid'), pg_temp.t('dish_item'), 'fridge'),
  'P0001', 'invalid_stock', 'un plato preparado no se parte');
select throws_ok(format('select public.move_stock_part(%L, %L, 1, %L)', pg_temp.t('hid_c'), pg_temp.t('item_c'), 'fridge'),
  'P0001', 'not_member', 'otra casa: not_member');
select throws_ok(format('select public.move_stock_part(%L, %L, 1, %L)', pg_temp.t('hid'), pg_temp.t('item_c'), 'fridge'),
  'P0001', 'not_found', 'envase de otra casa con el hid propio: not_found');

-- 16-18. private.food_pack (como postgres)
reset role;
insert into public.mercadona_products (id, display_name, packaging, size_format, unit_size, drained_weight, search_name)
values ('12345', 'Gambas peladas', 'Paquete', 'kg', 0.4, 0.36, 'gambas peladas paquete');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.merc', public.save_food(pg_temp.t('hid'), pg_temp.food('Gambas Mercadona',
  '{"mercadona_product_id": "12345"}'), '[]')::text, true);
select set_config('test.merc2', public.save_food(pg_temp.t('hid'), pg_temp.food('Gambas con paso',
  '{"mercadona_product_id": "12345", "purchase_step_g": 100}'), '[]')::text, true);
reset role;
select is(private.food_pack(pg_temp.t('hid'), pg_temp.t('gambas')), '{"grams": 360, "name": "Paquete"}'::jsonb,
  'food_pack: unidad de compra propia');
select is(private.food_pack(pg_temp.t('hid'), pg_temp.t('merc')), '{"grams": 360.0, "name": "paquete"}'::jsonb,
  'food_pack: producto de Mercadona sin unidad');
select is(private.food_pack(pg_temp.t('hid'), pg_temp.t('merc2')), null, 'food_pack: con paso de compra y producto, null');

-- 19-21. claim_due_notifications la víspera (2026-11-16) a las 21:00 para la comida del 17
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.pan2', public.save_food(pg_temp.t('hid'), pg_temp.food('Pan tostado', '{"thaw_needed": false}'), '[]')::text, true);
select set_config('test.camaron', public.save_food(pg_temp.t('hid'), pg_temp.food('Gambas peladas',
  '{"purchase_unit": "Paquete"}'), '[{"name": "Paquete", "grams": 360}]')::text, true);
select set_config('test.camaron2', public.save_food(pg_temp.t('hid'), pg_temp.food('Merluza',
  '{"purchase_unit": "Paquete"}'), '[{"name": "Paquete", "grams": 400}]')::text, true);
select pg_temp.add(pg_temp.t('hid'), pg_temp.t('pan2'), 400, 'freezer');
select pg_temp.add(pg_temp.t('hid'), pg_temp.t('camaron'), 720, 'freezer');
select pg_temp.add(pg_temp.t('hid'), pg_temp.t('camaron2'), 400, 'freezer');
reset role;
insert into public.push_subscriptions (household_id, user_id, endpoint, p256dh, auth)
values (pg_temp.t('hid'), '11111111-1111-1111-1111-111111111111', 'https://push.test/admin', repeat('p', 40), repeat('a', 20));
delete from public.meal_needs where household_id = pg_temp.t('hid');
insert into public.meal_needs (household_id, need_date, meal, food_ids, dish_ids, diner_ids, food_grams)
values (pg_temp.t('hid'), '2026-11-17', 'lunch',
  array[pg_temp.t('pan2'), pg_temp.t('camaron'), pg_temp.t('camaron2')], array['dddddddd-0000-0000-0000-000000000001'::uuid],
  array['11111111-1111-1111-1111-111111111111'::uuid],
  jsonb_build_object(pg_temp.t('camaron')::text, 300, pg_temp.t('pan2')::text, 80));
select pg_temp.as_service();
select set_config('test.res', public.claim_due_notifications(('2026-11-16 21:00'::timestamp) at time zone 'Europe/Madrid')::text, true);
select is((select array_agg(i->>'name' order by i->>'name') from jsonb_array_elements(current_setting('test.res')::jsonb->0->'items') i
  where i->>'type' = 'food'), array['Gambas peladas', 'Merluza'], 'el pan con thaw_needed false no avisa');
select ok((select (i->>'grams')::numeric = 300 and (i->>'pack_grams')::numeric = 360 and i->>'pack_name' = 'Paquete'
  from jsonb_array_elements(current_setting('test.res')::jsonb->0->'items') i where i->>'name' = 'Gambas peladas'),
  'el item lleva grams, pack_grams y pack_name');
select ok((select i->'grams' = 'null'::jsonb and (i->>'pack_grams')::numeric = 400
  from jsonb_array_elements(current_setting('test.res')::jsonb->0->'items') i where i->>'name' = 'Merluza'),
  'sin food_grams el item lleva grams null');
select ok((select (i->>'quantity')::numeric = 3 and not (i ? 'grams')
  from jsonb_array_elements(current_setting('test.res')::jsonb->0->'items') i where i->>'type' = 'dish'),
  'el plato del congelador sigue igual');

-- Permisos
reset role;
select ok(not has_function_privilege('anon', 'public.move_stock_part(uuid, uuid, numeric, public.storage_location)', 'execute')
  and has_function_privilege('authenticated', 'public.move_stock_part(uuid, uuid, numeric, public.storage_location)', 'execute'),
  'move_stock_part: authenticated sí, anon no');
select ok(not has_function_privilege('authenticated', 'private.food_pack(uuid, uuid)', 'execute'),
  'private.food_pack: authenticated no');

select * from finish();
rollback;
