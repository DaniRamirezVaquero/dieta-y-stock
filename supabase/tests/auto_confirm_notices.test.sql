begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.food(n text) returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 380, 'protein_100g', 75,
    'carbs_100g', 5, 'fat_100g', 5, 'default_store', 'other', 'default_location', 'pantry',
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
-- La comida del aviso `k` que le toca a alguien a esa hora (null si no le toca), olvidando lo ya avisado.
create function pg_temp.due(local_ts text, k text, uid uuid default pg_temp.admin()) returns text language plpgsql as $$
begin
  delete from public.notification_log;
  return pg_temp.entry(pg_temp.claim(local_ts), uid, k)->>'meal';
end;
$$;
-- Un registro del 17-11-2026 (martes), apuntado solo por defecto.
create function pg_temp.log(m public.meal_type, uid uuid, auto boolean default true,
  st public.meal_status default 'eaten', det jsonb default null) returns void language sql as $$
  insert into public.meal_confirmations (household_id, plan_date, meal) values (pg_temp.t('hid'), '2026-11-17', m)
  on conflict do nothing;
  insert into public.meal_logs (household_id, plan_date, meal, user_id, status, away_size, kcal, protein_g, carbs_g,
    fat_g, auto_confirmed, detail)
  values (pg_temp.t('hid'), '2026-11-17', m, uid, st,
    case when st::text = 'away' then 'normal'::public.away_size end, 650.4, 40, 60, 20, auto, det);
$$;
-- Una comida de hoy con el batido de `shakers`.
create function pg_temp.shake_need(m public.meal_type, shakers uuid[] default array[pg_temp.admin()])
returns void language sql as $$
  insert into public.meal_needs (household_id, need_date, meal, food_ids, dish_ids, diner_ids, shake_user_ids)
  values (pg_temp.t('hid'), '2026-11-17', m, '{}', '{}', '{}', shakers);
$$;
create function pg_temp.settings(extra jsonb) returns void language sql as $$
  select public.save_notification_settings(pg_temp.t('hid'),
    '{"thaw_enabled": true, "thaw_time": "21:00", "cooking_enabled": true, "cooking_lead_min": 30}'::jsonb || extra)
$$;
create function pg_temp.line(grams numeric, uid uuid default pg_temp.admin()) returns jsonb language sql as $$
  select jsonb_build_object('v', 1, 'lines',
    jsonb_build_object('shake:' || pg_temp.t('whey') || ':' || uid, grams), 'added', '[]'::jsonb);
$$;
create function pg_temp.added(food uuid, grams numeric) returns jsonb language sql as $$
  select jsonb_build_object('v', 1, 'lines', '{}'::jsonb, 'added', jsonb_build_array(
    jsonb_build_object('key', 'a', 'userId', pg_temp.admin(), 'foodId', food, 'grams', grams)));
$$;

select pg_temp.login(pg_temp.admin());
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.t('hid')), true);
select pg_temp.login(pg_temp.partner());
select public.join_household(current_setting('test.code'), 'Pareja');
select pg_temp.login(pg_temp.admin());
select set_config('test.whey', public.save_food(pg_temp.t('hid'), pg_temp.food('Whey'), '[]')::text, true);
select set_config('test.otro', public.save_food(pg_temp.t('hid'), pg_temp.food('Queso'), '[]')::text, true);

reset role;
insert into public.person_profiles (household_id, user_id, sex, birth_date, height_cm, shake_food_id)
values (pg_temp.t('hid'), pg_temp.admin(), 'male', '1990-05-10', 178, pg_temp.t('whey'));
insert into public.push_subscriptions (household_id, user_id, endpoint, p256dh, auth)
values (pg_temp.t('hid'), pg_temp.admin(), 'https://push.test/admin', repeat('p', 40), repeat('a', 20)),
  (pg_temp.t('hid'), pg_temp.partner(), 'https://push.test/pareja', repeat('p', 40), repeat('a', 20));
delete from public.meal_needs;
delete from public.notification_log;

-- 1-6. Almuerzo apuntado solo (14:30 por defecto, toca apuntarlo a las 16:30)
select pg_temp.log('lunch', pg_temp.admin());
select is(pg_temp.entry(pg_temp.claim('2026-11-17 16:25'), pg_temp.admin(), 'auto_confirmed'), null,
  'antes de su hora de apuntarse no hay aviso');
