begin;
create extension if not exists pgtap with schema extensions;
select plan(90);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.as_service() returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true),
         set_config('role', 'service_role', true);
$$;

create function pg_temp.food(n text) returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110, 'protein_100g', 23,
    'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'butcher', 'default_location', 'fridge',
    'is_pantry_staple', false);
$$;
create function pg_temp.hid_a() returns uuid language sql as $$ select current_setting('test.hid_a')::uuid $$;
create function pg_temp.hid_c() returns uuid language sql as $$ select current_setting('test.hid_c')::uuid $$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;

-- Suscripción de prueba: el endpoint identifica al móvil.
create function pg_temp.sub(endpoint text) returns jsonb language sql as $$
  select jsonb_build_object('endpoint', endpoint, 'p256dh', repeat('p', 40), 'auth', repeat('a', 20));
$$;

-- Reclama a una hora local de Madrid (la hora del test, no la del reloj).
create function pg_temp.claim(local_ts text) returns jsonb language sql as $$
  select public.claim_due_notifications((local_ts::timestamp) at time zone 'Europe/Madrid');
$$;
-- El aviso de una persona y tipo dentro del resultado (null si no hay).
create function pg_temp.entry(res jsonb, uid uuid, k text) returns jsonb language sql as $$
  select e from jsonb_array_elements(res) e where e->>'user_id' = uid::text and e->>'kind' = k limit 1;
$$;
create function pg_temp.names(e jsonb) returns text[] language sql as $$
  select coalesce(array_agg(i->>'name' order by i->>'name'), '{}') from jsonb_array_elements(e->'items') i;
$$;

-- Casa A (admin + pareja) y casa C (intruso)
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid_a', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid_a()), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select set_config('test.food_c', public.save_food(pg_temp.hid_c(), pg_temp.food('Pollo C'), '[]')::text, true);
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.pollo', public.save_food(pg_temp.hid_a(), pg_temp.food('Pollo'), '[]')::text, true);
select set_config('test.tomate', public.save_food(pg_temp.hid_a(), pg_temp.food('Tomate frito') || '{"open_days":4}'::jsonb, '[]')::text, true);

reset role;
insert into public.dishes (id, household_id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', pg_temp.hid_a(), 'Lentejas');
select set_config('test.lentejas', 'aaaaaaaa-0000-0000-0000-000000000001', true);

-- Stock: pollo y lentejas en el congelador, tomate frito abierto en la nevera; pollo C en el congelador de C.
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.pollo_item', public.add_stock(pg_temp.hid_a(),
  format('{"food_id":"%s","quantity":500,"location":"freezer","kind":"entry"}', pg_temp.t('pollo'))::jsonb)::text, true);
select set_config('test.lentejas_item', public.add_stock(pg_temp.hid_a(),
  format('{"dish_id":"%s","quantity":3,"location":"freezer","kind":"cooked"}', pg_temp.t('lentejas'))::jsonb)::text, true);
select set_config('test.tomate_item', public.add_stock(pg_temp.hid_a(),
  format('{"food_id":"%s","quantity":400,"location":"fridge","kind":"entry"}', pg_temp.t('tomate'))::jsonb)::text, true);
select public.open_stock(pg_temp.hid_a(), pg_temp.t('tomate_item'));
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select public.add_stock(pg_temp.hid_c(),
  format('{"food_id":"%s","quantity":500,"location":"freezer","kind":"entry"}', pg_temp.t('food_c'))::jsonb);

-- 1-3. RLS activada y nadie escribe directamente donde no toca
reset role;
select ok(
  (select bool_and(relrowsecurity) from pg_class where oid in ('public.meal_times'::regclass,
    'public.notification_settings'::regclass, 'public.push_subscriptions'::regclass,
    'public.meal_needs'::regclass, 'public.notification_log'::regclass)),
  'RLS en las 5 tablas de avisos'
);
select ok(
  not (has_table_privilege('authenticated', 'public.push_subscriptions', 'insert')
    or has_table_privilege('authenticated', 'public.push_subscriptions', 'update')),
  'authenticated no inserta ni actualiza suscripciones directamente'
);
select ok(
  not (has_table_privilege('authenticated', 'public.meal_needs', 'insert')
    or has_table_privilege('authenticated', 'public.meal_needs', 'update')
    or has_table_privilege('authenticated', 'public.meal_needs', 'delete')
    or has_table_privilege('authenticated', 'public.notification_log', 'select')
    or has_table_privilege('authenticated', 'public.notification_log', 'insert')),
  'authenticated no escribe en meal_needs ni toca notification_log'
);

