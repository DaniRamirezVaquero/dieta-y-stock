begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.food(n text) returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110, 'protein_100g', 23,
    'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'butcher', 'default_location', 'fridge',
    'is_pantry_staple', false);
$$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.admin() returns uuid language sql as $$ select '11111111-1111-1111-1111-111111111111'::uuid $$;
create function pg_temp.partner() returns uuid language sql as $$ select '22222222-2222-2222-2222-222222222222'::uuid $$;
-- Reclama a una hora local de Madrid. Se llama como postgres (el permiso ya se prueba en notifications_rls).
create function pg_temp.claim(local_ts text) returns jsonb language sql as $$
  select public.claim_due_notifications((local_ts::timestamp) at time zone 'Europe/Madrid');
$$;
create function pg_temp.entry(res jsonb, uid uuid, k text) returns jsonb language sql as $$
  select e from jsonb_array_elements(res) e where e->>'user_id' = uid::text and e->>'kind' = k limit 1;
$$;
create function pg_temp.names(e jsonb) returns text[] language sql as $$
  select coalesce(array_agg(i->>'name' order by i->>'name'), '{}') from jsonb_array_elements(e->'items') i;
$$;
-- Lo que se le recuerda a alguien (del tipo `k`) a esa hora, olvidando lo ya avisado.
create function pg_temp.due(local_ts text, k text, uid uuid default pg_temp.admin()) returns text[] language plpgsql as $$
begin
  delete from public.notification_log;
  return pg_temp.names(pg_temp.entry(pg_temp.claim(local_ts), uid, k));
end;
$$;
-- Una comida de hoy (17-11-2026, martes) con `q` gramos de pechuga.
create function pg_temp.need(m public.meal_type, q numeric,
  diners uuid[] default array[pg_temp.admin()]) returns void language sql as $$
  insert into public.meal_needs (household_id, need_date, meal, food_ids, dish_ids, diner_ids, food_grams)
  values (pg_temp.t('hid'), '2026-11-17', m, array[pg_temp.t('pechuga')], '{}', diners,
    jsonb_build_object(pg_temp.t('pechuga')::text, q));
$$;
create function pg_temp.log(m public.meal_type, uid uuid) returns void language sql as $$
  insert into public.meal_confirmations (household_id, plan_date, meal) values (pg_temp.t('hid'), '2026-11-17', m)
  on conflict do nothing;
  insert into public.meal_logs (household_id, plan_date, meal, user_id, status)
  values (pg_temp.t('hid'), '2026-11-17', m, uid, 'eaten');
$$;
create function pg_temp.settings(extra jsonb) returns void language sql as $$
  select public.save_notification_settings(pg_temp.t('hid'),
    '{"thaw_enabled": true, "thaw_time": "21:00", "cooking_enabled": true, "cooking_lead_min": 30}'::jsonb || extra)
$$;

select pg_temp.login(pg_temp.admin());
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.t('hid')), true);
select pg_temp.login(pg_temp.partner());
select public.join_household(current_setting('test.code'), 'Pareja');
select pg_temp.login(pg_temp.admin());
select set_config('test.pechuga', public.save_food(pg_temp.t('hid'), pg_temp.food('Pechuga'), '[]')::text, true);
select set_config('test.item', public.add_stock(pg_temp.t('hid'), jsonb_build_object('food_id', pg_temp.t('pechuga'),
  'quantity', 300, 'location', 'fridge', 'kind', 'entry'))::text, true);

reset role;
insert into public.push_subscriptions (household_id, user_id, endpoint, p256dh, auth)
values (pg_temp.t('hid'), pg_temp.admin(), 'https://push.test/admin', repeat('p', 40), repeat('a', 20)),
  (pg_temp.t('hid'), pg_temp.partner(), 'https://push.test/pareja', repeat('p', 40), repeat('a', 20));
delete from public.meal_needs;
delete from public.notification_log;

-- 1-6. El recordatorio de la mañana
select pg_temp.need('lunch', 500);
select is(pg_temp.entry(pg_temp.claim('2026-11-17 09:55'), pg_temp.admin(), 'missing_today'), null,
  'antes de las 10:00 no hay recordatorio');
select set_config('test.res', pg_temp.claim('2026-11-17 10:00')::text, true);
select set_config('test.e', pg_temp.entry(current_setting('test.res')::jsonb, pg_temp.admin(), 'missing_today')::text, true);
select is(pg_temp.names(current_setting('test.e')::jsonb), array['Pechuga'], 'a las 10:00 falta la pechuga');
select ok((select (i->>'have_grams')::numeric = 300 and (i->>'need_grams')::numeric = 500 and i->>'meal' = 'lunch'
    and i->>'type' = 'missing'
  from jsonb_array_elements(current_setting('test.e')::jsonb->'items') i), 'con lo que hay, lo que hace falta y la comida');
select ok((select e->>'meal_date' = '2026-11-17' and e->'meal' = 'null'::jsonb
  from (select current_setting('test.e')::jsonb as e) x), 'es de hoy y sin comida');
select is(pg_temp.entry(pg_temp.claim('2026-11-17 10:10'), pg_temp.admin(), 'missing_today'), null,
  'una segunda llamada en la ventana no repite');
select is(pg_temp.entry(current_setting('test.res')::jsonb, pg_temp.partner(), 'missing_today'), null,
  'quien no come ese almuerzo no recibe nada');