select set_config('test.res', pg_temp.claim('2026-11-17 16:35')::text, true);
select set_config('test.e', pg_temp.entry(current_setting('test.res')::jsonb, pg_temp.admin(), 'auto_confirmed')::text, true);
select ok((select e->>'meal' = 'lunch' and e->>'meal_date' = '2026-11-17'
  from (select current_setting('test.e')::jsonb as e) x), 'a las 16:35 llega el del almuerzo');
select is(current_setting('test.e')::jsonb->'items',
  '[{"type": "auto_confirmed", "meal": "lunch", "kcal": 650.4}]'::jsonb, 'con la comida y las kcal');
select is(pg_temp.entry(pg_temp.claim('2026-11-17 16:40'), pg_temp.admin(), 'auto_confirmed'), null, 'no se repite');
select is(pg_temp.entry(current_setting('test.res')::jsonb, pg_temp.partner(), 'auto_confirmed'), null,
  'quien no tiene registro automático no recibe nada');
select is(pg_temp.due('2026-11-17 19:45', 'auto_confirmed'), null, 'pasadas más de 3 h ya no se avisa');

-- 7-8. Registro a mano o interruptor apagado
update public.meal_logs set auto_confirmed = false;
select is(pg_temp.due('2026-11-17 16:35', 'auto_confirmed'), null, 'lo apuntado a mano (o ya editado) no avisa');
update public.meal_logs set auto_confirmed = true;
select pg_temp.login(pg_temp.admin());
select pg_temp.settings('{"auto_confirm_enabled": false}');
reset role;
select is(pg_temp.due('2026-11-17 16:35', 'auto_confirmed'), null, 'apagado: nada');
delete from public.notification_settings;

-- 9-10. Cada persona a su hora
insert into public.meal_times (household_id, user_id, meal, day_kind, at)
values (pg_temp.t('hid'), pg_temp.partner(), 'lunch', 'workday', '15:30');
select pg_temp.log('lunch', pg_temp.partner());
select is(pg_temp.due('2026-11-17 16:35', 'auto_confirmed', pg_temp.partner()), null,
  'con el almuerzo a las 15:30, a las 16:35 todavía no');
select is(pg_temp.due('2026-11-17 17:35', 'auto_confirmed', pg_temp.partner()), 'lunch', 'le llega a su hora');
delete from public.meal_times;
delete from public.meal_confirmations;

-- 11-16. El batido en la media mañana (11:00 por defecto)
select pg_temp.shake_need('mid_morning');
select is(pg_temp.due('2026-11-17 10:55', 'shake'), null, 'antes de la hora no hay batido');
delete from public.notification_log;
select set_config('test.e', pg_temp.entry(pg_temp.claim('2026-11-17 11:00'), pg_temp.admin(), 'shake')::text, true);
select is(current_setting('test.e')::jsonb->'items',
  '[{"type": "shake", "meal": "mid_morning", "logged": false}]'::jsonb, 'a las 11:00, el del batido');
select is(pg_temp.entry(pg_temp.claim('2026-11-17 11:10'), pg_temp.admin(), 'shake'), null, 'no se repite');
select is(pg_temp.entry(pg_temp.claim('2026-11-17 11:45'), pg_temp.admin(), 'shake_late'), null,
  'a los 45 min todavía no se recuerda');
select is(pg_temp.entry(pg_temp.claim('2026-11-17 12:00'), pg_temp.admin(), 'shake_late')->>'meal', 'mid_morning',
  '1 h después sigue sin marcar: se recuerda');
select is(pg_temp.due('2026-11-17 11:00', 'shake', pg_temp.partner()), null, 'quien no lo tiene no recibe nada');

-- 17-21. Apuntada sola sin el batido: sí; con el batido marcado: no
select pg_temp.log('mid_morning', pg_temp.admin());
select is(pg_temp.due('2026-11-17 11:00', 'shake'), 'mid_morning', 'apuntada sola sin el batido: avisa');
delete from public.notification_log;
select is(pg_temp.entry(pg_temp.claim('2026-11-17 12:00'), pg_temp.admin(), 'shake_late')->'items'->0->'logged',
  'true'::jsonb, 'el segundo también, y dice que la comida ya está apuntada');
