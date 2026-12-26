begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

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
create function pg_temp.add(hid uuid, food uuid, q numeric, loc text) returns uuid language sql as $$
  select public.add_stock(hid, format('{"food_id":"%s","quantity":%s,"location":"%s","kind":"entry"}', food, q, loc)::jsonb)
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select set_config('test.food_c', public.save_food(pg_temp.t('hid_c'), pg_temp.food('Pollo C'), '[]')::text, true);
select pg_temp.login('11111111-1111-1111-1111-111111111111');

-- 1-4. open_days en save_food: se guarda, no se toca si falta la clave, se borra si va vacío, se valida
select set_config('test.pollo', public.save_food(pg_temp.t('hid'), pg_temp.food('Pollo', '{"open_days": 4}'), '[]')::text, true);
select is((select open_days from public.foods where id = pg_temp.t('pollo')), 4::smallint, 'open_days se guarda al crear');
select public.save_food(pg_temp.t('hid'), pg_temp.food('Pollo') || jsonb_build_object('id', pg_temp.t('pollo')), '[]');
select is((select open_days from public.foods where id = pg_temp.t('pollo')), 4::smallint, 'clave ausente: no se toca');
select public.save_food(pg_temp.t('hid'), pg_temp.food('Pollo', jsonb_build_object('id', pg_temp.t('pollo'), 'open_days', '')), '[]');
select is((select open_days from public.foods where id = pg_temp.t('pollo')), null, 'clave vacía: no caduca al abrirse');
select throws_ok(
  format('select public.save_food(%L, %L, %L)', pg_temp.t('hid'), pg_temp.food('Malo', '{"open_days": 400}'), '[]'),
  '23514', null, 'open_days fuera de 1-365 falla');

-- Stock: un envase abierto de 200 g y uno cerrado de 500 g
select set_config('test.closed', pg_temp.add(pg_temp.t('hid'), pg_temp.t('pollo'), 500, 'fridge')::text, true);
select set_config('test.open', pg_temp.add(pg_temp.t('hid'), pg_temp.t('pollo'), 200, 'fridge')::text, true);
select public.open_stock(pg_temp.t('hid'), pg_temp.t('open'));

-- 5-8. use_food_stock: gasta primero el abierto y devuelve lo que salió
select is(public.use_food_stock(pg_temp.t('hid'), pg_temp.t('pollo'), 300), 300::numeric, 'devuelve lo gastado');
select is(pg_temp.qty(pg_temp.t('open')), 0::numeric, 'el abierto se gasta primero');
select is(pg_temp.qty(pg_temp.t('closed')) + pg_temp.qty((select id from public.stock_items
  where food_id = pg_temp.t('pollo') and id not in (pg_temp.t('open'), pg_temp.t('closed')) limit 1)), 400::numeric,
  'el resto sale del cerrado: quedan 400 g entre el cerrado y el que se abrió');
select is(public.use_food_stock(pg_temp.t('hid'), pg_temp.t('pollo'), 1000), 400::numeric,
  'si no hay tanto devuelve lo que había');
select is(public.use_food_stock(pg_temp.t('hid'), pg_temp.t('pollo'), 50), 0::numeric, 'sin stock devuelve 0');

-- 9-13. Rechazos
select set_config('test.verdura', public.save_food(pg_temp.t('hid'), pg_temp.food('Calabacín', '{"stock_mode":"presence"}'), '[]')::text, true);
select throws_ok(format('select public.use_food_stock(%L, %L, 10)', pg_temp.t('hid'), pg_temp.t('verdura')),
  'P0001', 'invalid_stock', 'un alimento «a ojo» (presence) no se gasta');
select throws_ok(format('select public.use_food_stock(%L, %L, 0)', pg_temp.t('hid'), pg_temp.t('pollo')),
  'P0001', 'invalid_stock', 'cantidad 0 no vale');
select throws_ok(format('select public.use_food_stock(%L, %L, null)', pg_temp.t('hid'), pg_temp.t('pollo')),
  'P0001', 'invalid_stock', 'cantidad nula no vale');
select throws_ok(format('select public.use_food_stock(%L, %L, 10)', pg_temp.t('hid'), pg_temp.t('food_c')),
  'P0001', 'invalid_stock', 'un alimento de otra casa no existe aquí');
select throws_ok(format('select public.use_food_stock(%L, %L, 10)', pg_temp.t('hid_c'), pg_temp.t('food_c')),
  'P0001', 'not_member', 'no se gasta en otra casa');

-- 14-17. close_stock
select set_config('test.abierto2', pg_temp.add(pg_temp.t('hid'), pg_temp.t('pollo'), 300, 'fridge')::text, true);
select public.open_stock(pg_temp.t('hid'), pg_temp.t('abierto2'));
select lives_ok(format('select public.close_stock(%L, %L)', pg_temp.t('hid'), pg_temp.t('abierto2')), 'cierra un envase abierto');
select is((select opened_on from public.stock_items where id = pg_temp.t('abierto2')), null, 'queda cerrado y con su cantidad');
select throws_ok(format('select public.close_stock(%L, %L)', pg_temp.t('hid'), pg_temp.t('abierto2')),
  'P0001', 'not_found', 'un envase cerrado no se «cierra»');
