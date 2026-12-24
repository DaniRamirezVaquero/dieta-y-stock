begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'ajena@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.food(n text) returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 400, 'protein_100g', 80,
    'carbs_100g', 4, 'fat_100g', 6, 'default_store', 'other', 'default_location', 'pantry', 'is_pantry_staple', false);
$$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.admin() returns uuid language sql as $$ select '11111111-1111-1111-1111-111111111111'::uuid $$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'Europe/Madrid')::date $$;
create function pg_temp.claim(local_ts text) returns jsonb language sql as $$
  select public.claim_due_notifications((local_ts::timestamp) at time zone 'Europe/Madrid');
$$;
create function pg_temp.entry(res jsonb, k text) returns jsonb language sql as $$
  select e from jsonb_array_elements(res) e where e->>'kind' = k limit 1;
$$;
create function pg_temp.doses(only_shake boolean) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('date', pg_temp.today(), 'meal', 'snack', 'user_id', pg_temp.admin(),
    'food_id', pg_temp.t('whey'), 'grams', 30, 'only', only_shake));
$$;

select pg_temp.login(pg_temp.admin());
select set_config('test.hid', public.create_household('Casa A', 'Uno')::text, true);
select set_config('test.whey', public.save_food(pg_temp.t('hid'), pg_temp.food('Whey'), '[]')::text, true);
select set_config('test.pollo', public.save_food(pg_temp.t('hid'), pg_temp.food('Pollo'), '[]')::text, true);

-- Suscripciones: solo el APK con servicio propio queda marcado.
select public.save_push_subscription(pg_temp.t('hid'),
  jsonb_build_object('channel', 'fcm', 'endpoint', repeat('n', 40), 'native_ui', true));
select public.save_push_subscription(pg_temp.t('hid'),
  jsonb_build_object('channel', 'fcm', 'endpoint', repeat('v', 40)));
reset role;
select is((select count(*)::int from public.push_subscriptions where native_ui and household_id = pg_temp.t('hid')), 1, 'solo el APK nuevo');

-- Dosis y «Tomado»
select pg_temp.login(pg_temp.admin());
select lives_ok($$ select public.sync_shake_doses(pg_temp.t('hid'), pg_temp.today(), pg_temp.today(), pg_temp.doses(false)) $$,
  'la app sube la dosis');
select throws_ok($$ select public.notification_shake_taken(pg_temp.admin(), pg_temp.t('hid'), pg_temp.today()) $$,
  '42501', null, 'un usuario no puede llamar al botón');
select throws_ok($$ insert into public.shake_marks (household_id, user_id, mark_date, meal, food_id, grams)
  values (pg_temp.t('hid'), pg_temp.admin(), pg_temp.today(), 'snack', pg_temp.t('whey'), 30) $$,
  '42501', null, 'ni escribir marcas');
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select is((select count(*)::int from public.shake_doses), 0, 'otra casa no ve las dosis');
select throws_ok($$ select public.sync_shake_doses(pg_temp.t('hid'), pg_temp.today(), pg_temp.today(), '[]') $$,
  '42501', null, 'ni las sube');

reset role;
select is(public.notification_shake_taken(pg_temp.admin(), pg_temp.t('hid'), pg_temp.today()), 'ok', 'Tomado');
select is(public.notification_shake_taken(pg_temp.admin(), pg_temp.t('hid'), pg_temp.today()), 'already',
  'el segundo toque no escribe');
select is((select count(*)::int from public.shake_marks where household_id = pg_temp.t('hid')), 1, 'queda una marca');
select ok(private.shake_taken(pg_temp.t('hid'), pg_temp.admin(), pg_temp.today()), 'consta tomado: no se recuerda');
select is((select count(*)::int from public.meal_logs where household_id = pg_temp.t('hid')), 0, 'sin apuntar la comida (no es solo el batido)');

