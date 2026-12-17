begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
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
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.add(hid uuid, food uuid, q numeric) returns uuid language sql as $$
  select public.add_stock(hid, jsonb_build_object('food_id', food, 'quantity', q, 'location', 'fridge', 'kind', 'entry'))
$$;
-- Reclama a una hora local de Madrid. Se llama como postgres (el permiso ya se prueba en notifications_rls).
create function pg_temp.claim(local_ts text) returns jsonb language sql as $$
  select public.claim_due_notifications((local_ts::timestamp) at time zone 'Europe/Madrid');
$$;
create function pg_temp.entry(res jsonb, uid uuid) returns jsonb language sql as $$
  select e from jsonb_array_elements(res) e where e->>'user_id' = uid::text and e->>'kind' = 'missing' limit 1;
$$;
create function pg_temp.names(e jsonb) returns text[] language sql as $$
  select coalesce(array_agg(i->>'name' order by i->>'name'), '{}') from jsonb_array_elements(e->'items') i;
$$;
-- Los nombres que le faltan al admin a las 19:00 del 16, olvidando lo ya avisado.
create function pg_temp.missing() returns text[] language plpgsql as $$
begin
  delete from public.notification_log;
  return pg_temp.names(pg_temp.entry(pg_temp.claim('2026-11-16 19:00'), '11111111-1111-1111-1111-111111111111'));
end;
$$;
-- Una comida del admin con los alimentos de `grams` ({food_id: g}); `ids` añade los que van sin gramos.
create function pg_temp.need(d date, m public.meal_type, grams jsonb, ids uuid[] default '{}',
  diners uuid[] default array['11111111-1111-1111-1111-111111111111'::uuid]) returns void language sql as $$
  insert into public.meal_needs (household_id, need_date, meal, food_ids, dish_ids, diner_ids, food_grams)
  values (pg_temp.t('hid'), d, m, (select coalesce(array_agg(k::uuid), '{}') from jsonb_object_keys(grams) k) || ids,
    '{}', diners, grams);
$$;
create function pg_temp.g(k text, q numeric) returns jsonb language sql as $$
  select jsonb_build_object(pg_temp.t(k)::text, q)
$$;

-- Casa A (admin + pareja) y casa C (intruso)
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.t('hid')), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select set_config('test.food_c', public.save_food(pg_temp.t('hid_c'), pg_temp.food('Atún C'), '[]')::text, true);

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.pechuga', public.save_food(pg_temp.t('hid'), pg_temp.food('Pechuga'), '[]')::text, true);
select set_config('test.huevos', public.save_food(pg_temp.t('hid'),
  pg_temp.food('Huevos', '{"stock_mode": "by_pack"}'), '[]')::text, true);
select set_config('test.leche', public.save_food(pg_temp.t('hid'),
  pg_temp.food('Leche', '{"stock_mode": "presence"}'), '[]')::text, true);
select set_config('test.sal', public.save_food(pg_temp.t('hid'),
  pg_temp.food('Sal', '{"is_pantry_staple": true}'), '[]')::text, true);
select set_config('test.pechuga_item', pg_temp.add(pg_temp.t('hid'), pg_temp.t('pechuga'), 300)::text, true);

reset role;
insert into public.push_subscriptions (household_id, user_id, endpoint, p256dh, auth)
values (pg_temp.t('hid'), '11111111-1111-1111-1111-111111111111', 'https://push.test/admin', repeat('p', 40), repeat('a', 20)),
  (pg_temp.t('hid'), '22222222-2222-2222-2222-222222222222', 'https://push.test/pareja', repeat('p', 40), repeat('a', 20));
delete from public.meal_needs;
delete from public.notification_log;

-- 1-6. El caso del criterio de hecho: 300 g de 500 y los huevos a cero
select pg_temp.need('2026-11-17', 'lunch', pg_temp.g('pechuga', 500), array[pg_temp.t('huevos')]);
select is(pg_temp.entry(pg_temp.claim('2026-11-16 18:55'), '11111111-1111-1111-1111-111111111111'), null,
  'antes de las 19:00 no hay aviso');
select set_config('test.res', pg_temp.claim('2026-11-16 19:00')::text, true);
select set_config('test.e',
  pg_temp.entry(current_setting('test.res')::jsonb, '11111111-1111-1111-1111-111111111111')::text, true);