-- 4-6. Las funciones de servidor no las ejecuta authenticated ni anon
select ok(not has_function_privilege('authenticated', 'public.claim_due_notifications(timestamptz)', 'execute')
  and not has_function_privilege('anon', 'public.claim_due_notifications(timestamptz)', 'execute'),
  'nadie salvo el servicio ejecuta claim_due_notifications');
select ok(not has_function_privilege('authenticated', 'public.record_notification_result(bigint,int,int,uuid[])', 'execute'),
  'authenticated no ejecuta record_notification_result');
select ok(not has_function_privilege('authenticated', 'private.invoke_send_notifications()', 'execute'),
  'authenticated no ejecuta invoke_send_notifications');

-- 7-12. Horario de comidas
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select lives_ok(
  format($$ insert into public.meal_times (household_id, user_id, day_kind, meal, at) values
    (%L, '11111111-1111-1111-1111-111111111111', 'workday', 'lunch', '14:00'),
    (%L, '11111111-1111-1111-1111-111111111111', 'weekend', 'lunch', '15:00') $$, current_setting('test.hid_a'), current_setting('test.hid_a')),
  'cada persona guarda su horario'
);
select lives_ok(
  format($$ insert into public.meal_times (household_id, user_id, day_kind, meal, at) values
    (%L, '22222222-2222-2222-2222-222222222222', 'workday', 'dinner', '22:00') $$, current_setting('test.hid_a')),
  'el admin guarda el horario de la pareja (can_edit_person)'
);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select is((select count(*)::int from public.meal_times), 3, 'la pareja ve el horario de la casa');
select throws_ok(
  format($$ insert into public.meal_times (household_id, user_id, day_kind, meal, at) values
    (%L, '11111111-1111-1111-1111-111111111111', 'workday', 'breakfast', '07:00') $$, current_setting('test.hid_a')),
  '42501', null, 'la pareja no guarda el horario del admin'
);
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.meal_times), 0, 'el intruso no ve el horario de A');
select throws_ok(
  format($$ insert into public.meal_times (household_id, user_id, day_kind, meal, at) values
    (%L, '33333333-3333-3333-3333-333333333333', 'workday', 'lunch', '14:00') $$, current_setting('test.hid_a')),
  '42501', null, 'el intruso no escribe horario en A'
);

-- 13-20. Preferencias de avisos: solo la propia persona
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok(
  format($$ insert into public.notification_settings (household_id, user_id, thaw_enabled, cooking_lead_min)
    values (%L, '22222222-2222-2222-2222-222222222222', true, 45) $$, current_setting('test.hid_a')),
  'cada persona crea sus preferencias'
);
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(
  format($$ insert into public.notification_settings (household_id, user_id) values (%L, '11111111-1111-1111-1111-111111111111'),
    (%L, '33333333-3333-3333-3333-333333333333') $$, current_setting('test.hid_a'), current_setting('test.hid_a')),
  '42501', null, 'no se crean las preferencias de otra persona'
);
update public.notification_settings set thaw_enabled = false where user_id = '22222222-2222-2222-2222-222222222222';
reset role;
select is((select thaw_enabled from public.notification_settings where user_id = '22222222-2222-2222-2222-222222222222'), true,
  'el admin no edita las preferencias de la pareja');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is((select count(*)::int from public.notification_settings), 1, 'los miembros ven las preferencias de la casa');
select throws_ok(
  format($$ insert into public.notification_settings (household_id, user_id, time_zone)
    values (%L, '11111111-1111-1111-1111-111111111111', 'Mars/Olympus') $$, current_setting('test.hid_a')),
  null, null, 'rechaza una zona horaria que no existe'
);
select throws_ok(
  format($$ insert into public.notification_settings (household_id, user_id, cooking_lead_min)
    values (%L, '11111111-1111-1111-1111-111111111111', 200) $$, current_setting('test.hid_a')),
  '23514', null, 'rechaza minutos fuera de rango'
);
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.notification_settings), 0, 'el intruso no ve las preferencias de A');
select throws_ok(
  format($$ insert into public.notification_settings (household_id, user_id)
    values (%L, '33333333-3333-3333-3333-333333333333') $$, current_setting('test.hid_a')),
  '42501', null, 'el intruso no crea preferencias en A'
);