select throws_ok(format('select public.close_stock(%L, %L)', pg_temp.t('hid_c'), pg_temp.t('abierto2')),
  'P0001', 'not_member', 'no cierra envases de otra casa');

-- set_stock_opened_on: corrige la fecha de un envase abierto
select throws_ok(format('select public.set_stock_opened_on(%L, %L, current_date)', pg_temp.t('hid'), pg_temp.t('abierto2')),
  'P0001', 'not_found', 'un envase cerrado no tiene fecha que corregir');
select public.open_stock(pg_temp.t('hid'), pg_temp.t('abierto2'));
select lives_ok(format('select public.set_stock_opened_on(%L, %L, current_date - 2)', pg_temp.t('hid'), pg_temp.t('abierto2')),
  'corrige los días abierto');
select is((select opened_on from public.stock_items where id = pg_temp.t('abierto2')), current_date - 2, 'queda la fecha nueva');
select throws_ok(format('select public.set_stock_opened_on(%L, %L, current_date + 2)', pg_temp.t('hid'), pg_temp.t('abierto2')),
  'P0001', 'invalid_stock', 'no se abre en el futuro');
select throws_ok(format('select public.set_stock_opened_on(%L, %L, current_date)', pg_temp.t('hid_c'), pg_temp.t('abierto2')),
  'P0001', 'not_member', 'no corrige envases de otra casa');
select ok(not has_function_privilege('anon', 'public.set_stock_opened_on(uuid, uuid, date)', 'execute')
  and has_function_privilege('authenticated', 'public.set_stock_opened_on(uuid, uuid, date)', 'execute'),
  'set_stock_opened_on: authenticated sí, anon no');

-- claim_due_notifications: el abierto solo avisa si el alimento tiene open_days
select set_config('test.salsa', public.save_food(pg_temp.t('hid'), pg_temp.food('Aceitunas'), '[]')::text, true);
select set_config('test.salsa_item', pg_temp.add(pg_temp.t('hid'), pg_temp.t('salsa'), 300, 'pantry')::text, true);
select public.open_stock(pg_temp.t('hid'), pg_temp.t('salsa_item'));
select set_config('test.tomate', public.save_food(pg_temp.t('hid'), pg_temp.food('Tomate frito', '{"open_days": 5}'), '[]')::text, true);
select set_config('test.tomate_item', pg_temp.add(pg_temp.t('hid'), pg_temp.t('tomate'), 400, 'fridge')::text, true);
select public.open_stock(pg_temp.t('hid'), pg_temp.t('tomate_item'));
reset role;
insert into public.push_subscriptions (household_id, user_id, endpoint, p256dh, auth)
values (pg_temp.t('hid'), '11111111-1111-1111-1111-111111111111', 'https://push.test/admin', repeat('p', 40), repeat('a', 20));
insert into public.meal_needs (household_id, need_date, meal, food_ids, dish_ids, diner_ids)
values (pg_temp.t('hid'), '2026-11-16', 'lunch', array[pg_temp.t('salsa'), pg_temp.t('tomate')], '{}',
  array['11111111-1111-1111-1111-111111111111'::uuid]);
select pg_temp.as_service();
select set_config('test.res', public.claim_due_notifications(('2026-11-16 14:00'::timestamp) at time zone 'Europe/Madrid')::text, true);
select is(jsonb_array_length(current_setting('test.res')::jsonb), 1, 'hay un aviso de cocinar');
select is((select array_agg(i->>'name') from jsonb_array_elements(current_setting('test.res')::jsonb->0->'items') i),
  array['Tomate frito'], 'solo el abierto con open_days; el de despensa sin open_days no avisa');
select is((current_setting('test.res')::jsonb->0->'items'->0->>'open_days')::int, 5, 'el item lleva open_days');

-- 22-24. Permisos
reset role;
select ok(not has_function_privilege('anon', 'public.use_food_stock(uuid, uuid, numeric)', 'execute')
  and has_function_privilege('authenticated', 'public.use_food_stock(uuid, uuid, numeric)', 'execute'),
  'use_food_stock: authenticated sí, anon no');
select ok(not has_function_privilege('anon', 'public.close_stock(uuid, uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.close_stock(uuid, uuid)', 'execute'),
  'close_stock: authenticated sí, anon no');
select ok(has_function_privilege('service_role', 'public.claim_due_notifications(timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'public.claim_due_notifications(timestamptz)', 'execute'),
  'claim_due_notifications: solo el servicio');

select * from finish();
rollback;