select is(pg_temp.names(current_setting('test.e')::jsonb), array['Huevos', 'Pechuga'], 'a las 19:00 faltan los dos');
select ok((select (i->>'have_grams')::numeric = 300 and (i->>'need_grams')::numeric = 500 and i->>'mode' = 'weighed'
    and i->>'meal' = 'lunch' and i->>'type' = 'missing'
  from jsonb_array_elements(current_setting('test.e')::jsonb->'items') i where i->>'name' = 'Pechuga'),
  'la pechuga lleva lo que hay, lo que hace falta, el modo y la comida');
select ok((select (i->>'have_grams')::numeric = 0 and i->'need_grams' = 'null'::jsonb and i->>'mode' = 'by_pack'
  from jsonb_array_elements(current_setting('test.e')::jsonb->'items') i where i->>'name' = 'Huevos'),
  'los huevos: cero y sin gramos');
select ok((select e->>'meal_date' = '2026-11-17' and e->'meal' = 'null'::jsonb
    and jsonb_array_length(e->'subscriptions') = 1 from (select current_setting('test.e')::jsonb as e) x),
  'el aviso es de mañana, sin comida, y con su suscripción');
select is(pg_temp.entry(pg_temp.claim('2026-11-16 19:10'), '11111111-1111-1111-1111-111111111111'), null,
  'una segunda llamada en la ventana no repite');

-- 7. Quien no come mañana no recibe aviso
select is(pg_temp.entry(current_setting('test.res')::jsonb, '22222222-2222-2222-2222-222222222222'), null,
  'la pareja no está en diner_ids de mañana');

-- 8-9. by_pack con envase no falta; con el 92 % tampoco
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select pg_temp.add(pg_temp.t('hid'), pg_temp.t('huevos'), 60);
reset role;
select is(pg_temp.missing(), array['Pechuga'], 'con un envase de huevos ya no faltan');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select public.set_stock_quantity(pg_temp.t('hid'), pg_temp.t('pechuga_item'), 460, 'adjust');
reset role;
select is(pg_temp.missing(), '{}'::text[], '460 g de 500 (más del 90 %): no falta nada');

-- 10-12. Lo de hoy sin apuntar gasta el mismo stock
delete from public.meal_needs;
select pg_temp.need('2026-11-17', 'lunch', pg_temp.g('pechuga', 300));
select pg_temp.need('2026-11-16', 'dinner', pg_temp.g('pechuga', 200),
  diners => array['22222222-2222-2222-2222-222222222222'::uuid]);
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select public.set_stock_quantity(pg_temp.t('hid'), pg_temp.t('pechuga_item'), 400, 'adjust');
reset role;
select is(pg_temp.missing(), array['Pechuga'], 'la cena de hoy de la pareja (200 g) + 300 de mañana no caben en 400');
insert into public.meal_confirmations (household_id, plan_date, meal) values (pg_temp.t('hid'), '2026-11-16', 'dinner');
insert into public.meal_logs (household_id, plan_date, meal, user_id, status)
values (pg_temp.t('hid'), '2026-11-16', 'dinner', '22222222-2222-2222-2222-222222222222', 'eaten');
select is(pg_temp.missing(), '{}'::text[], 'con la cena de hoy ya apuntada no falta');
delete from public.meal_needs;
select pg_temp.need('2026-11-16', 'lunch', pg_temp.g('pechuga', 900));
select is(pg_temp.missing(), '{}'::text[], 'lo que solo se come hoy no se avisa');

-- 13-14. Sin gramos subidos solo falta si no queda nada
delete from public.meal_needs;
select pg_temp.need('2026-11-17', 'lunch', '{}', array[pg_temp.t('pechuga')]);
select is(pg_temp.missing(), '{}'::text[], 'sin gramos y con stock: no falta');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select public.set_stock_quantity(pg_temp.t('hid'), pg_temp.t('pechuga_item'), 0, 'discard');
reset role;
select is(pg_temp.missing(), array['Pechuga'], 'sin gramos y a cero: falta');

-- 15-17. «Hay / no hay» y básicos
delete from public.meal_needs;
select pg_temp.need('2026-11-17', 'breakfast', '{}', array[pg_temp.t('leche'), pg_temp.t('sal')]);
select is(pg_temp.missing(), '{}'::text[], 'presence sin fila no consta, y un básico sin stock no avisa');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select public.set_food_presence(pg_temp.t('hid'), pg_temp.t('leche'), false);
reset role;
select is(pg_temp.missing(), array['Leche'], '«no hay» sí falta');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select public.set_food_presence(pg_temp.t('hid'), pg_temp.t('leche'), true);
reset role;
select is(pg_temp.missing(), '{}'::text[], '«hay» no falta');