-- 21-27. Suscripciones: solo por RPC y de cada persona
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.sub_admin', public.save_push_subscription(pg_temp.hid_a(), pg_temp.sub('https://push.test/admin'))::text, true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select set_config('test.sub_pareja', public.save_push_subscription(pg_temp.hid_a(), pg_temp.sub('https://push.test/pareja'))::text, true);
select is((select count(*)::int from public.push_subscriptions), 1, 'cada persona solo ve su suscripción');
select throws_ok(
  format($$ select public.save_push_subscription(%L, %L) $$, current_setting('test.hid_a'), pg_temp.sub('http://push.test/x')),
  'P0001', 'invalid_subscription', 'rechaza un endpoint que no es https'
);
select throws_ok(
  format($$ select public.save_push_subscription(%L, %L) $$, current_setting('test.hid_a'), '{"endpoint":"https://x.test/a"}'::jsonb),
  'P0001', 'invalid_subscription', 'rechaza una suscripción sin claves'
);
-- La pareja guarda el endpoint del admin (un móvil que cambia de cuenta): pasa a ella y el admin lo pierde.
select public.save_push_subscription(pg_temp.hid_a(), pg_temp.sub('https://push.test/admin'));
select is(
  (select count(*)::int from public.push_subscriptions where endpoint = 'https://push.test/admin'), 1,
  'el endpoint pasa a la nueva cuenta'
);
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is((select count(*)::int from public.push_subscriptions), 0, 'la cuenta anterior ya no lo tiene');
select set_config('test.sub_admin', public.save_push_subscription(pg_temp.hid_a(), pg_temp.sub('https://push.test/admin'))::text, true);
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok(
  format($$ select public.save_push_subscription(%L, %L) $$, current_setting('test.hid_a'), pg_temp.sub('https://push.test/intruso')),
  '42501', 'not_member', 'el intruso no se suscribe a la casa A'
);

-- 28-33. sync_meal_needs
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select lives_ok(
  format($$ select public.sync_meal_needs(%L, current_date, current_date + 7, %L) $$, current_setting('test.hid_a'),
    jsonb_build_array(
      jsonb_build_object('date', current_date + 1, 'meal', 'lunch', 'food_ids', jsonb_build_array(pg_temp.t('pollo')),
        'dish_ids', '[]'::jsonb, 'diner_ids', jsonb_build_array('11111111-1111-1111-1111-111111111111', '33333333-3333-3333-3333-333333333333')),
      jsonb_build_object('date', current_date + 2, 'meal', 'dinner', 'food_ids', '[]'::jsonb,
        'dish_ids', jsonb_build_array(pg_temp.t('lentejas')), 'diner_ids', jsonb_build_array('22222222-2222-2222-2222-222222222222')))),
  'sincroniza las necesidades'
);
select is((select count(*)::int from public.meal_needs), 2, 'quedan las dos necesidades');
select is(
  (select diner_ids from public.meal_needs where need_date = current_date + 1 and meal = 'lunch'),
  array['11111111-1111-1111-1111-111111111111'::uuid], 'descarta comensales que no son de la casa'
);
select lives_ok(
  format($$ select public.sync_meal_needs(%L, current_date, current_date + 7, %L) $$, current_setting('test.hid_a'),
    jsonb_build_array(jsonb_build_object('date', current_date + 3, 'meal', 'lunch', 'food_ids', '[]'::jsonb,
      'dish_ids', '[]'::jsonb, 'diner_ids', '[]'::jsonb))),
  'volver a sincronizar reemplaza el rango'
);
select is((select count(*)::int from public.meal_needs), 1, 'solo queda la última sincronización');
select throws_ok(
  format($$ select public.sync_meal_needs(%L, current_date, current_date + 7, %L) $$, current_setting('test.hid_a'),
    jsonb_build_array(jsonb_build_object('date', current_date + 9, 'meal', 'lunch', 'food_ids', '[]'::jsonb,
      'dish_ids', '[]'::jsonb, 'diner_ids', '[]'::jsonb))),
  'P0001', 'invalid_needs', 'rechaza una fecha fuera del rango'
);
select throws_ok(
  format($$ select public.sync_meal_needs(%L, current_date, current_date + 20, '[]') $$, current_setting('test.hid_a')),
  'P0001', 'invalid_needs', 'rechaza un rango de más de 14 días'
);
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok(
  format($$ select public.sync_meal_needs(%L, current_date, current_date + 7, '[]') $$, current_setting('test.hid_a')),
  '42501', 'not_member', 'el intruso no sincroniza necesidades de A'
);