-- 7-10. Una hora antes (almuerzo a las 14:30 por defecto)
select is(pg_temp.due('2026-11-17 13:25', 'missing_meal'), '{}'::text[], 'a las 13:25 todavía no');
delete from public.notification_log;
select set_config('test.e', pg_temp.entry(pg_temp.claim('2026-11-17 13:30'), pg_temp.admin(), 'missing_meal')::text, true);
select ok((select e->>'meal' = 'lunch' and e->>'meal_date' = '2026-11-17' and pg_temp.names(e) = array['Pechuga']
  from (select current_setting('test.e')::jsonb as e) x), 'a las 13:30 llega el del almuerzo');
select is(pg_temp.entry(pg_temp.claim('2026-11-17 13:40'), pg_temp.admin(), 'missing_meal'), null, 'y no se repite');
insert into public.meal_times (household_id, user_id, meal, day_kind, at)
values (pg_temp.t('hid'), pg_temp.admin(), 'lunch', 'workday', '14:00');
select is(pg_temp.due('2026-11-17 13:00', 'missing_meal'), array['Pechuga'], 'con el almuerzo a las 14:00 llega a las 13:00');
delete from public.meal_times;

-- 11-13. La cena suma lo anterior de hoy que aún no se ha apuntado
delete from public.meal_needs;
select pg_temp.need('lunch', 200);
select pg_temp.need('dinner', 200);
select is(pg_temp.due('2026-11-17 13:30', 'missing_meal'), '{}'::text[], 'para el almuerzo (200 de 300) hay bastante');
select is(pg_temp.due('2026-11-17 20:30', 'missing_meal'), array['Pechuga'], 'para la cena ya no: 200 + 200 con 300');
select pg_temp.log('lunch', pg_temp.admin());
select is(pg_temp.due('2026-11-17 20:30', 'missing_meal'), '{}'::text[], 'con el almuerzo apuntado, la cena cabe');

-- 14-17. Comida ya apuntada
delete from public.meal_confirmations;
delete from public.meal_needs;
select pg_temp.need('lunch', 500, array[pg_temp.admin(), pg_temp.partner()]);
select pg_temp.log('lunch', pg_temp.admin());
select is(pg_temp.due('2026-11-17 10:00', 'missing_today'), '{}'::text[], 'apuntado por mí: nada por la mañana');
select is(pg_temp.due('2026-11-17 13:30', 'missing_meal'), '{}'::text[], 'ni una hora antes');
select is(pg_temp.due('2026-11-17 10:00', 'missing_today', pg_temp.partner()), array['Pechuga'],
  'a quien no lo ha apuntado sí se le recuerda');
select is(pg_temp.due('2026-11-17 13:30', 'missing_meal', pg_temp.partner()), array['Pechuga'], 'también una hora antes');

-- 18-19. Desayuno y merienda no se recuerdan el mismo día
delete from public.meal_confirmations;
delete from public.meal_needs;
select pg_temp.need('breakfast', 500);
select pg_temp.need('snack', 500);
select is(pg_temp.due('2026-11-17 10:00', 'missing_today'), '{}'::text[], 'solo almuerzo y cena por la mañana');
select is(pg_temp.due('2026-11-17 17:00', 'missing_meal'), '{}'::text[], 'ni una hora antes de la merienda');

-- 20. Ya hay bastante
delete from public.meal_needs;
select pg_temp.need('lunch', 330);
select is(pg_temp.due('2026-11-17 10:00', 'missing_today'), '{}'::text[], '300 de 330 (más del 90 %): nada');

-- 21-23. Un solo interruptor para los tres
delete from public.meal_needs;
select pg_temp.need('lunch', 500);
select pg_temp.login(pg_temp.admin());
select pg_temp.settings('{"missing_enabled": false}');
reset role;
select is(pg_temp.due('2026-11-16 19:00', 'missing') || pg_temp.due('2026-11-17 10:00', 'missing_today')
  || pg_temp.due('2026-11-17 13:30', 'missing_meal'), '{}'::text[], 'apagado: ni víspera, ni mañana, ni una hora antes');
select pg_temp.login(pg_temp.admin());
select pg_temp.settings('{"missing_enabled": true, "missing_morning_time": "08:30"}');
reset role;
select is(pg_temp.due('2026-11-17 10:00', 'missing_today'), '{}'::text[], 'con la hora a las 08:30, a las 10:00 no');
select is(pg_temp.due('2026-11-17 08:30', 'missing_today'), array['Pechuga'], 'llega a las 08:30');

-- 24-27. save_notification_settings y permisos
select pg_temp.login(pg_temp.admin());
select pg_temp.settings('{}');
select is((select missing_morning_time from public.notification_settings where user_id = pg_temp.admin()),
  time '08:30', 'un cliente viejo (sin la clave) no pisa lo guardado');
select pg_temp.login(pg_temp.partner());
select pg_temp.settings('{}');
select is((select missing_morning_time from public.notification_settings where user_id = pg_temp.partner()),
  time '10:00', 'al crear sin la clave: las 10:00');
select throws_ok($$ select pg_temp.settings('{"missing_morning_time": "99:99"}') $$, 'P0001', 'invalid_settings',
  'hora imposible: invalid_settings');
reset role;
select ok(not has_function_privilege('authenticated',
    'private.missing_items(uuid, public.meal_needs[], public.meal_needs[])', 'execute')
  and not has_function_privilege('anon',
    'private.missing_items(uuid, public.meal_needs[], public.meal_needs[])', 'execute'),
  'private.missing_items no la ejecuta nadie de fuera');

select * from finish();
rollback;