-- Un «hay / no hay» puede tener envases (los mete el ticket): descongelar y cocinar no deben verlos.
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.guisantes', public.save_food(pg_temp.t('hid'),
  pg_temp.food('Guisantes', '{"stock_mode": "presence"}'), '[]')::text, true);
select set_config('test.nata', public.save_food(pg_temp.t('hid'),
  pg_temp.food('Nata', '{"stock_mode": "presence", "open_days": 4}'), '[]')::text, true);
select public.add_stock(pg_temp.t('hid'), jsonb_build_object('food_id', pg_temp.t('guisantes'), 'quantity', 400,
  'location', 'freezer', 'kind', 'entry'));
select set_config('test.nata_item', pg_temp.add(pg_temp.t('hid'), pg_temp.t('nata'), 200)::text, true);
select public.open_stock(pg_temp.t('hid'), pg_temp.t('nata_item'));
reset role;
delete from public.meal_needs;
delete from public.notification_log;
select pg_temp.need('2026-11-17', 'lunch', '{}', array[pg_temp.t('guisantes')]);
select is((select count(*)::int from jsonb_array_elements(pg_temp.claim('2026-11-16 21:00')) e where e->>'kind' = 'thaw'),
  0, 'descongelar ignora lo de «hay / no hay» aunque esté en el congelador');
delete from public.meal_needs;
select pg_temp.need('2026-11-16', 'lunch', '{}', array[pg_temp.t('nata')]);
select is((select count(*)::int from jsonb_array_elements(pg_temp.claim('2026-11-16 14:00')) e where e->>'kind' = 'cooking'),
  0, 'antes de cocinar ignora lo de «hay / no hay» aunque tenga un envase abierto');

-- 18. Aislamiento: el alimento de otra casa no casa, aunque su id llegue en meal_needs
delete from public.meal_needs;
select pg_temp.need('2026-11-17', 'lunch', '{}', array[pg_temp.t('food_c')]);
select is(pg_temp.missing(), '{}'::text[], 'un alimento de otra casa no se avisa');

-- 19-21. Preferencias
delete from public.meal_needs;
select pg_temp.need('2026-11-17', 'lunch', pg_temp.g('pechuga', 500));
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select public.save_notification_settings(pg_temp.t('hid'),
  '{"thaw_enabled": true, "thaw_time": "21:00", "cooking_enabled": true, "cooking_lead_min": 30,
    "missing_enabled": false, "missing_time": "19:00"}');
reset role;
select is(pg_temp.missing(), '{}'::text[], 'missing_enabled false: nada');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select public.save_notification_settings(pg_temp.t('hid'),
  '{"thaw_enabled": true, "thaw_time": "21:00", "cooking_enabled": true, "cooking_lead_min": 30,
    "missing_enabled": true, "missing_time": "20:30"}');
reset role;
select is(pg_temp.missing(), '{}'::text[], 'con la hora a las 20:30, a las 19:00 no llega');
delete from public.notification_log;
select isnt(pg_temp.entry(pg_temp.claim('2026-11-16 20:30'), '11111111-1111-1111-1111-111111111111'), null,
  'llega a las 20:30');

-- 22-24. save_notification_settings
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select public.save_notification_settings(pg_temp.t('hid'),
  '{"thaw_enabled": true, "thaw_time": "21:00", "cooking_enabled": true, "cooking_lead_min": 30}');
select is((select missing_time from public.notification_settings where user_id = '11111111-1111-1111-1111-111111111111'),
  time '20:30', 'un cliente viejo (sin las claves) no pisa lo guardado');
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.save_notification_settings(pg_temp.t('hid'),
  '{"thaw_enabled": true, "thaw_time": "21:00", "cooking_enabled": true, "cooking_lead_min": 30}');
select ok((select missing_enabled and missing_time = '19:00' from public.notification_settings
  where user_id = '22222222-2222-2222-2222-222222222222'), 'al crear sin las claves: activo a las 19:00');
select throws_ok(format('select public.save_notification_settings(%L, %L)', pg_temp.t('hid'),
  '{"thaw_enabled": true, "thaw_time": "21:00", "cooking_enabled": true, "cooking_lead_min": 30, "missing_time": "99:99"}'),
  'P0001', 'invalid_settings', 'hora imposible: invalid_settings');

select * from finish();
rollback;