-- A partir de aquí, las necesidades se insertan directamente (fechas fijas del test).
reset role;
delete from public.meal_needs;
delete from public.notification_log;
insert into public.meal_needs (household_id, need_date, meal, food_ids, dish_ids, diner_ids) values
  -- Martes 17: el pollo (y un alimento de la casa C que no debe aparecer) para los dos; las lentejas, solo para el admin.
  (pg_temp.hid_a(), '2026-11-17', 'lunch', array[pg_temp.t('pollo'), pg_temp.t('food_c')], '{}',
    array['11111111-1111-1111-1111-111111111111'::uuid, '22222222-2222-2222-2222-222222222222']),
  (pg_temp.hid_a(), '2026-11-17', 'dinner', '{}', array[pg_temp.t('lentejas')], array['11111111-1111-1111-1111-111111111111'::uuid]),
  (pg_temp.hid_c(), '2026-11-17', 'lunch', array[pg_temp.t('food_c')], '{}', array['33333333-3333-3333-3333-333333333333'::uuid]);
insert into public.push_subscriptions (household_id, user_id, endpoint, p256dh, auth)
values (pg_temp.hid_c(), '33333333-3333-3333-3333-333333333333', 'https://push.test/intruso', repeat('p', 40), repeat('a', 20));

-- 34-44. Descongelar: ventana, aislamiento, idempotencia; el pollo lleva paquete numerado y rendimiento (83)
update public.foods set thaw_yield = 0.72 where id = pg_temp.t('pollo');
update public.stock_items set pack_no = 3, pack_meal_date = '2026-11-17', pack_meal = 'lunch', pack_cut = 'en filetes'
  where id = pg_temp.t('pollo_item');
select pg_temp.as_service();
select is(jsonb_array_length(pg_temp.claim('2026-11-16 20:00')), 0, 'antes de las 21:00 no hay aviso de descongelar');
select is(jsonb_array_length(pg_temp.claim('2026-11-16 21:31')), 0, 'pasada la ventana de 30 min no hay aviso');
select set_config('test.res', pg_temp.claim('2026-11-16 21:00')::text, true);
select is(jsonb_array_length(current_setting('test.res')::jsonb), 3, 'a las 21:00 hay un aviso por persona con algo que descongelar');
select is(
  pg_temp.names(pg_temp.entry(current_setting('test.res')::jsonb, '11111111-1111-1111-1111-111111111111', 'thaw')),
  array['Lentejas', 'Pollo'], 'el admin: pollo y lentejas, y nada de la casa C'
);
select is(
  pg_temp.names(pg_temp.entry(current_setting('test.res')::jsonb, '22222222-2222-2222-2222-222222222222', 'thaw')),
  array['Pollo'], 'la pareja: solo el pollo (las lentejas no las come)'
);
select is(
  pg_temp.names(pg_temp.entry(current_setting('test.res')::jsonb, '33333333-3333-3333-3333-333333333333', 'thaw')),
  array['Pollo C'], 'el intruso: solo lo de su casa'
);
select is(
  (select jsonb_agg(s->>'endpoint') from jsonb_array_elements(
    pg_temp.entry(current_setting('test.res')::jsonb, '22222222-2222-2222-2222-222222222222', 'thaw')->'subscriptions') s),
  '["https://push.test/pareja"]'::jsonb, 'las suscripciones son solo las de esa persona'
);
select is(
  (select i->'packs' from jsonb_array_elements(
    pg_temp.entry(current_setting('test.res')::jsonb, '11111111-1111-1111-1111-111111111111', 'thaw')->'items') i
   where i->>'name' = 'Pollo'),
  '[{"no": 3, "grams": 500, "meal": "lunch", "cut": "en filetes"}]'::jsonb,
  'el aviso lleva el paquete numerado de ese día (83)'
);
select is(
  (select (i->>'thaw_yield')::numeric from jsonb_array_elements(
    pg_temp.entry(current_setting('test.res')::jsonb, '11111111-1111-1111-1111-111111111111', 'thaw')->'items') i
   where i->>'name' = 'Pollo'),
  0.72::numeric, 'y la fracción útil para decir los gramos congelados (83)'
);
select is(jsonb_array_length(pg_temp.claim('2026-11-16 21:00')), 0, 'una segunda llamada en la misma ventana no repite nada');

-- 45-46. Mover el pollo a la nevera cancela el aviso sin tocar nada más
reset role;
delete from public.notification_log;
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select public.move_stock(pg_temp.hid_a(), pg_temp.t('pollo_item'), 'fridge');
reset role;
select pg_temp.as_service();
select set_config('test.res', pg_temp.claim('2026-11-16 21:00')::text, true);
select is(
  pg_temp.entry(current_setting('test.res')::jsonb, '22222222-2222-2222-2222-222222222222', 'thaw'), null,
  'con el pollo en la nevera la pareja ya no recibe el aviso'
);
select is(
  pg_temp.names(pg_temp.entry(current_setting('test.res')::jsonb, '11111111-1111-1111-1111-111111111111', 'thaw')),
  array['Lentejas'], 'el admin solo recibe lo que sigue congelado'
);