-- Al apuntarse sola la comida, el batido marcado se suma una vez.
insert into public.meal_confirmations (household_id, plan_date, meal) values (pg_temp.t('hid'), pg_temp.today(), 'snack');
insert into public.meal_logs (household_id, plan_date, meal, user_id, status, kcal, protein_g, carbs_g, fat_g)
values (pg_temp.t('hid'), pg_temp.today(), 'snack', pg_temp.admin(), 'eaten', 100, 10, 10, 1);
update public.meal_logs set auto_confirmed = true where household_id = pg_temp.t('hid');
select is((select kcal from public.meal_logs where user_id = pg_temp.admin()), 220.0, 'suma las kcal del batido');
select is((select protein_g from public.meal_logs where user_id = pg_temp.admin()), 34.0, 'y la proteína');
select is((select (detail->'lines'->>('shake:' || pg_temp.t('whey') || ':' || pg_temp.admin()))::numeric from public.meal_logs where user_id = pg_temp.admin()),
  30::numeric, 'con su línea');
update public.meal_logs set auto_confirmed = false where household_id = pg_temp.t('hid');
update public.meal_logs set auto_confirmed = true where household_id = pg_temp.t('hid');
select is((select kcal from public.meal_logs where user_id = pg_temp.admin()), 220.0, 'sin sumarlo dos veces');

-- Comida que es solo el batido: «Tomado» la apunta.
delete from public.meal_confirmations where household_id = pg_temp.t('hid');
delete from public.shake_marks;
select pg_temp.login(pg_temp.admin());
select public.sync_shake_doses(pg_temp.t('hid'), pg_temp.today(), pg_temp.today(), pg_temp.doses(true));
reset role;
select is(public.notification_shake_taken(pg_temp.admin(), pg_temp.t('hid'), pg_temp.today()), 'ok', 'Tomado (solo batido)');
select is((select kcal from public.meal_logs where user_id = pg_temp.admin()), 120.0, 'queda apuntada');

-- «Saca de la nevera» y retirada del fijado (17-11-2026, martes, almuerzo a las 14:30).
delete from public.meal_needs;
delete from public.notification_log;
select pg_temp.login(pg_temp.admin());
select set_config('test.item', public.add_stock(pg_temp.t('hid'), jsonb_build_object(
  'kind', 'purchase', 'food_id', pg_temp.t('pollo'), 'quantity', 500, 'location', 'freezer'))::text, true);
reset role;
insert into public.meal_needs (household_id, need_date, meal, food_ids, dish_ids, diner_ids)
values (pg_temp.t('hid'), '2026-11-17', 'lunch', array[pg_temp.t('pollo')], '{}', array[pg_temp.admin()]);

select is(pg_temp.entry(pg_temp.claim('2026-11-16 21:00'), 'thaw')->>'expires_at' is not null, true,
  'el de descongelar dice cuándo caduca');
update public.notification_log set sent = 1 where kind = 'thaw';
select is(pg_temp.entry(pg_temp.claim('2026-11-16 21:35'), 'thaw_clear'), null, 'aún en el congelador: sigue fijado');
select is(pg_temp.entry(pg_temp.claim('2026-11-17 13:30'), 'thaw_out'), null, 'sin descongelar no hay «saca»');

select pg_temp.login(pg_temp.admin());
select public.move_stock(pg_temp.t('hid'),
  (select id from public.stock_items where food_id = pg_temp.t('pollo')), 'fridge');
reset role;
-- El movimiento es de «ahora»; el reclamo de la prueba es de otra fecha.
update public.stock_movements set created_at = '2026-11-16 22:00+01' where kind = 'move';
select set_config('test.res', pg_temp.claim('2026-11-17 13:30')::text, true);
select is(pg_temp.entry(current_setting('test.res')::jsonb, 'thaw_out')->'items'->0->>'name', 'Pollo',
  'una hora antes: saca de la nevera');
select ok(pg_temp.entry(current_setting('test.res')::jsonb, 'thaw_clear') is not null, 'y el fijado se retira');
select is(jsonb_array_length(pg_temp.entry(current_setting('test.res')::jsonb, 'thaw_clear')->'subscriptions'), 1,
  'solo al móvil que sabe retirarlo');
select is(pg_temp.entry(pg_temp.claim('2026-11-17 13:35'), 'thaw_clear'), null, 'una sola vez');
select is(pg_temp.entry(pg_temp.claim('2026-11-17 13:35'), 'thaw_out'), null, 'y sin repetir el «saca»');

select * from finish();
rollback;