update public.meal_logs set detail = pg_temp.line(0);
select is(pg_temp.due('2026-11-17 12:00', 'shake_late'), 'mid_morning', 'una línea a 0 g no cuenta como tomado');
delete from public.meal_confirmations;
select pg_temp.log('lunch', pg_temp.admin(), false, 'eaten', pg_temp.line(30));
select is(pg_temp.due('2026-11-17 12:00', 'shake_late'), null, 'tomado en otra comida del día: no se recuerda');
select is(pg_temp.due('2026-11-17 11:00', 'shake'), null, 'ni el primero');

-- 22-24. Tomado como añadido
update public.meal_logs set detail = pg_temp.added(pg_temp.t('whey'), 30);
select is(pg_temp.due('2026-11-17 12:00', 'shake_late'), null, 'su whey añadida a mano también cuenta');
update public.meal_logs set detail = pg_temp.added(pg_temp.t('otro'), 30);
select is(pg_temp.due('2026-11-17 12:00', 'shake_late'), 'mid_morning', 'otro alimento añadido no');
update public.meal_logs set detail = pg_temp.line(30, pg_temp.partner());
select is(pg_temp.due('2026-11-17 12:00', 'shake_late'), 'mid_morning', 'el batido de otra persona no cuenta');

-- 25-27. La comida del batido apuntada fuera o saltada
delete from public.meal_confirmations;
select pg_temp.log('mid_morning', pg_temp.admin(), false, 'away');
select is(pg_temp.due('2026-11-17 11:00', 'shake'), null, 'fuera: no se avisa');
delete from public.meal_confirmations;
select pg_temp.log('mid_morning', pg_temp.admin(), false, 'skipped');
select is(pg_temp.due('2026-11-17 11:00', 'shake'), null, 'saltada: tampoco');
select is(pg_temp.due('2026-11-17 12:00', 'shake_late'), null, 'ni 1 h después');

-- 28-29. Movido a la merienda (18:00 por defecto)
delete from public.meal_confirmations;
delete from public.meal_needs;
select pg_temp.shake_need('mid_morning', '{}');
select pg_temp.shake_need('snack');
select is(pg_temp.due('2026-11-17 11:00', 'shake'), null, 'movido: en la media mañana ya no avisa');
select is(pg_temp.due('2026-11-17 18:00', 'shake'), 'snack', 'avisa a la hora de la merienda');

-- 30. Interruptor
select pg_temp.login(pg_temp.admin());
select pg_temp.settings('{"shake_enabled": false}');
reset role;
select is(pg_temp.due('2026-11-17 18:00', 'shake'), null, 'apagado: nada');

-- 31. save_notification_settings: sin las claves no pisa lo guardado
select pg_temp.login(pg_temp.admin());
select pg_temp.settings('{"auto_confirm_enabled": false}');
select pg_temp.settings('{}');
select results_eq(
  $$ select auto_confirm_enabled, shake_enabled from public.notification_settings where user_id = pg_temp.admin() $$,
  $$ values (false, false) $$, 'un cliente viejo no pisa los dos interruptores');

-- 32-33. sync_meal_needs guarda quién tiene el batido; un cliente viejo no manda la clave
select public.sync_meal_needs(pg_temp.t('hid'), current_date, current_date + 1, jsonb_build_array(
  jsonb_build_object('date', current_date, 'meal', 'snack', 'food_ids', '[]'::jsonb, 'dish_ids', '[]'::jsonb,
    'diner_ids', '[]'::jsonb,
    'shake_user_ids', jsonb_build_array(pg_temp.admin(), '99999999-9999-9999-9999-999999999999')),
  jsonb_build_object('date', current_date + 1, 'meal', 'snack', 'food_ids', '[]'::jsonb, 'dish_ids', '[]'::jsonb,
    'diner_ids', '[]'::jsonb)));
select is((select shake_user_ids from public.meal_needs where need_date = current_date), array[pg_temp.admin()],
  'se guarda, solo con gente de la casa');
select is((select shake_user_ids from public.meal_needs where need_date = current_date + 1), '{}'::uuid[],
  'sin la clave queda vacío');

-- 34. Permisos
reset role;
select ok(not has_function_privilege('authenticated', 'private.shake_taken(uuid, uuid, date)', 'execute')
  and not has_function_privilege('anon', 'private.shake_taken(uuid, uuid, date)', 'execute'),
  'private.shake_taken no la ejecuta nadie de fuera');

select * from finish();
rollback;