-- 47-48. Preferencias: sin avisos de descongelar, o sin suscripción
reset role;
delete from public.notification_log;
update public.notification_settings set thaw_enabled = false where user_id = '22222222-2222-2222-2222-222222222222';
update public.push_subscriptions set endpoint = 'https://push.test/admin' where user_id = '11111111-1111-1111-1111-111111111111';
delete from public.meal_needs where need_date = '2026-11-17' and meal = 'lunch' and household_id = pg_temp.hid_a();
insert into public.meal_needs (household_id, need_date, meal, food_ids, dish_ids, diner_ids) values
  (pg_temp.hid_a(), '2026-11-17', 'lunch', array[pg_temp.t('pollo')], '{}',
    array['11111111-1111-1111-1111-111111111111'::uuid, '22222222-2222-2222-2222-222222222222']);
update public.stock_items set location = 'freezer' where id = pg_temp.t('pollo_item');
select pg_temp.as_service();
select set_config('test.res', pg_temp.claim('2026-11-16 21:00')::text, true);
select is(
  pg_temp.entry(current_setting('test.res')::jsonb, '22222222-2222-2222-2222-222222222222', 'thaw'), null,
  'thaw_enabled = false: la pareja no recibe el aviso'
);
select isnt(
  pg_temp.entry(current_setting('test.res')::jsonb, '11111111-1111-1111-1111-111111111111', 'thaw'), null,
  'y el admin sí'
);

-- 49-50. Cambio de hora en Madrid (domingo 25/10/2026: 03:00 → 02:00). Aviso de la víspera del lunes 26 a las 21:00 CET.
reset role;
delete from public.notification_log;
update public.notification_settings set thaw_enabled = true where user_id = '22222222-2222-2222-2222-222222222222';
delete from public.meal_needs;
insert into public.meal_needs (household_id, need_date, meal, food_ids, dish_ids, diner_ids) values
  (pg_temp.hid_a(), '2026-10-26', 'lunch', array[pg_temp.t('pollo')], '{}', array['11111111-1111-1111-1111-111111111111'::uuid]);
select pg_temp.as_service();
select is(jsonb_array_length(public.claim_due_notifications('2026-10-25 19:00:00+00')), 0,
  'el domingo del cambio de hora, 19:00 UTC son las 20:00 en Madrid: aún no toca');
select is(jsonb_array_length(public.claim_due_notifications('2026-10-25 20:00:00+00')), 1,
  'el domingo del cambio de hora, 20:00 UTC son las 21:00 en Madrid: toca');

-- 51-57. Antes de cocinar: hora propia por tipo de día, ventana e idempotencia
reset role;
delete from public.notification_log;
delete from public.meal_needs;
insert into public.meal_needs (household_id, need_date, meal, food_ids, dish_ids, diner_ids) values
  (pg_temp.hid_a(), '2026-11-16', 'lunch', array[pg_temp.t('tomate')], array[pg_temp.t('lentejas')],
    array['11111111-1111-1111-1111-111111111111'::uuid, '22222222-2222-2222-2222-222222222222']),
  (pg_temp.hid_a(), '2026-11-21', 'lunch', array[pg_temp.t('tomate')], '{}', array['11111111-1111-1111-1111-111111111111'::uuid]);
select pg_temp.as_service();
select is(jsonb_array_length(pg_temp.claim('2026-11-16 13:29')), 0, 'antes de la hora del admin (almuerzo 14:00 − 30 min) no hay aviso');
select set_config('test.res', pg_temp.claim('2026-11-16 13:30')::text, true);
select is(jsonb_array_length(current_setting('test.res')::jsonb), 1, 'a las 13:30 solo toca el admin (la pareja come a las 14:30)');
select is(
  pg_temp.names(pg_temp.entry(current_setting('test.res')::jsonb, '11111111-1111-1111-1111-111111111111', 'cooking')),
  array['Tomate frito'], 'el envase abierto sí; las lentejas congeladas no (ya las cubrió la víspera)'
);
select is(
  (pg_temp.entry(current_setting('test.res')::jsonb, '11111111-1111-1111-1111-111111111111', 'cooking')->>'has_recipe')::boolean,
  true, 'una comida con platos avisa con has_recipe verdadero (bug 64A)'
);
-- Las lentejas pasan a la nevera: ahora también cuentan como plato preparado.
reset role;
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select public.move_stock(pg_temp.hid_a(), pg_temp.t('lentejas_item'), 'fridge');
reset role;
select pg_temp.as_service();
select set_config('test.res', pg_temp.claim('2026-11-16 14:00')::text, true);
select is(jsonb_array_length(current_setting('test.res')::jsonb), 1, 'a las 14:00 toca la pareja y el admin no se repite');
select is(
  pg_temp.names(pg_temp.entry(current_setting('test.res')::jsonb, '22222222-2222-2222-2222-222222222222', 'cooking')),
  array['Lentejas', 'Tomate frito'], 'la pareja: envase abierto y plato preparado'
);
select is(jsonb_array_length(pg_temp.claim('2026-11-21 14:00')), 0, 'el sábado el admin come a las 15:00: a las 14:00 no toca');
select set_config('test.res', pg_temp.claim('2026-11-21 14:30')::text, true);
select is(jsonb_array_length(current_setting('test.res')::jsonb), 1, 'el sábado a las 14:30 (15:00 − 30 min) toca con su horario de fin de semana');
select is(
  (pg_temp.entry(current_setting('test.res')::jsonb, '11111111-1111-1111-1111-111111111111', 'cooking')->>'has_recipe')::boolean,
  false, 'una comida sin platos avisa con has_recipe falso (bug 64A)'
);

-- 58-60. record_notification_result retira solo las suscripciones caducadas de esa persona
reset role;
select set_config('test.log', (select id::text from public.notification_log
  where user_id = '22222222-2222-2222-2222-222222222222' and kind = 'cooking' limit 1), true);
select pg_temp.as_service();
select public.record_notification_result(current_setting('test.log')::bigint, 0, 2,
  array[pg_temp.t('sub_pareja'), pg_temp.t('sub_admin')]);
reset role;
select is((select count(*)::int from public.push_subscriptions where user_id = '22222222-2222-2222-2222-222222222222'), 0,
  'se borra la suscripción caducada de la pareja');
select is((select count(*)::int from public.push_subscriptions where user_id = '11111111-1111-1111-1111-111111111111'), 1,
  'y no la del admin, aunque venga en la lista');
select is((select failed from public.notification_log where id = current_setting('test.log')::bigint), 2, 'anota los recuentos');

-- 58b-d. Reintento: si todos los envíos fallan sin «gone» (5xx, 429, red) el aviso se libera para el siguiente cron
select set_config('test.log2', (select id::text from public.notification_log
  where user_id = '11111111-1111-1111-1111-111111111111' and kind = 'cooking' limit 1), true);
select pg_temp.as_service();
select public.record_notification_result(current_setting('test.log2')::bigint, 1, 1, '{}');
reset role;
select is((select count(*)::int from public.notification_log where id = current_setting('test.log2')::bigint), 1,
  'si algún envío salió, el aviso queda registrado');
select pg_temp.as_service();
select public.record_notification_result(current_setting('test.log2')::bigint, 0, 1, '{}');
reset role;
select is((select count(*)::int from public.notification_log where id = current_setting('test.log2')::bigint), 0,
  'si todos fallan sin «gone», se borra el registro para reintentar');
select pg_temp.as_service();
select is(
  pg_temp.names(pg_temp.entry(pg_temp.claim('2026-11-16 13:30'), '11111111-1111-1111-1111-111111111111', 'cooking')),
  array['Lentejas', 'Tomate frito'], 'y el siguiente cron lo vuelve a reclamar dentro de la ventana'
);
reset role;

-- 61-63. Limpieza del registro y planificación
select pg_temp.as_service();
select public.claim_due_notifications('2026-12-31 00:00:00+00');
reset role;
select is((select count(*)::int from public.notification_log where claimed_at < now() - interval '30 days'), 0,
  'no quedan registros de más de 30 días');
select is(private.default_meal_time('lunch'), time '14:30', 'hora por defecto del almuerzo (igual que mealSchedule.ts)');
select is(
  (select array_agg(private.default_meal_time(m) order by m) from unnest(enum_range(null::public.meal_type)) m),
  array[time '08:00', time '11:00', time '14:30', time '18:00', time '21:30'], 'horas por defecto de las cinco comidas'
);

-- 64-68. RPC de guardado (security invoker: la RLS sigue mandando)
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok(
  format($$ select public.save_notification_settings(%L, '{"thaw_enabled":false,"thaw_time":"20:15","cooking_enabled":true,"cooking_lead_min":10}') $$,
    current_setting('test.hid_a')),
  'la pareja guarda sus preferencias por RPC'
);
select is(
  (select (thaw_enabled::text || thaw_time::text || cooking_lead_min::text) from public.notification_settings
   where user_id = '22222222-2222-2222-2222-222222222222'),
  'false20:15:0010', 'la RPC actualiza la fila existente'
);
select throws_ok(
  format($$ select public.save_notification_settings(%L, '{"thaw_enabled":true,"thaw_time":"25:99","cooking_enabled":true,"cooking_lead_min":10}') $$,
    current_setting('test.hid_a')),
  'P0001', 'invalid_settings', 'la RPC rechaza una hora imposible'
);
select throws_ok(
  format($$ select public.save_meal_times(%L, '11111111-1111-1111-1111-111111111111', '[{"day_kind":"workday","meal":"lunch","at":"13:00"}]') $$,
    current_setting('test.hid_a')),
  '42501', null, 'la pareja no guarda el horario del admin por RPC'
);
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select lives_ok(
  format($$ select public.save_meal_times(%L, '22222222-2222-2222-2222-222222222222', '[{"day_kind":"workday","meal":"dinner","at":"22:30"}]') $$,
    current_setting('test.hid_a')),
  'el admin guarda el horario de la pareja por RPC'
);

-- 69-85. Push nativo (fase 12b): canal 'fcm' y regla «el APK manda»
create function pg_temp.fcm(token text) returns jsonb language sql as $$
  select jsonb_build_object('channel', 'fcm', 'endpoint', token);
$$;
reset role;
delete from public.push_subscriptions;
delete from public.notification_log;
delete from public.meal_needs;
insert into public.meal_needs (household_id, need_date, meal, food_ids, dish_ids, diner_ids) values
  (pg_temp.hid_a(), '2026-11-23', 'lunch', array[pg_temp.t('tomate')], '{}',
    array['11111111-1111-1111-1111-111111111111'::uuid, '22222222-2222-2222-2222-222222222222']);

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.fcm_admin', public.save_push_subscription(pg_temp.hid_a(), pg_temp.fcm(repeat('t', 40)))::text, true);
reset role;
select is(
  (select channel || coalesce(p256dh, '-') || coalesce(auth, '-') from public.push_subscriptions
   where id = current_setting('test.fcm_admin')::uuid),
  'fcm--', 'un token fcm se guarda con canal fcm y sin claves'
);
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(
  format($$ select public.save_push_subscription(%L, %L) $$, current_setting('test.hid_a'),
    jsonb_build_object('channel', 'fcm', 'endpoint', repeat('t', 40), 'p256dh', repeat('p', 40))::text),
  'P0001', 'invalid_subscription', 'fcm con p256dh se rechaza'
);
select throws_ok(
  format($$ select public.save_push_subscription(%L, %L) $$, current_setting('test.hid_a'),
    jsonb_build_object('channel', 'fcm', 'endpoint', 'con espacios ' || repeat('t', 30))::text),
  'P0001', 'invalid_subscription', 'fcm con espacios se rechaza'
);
select throws_ok(
  format($$ select public.save_push_subscription(%L, %L) $$, current_setting('test.hid_a'),
    jsonb_build_object('channel', 'fcm', 'endpoint', 'corto')::text),
  'P0001', 'invalid_subscription', 'fcm de menos de 20 caracteres se rechaza'
);
select throws_ok(
  format($$ select public.save_push_subscription(%L, %L) $$, current_setting('test.hid_a'),
    jsonb_build_object('channel', 'apns', 'endpoint', repeat('t', 40))::text),
  'P0001', 'invalid_subscription', 'un canal desconocido se rechaza'
);
select set_config('test.web_admin', public.save_push_subscription(pg_temp.hid_a(), pg_temp.sub('https://push.test/admin-web'))::text, true);
reset role;
select is((select channel from public.push_subscriptions where id = current_setting('test.web_admin')::uuid), 'web',
  'sin channel (formato de la fase 10) queda como web');

-- El mismo token en otra cuenta del móvil pasa a ella (una sola fila)
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.save_push_subscription(pg_temp.hid_a(), pg_temp.fcm(repeat('t', 40)));
reset role;
select is((select count(*)::int from public.push_subscriptions where endpoint = repeat('t', 40)), 1,
  'un token solo tiene una fila');
select is((select user_id from public.push_subscriptions where endpoint = repeat('t', 40)),
  '22222222-2222-2222-2222-222222222222'::uuid, 'y pasa a la última persona que lo guarda');
-- Vuelve al admin para el resto
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.fcm_admin', public.save_push_subscription(pg_temp.hid_a(), pg_temp.fcm(repeat('t', 40)))::text, true);
select throws_ok(
  format($$ insert into public.push_subscriptions (household_id, user_id, channel, endpoint)
    values (%L, '11111111-1111-1111-1111-111111111111', 'fcm', %L) $$, current_setting('test.hid_a'), repeat('z', 40)),
  '42501', null, 'authenticated sigue sin insertar directamente'
);

-- La pareja solo tiene Web Push
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select set_config('test.web_pareja', public.save_push_subscription(pg_temp.hid_a(), pg_temp.sub('https://push.test/pareja-web'))::text, true);

-- Sin fcm: el admin recibe por web (se retira su fcm un momento)
reset role;
create temp table fcm_saved as select * from public.push_subscriptions where id = current_setting('test.fcm_admin')::uuid;
delete from public.push_subscriptions where id = current_setting('test.fcm_admin')::uuid;
select pg_temp.as_service();
select is(
  (select array_agg(s->>'channel') from jsonb_array_elements(
    pg_temp.entry(pg_temp.claim('2026-11-23 13:30'), '11111111-1111-1111-1111-111111111111', 'cooking')->'subscriptions') s),
  array['web'], 'quien solo tiene web recibe su fila web con canal'
);
-- Con web + fcm: solo fcm
reset role;
delete from public.notification_log;
insert into public.push_subscriptions (id, household_id, user_id, channel, endpoint)
  select id, household_id, user_id, channel, endpoint from fcm_saved;
select pg_temp.as_service();
select set_config('test.res', pg_temp.claim('2026-11-23 13:30')::text, true);
select is(
  (select array_agg(s->>'channel') from jsonb_array_elements(
    pg_temp.entry(current_setting('test.res')::jsonb, '11111111-1111-1111-1111-111111111111', 'cooking')->'subscriptions') s),
  array['fcm', 'web'], 'con web + fcm se devuelven las dos con su canal (la función envía primero fcm y web de respaldo)'
);
select is(
  (select s->>'endpoint' from jsonb_array_elements(
    pg_temp.entry(current_setting('test.res')::jsonb, '11111111-1111-1111-1111-111111111111', 'cooking')->'subscriptions') s
   where s->>'channel' = 'fcm'),
  repeat('t', 40), 'y la fila fcm lleva el token en endpoint'
);
-- La pareja (solo web) no se ve afectada por la fcm del admin
select is(
  (select array_agg(s->>'channel') from jsonb_array_elements(
    pg_temp.entry(pg_temp.claim('2026-11-23 14:20'), '22222222-2222-2222-2222-222222222222', 'cooking')->'subscriptions') s),
  array['web'], 'la otra persona sigue recibiendo por web'
);
-- Un 404 de FCM (gone) borra la fila fcm y el siguiente reclamo vuelve a la web
select public.record_notification_result(
  (select (e->>'log_id')::bigint from jsonb_array_elements(current_setting('test.res')::jsonb) e
   where e->>'user_id' = '11111111-1111-1111-1111-111111111111'),
  0, 1, array[current_setting('test.fcm_admin')::uuid]);
reset role;
select is((select count(*)::int from public.push_subscriptions where id = current_setting('test.fcm_admin')::uuid), 0,
  'gone borra la fila fcm');
delete from public.notification_log;
select pg_temp.as_service();
select is(
  (select array_agg(s->>'channel') from jsonb_array_elements(
    pg_temp.entry(pg_temp.claim('2026-11-23 13:30'), '11111111-1111-1111-1111-111111111111', 'cooking')->'subscriptions') s),
  array['web'], 'sin fcm, el siguiente reclamo vuelve a la fila web');
reset role;
select ok(not has_function_privilege('authenticated', 'private.push_targets(uuid,uuid)', 'execute'),
  'authenticated no ejecuta private.push_targets');

-- #388: lo descongelado que entra en la comida va en «antes de cocinar», una sola vez y con su fecha.
reset role;
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select public.move_stock(pg_temp.hid_a(), public.add_stock(pg_temp.hid_a(),
  format('{"food_id":"%s","quantity":200,"location":"freezer","kind":"entry"}', pg_temp.t('pollo'))::jsonb), 'fridge');
reset role;
delete from public.notification_log;
update public.meal_needs set food_ids = food_ids || pg_temp.t('pollo')
where household_id = pg_temp.hid_a() and need_date = '2026-11-23' and meal = 'lunch';
select pg_temp.as_service();
select is(
  (select jsonb_agg(jsonb_build_array(i->>'type', i->>'thawed_on'))
    from jsonb_array_elements(
      pg_temp.entry(pg_temp.claim('2026-11-23 13:30'), '11111111-1111-1111-1111-111111111111', 'cooking')->'items') i
    where i->>'name' = 'Pollo'),
  jsonb_build_array(jsonb_build_array('thawed', current_date::text)),
  'lo descongelado avisa antes de cocinar');
reset role;

select * from finish();
rollback;
