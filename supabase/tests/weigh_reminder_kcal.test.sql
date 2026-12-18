begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

-- Fase 43 D (recordatorio de pesarse, DESACTIVADO por defecto) y E (corrección de kcal del perfil).
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.admin() returns uuid language sql as $$ select '11111111-1111-1111-1111-111111111111'::uuid $$;
create function pg_temp.partner() returns uuid language sql as $$ select '22222222-2222-2222-2222-222222222222'::uuid $$;
create function pg_temp.claim(local_ts text) returns jsonb language sql as $$
  select public.claim_due_notifications((local_ts::timestamp) at time zone 'Europe/Madrid');
$$;
create function pg_temp.entry(res jsonb, uid uuid, k text) returns jsonb language sql as $$
  select e from jsonb_array_elements(res) e where e->>'user_id' = uid::text and e->>'kind' = k limit 1;
$$;
-- ¿Toca el aviso `weigh` a esa hora local? Olvida lo ya avisado.
create function pg_temp.due(local_ts text, uid uuid default pg_temp.admin()) returns boolean language plpgsql as $$
begin
  delete from public.notification_log;
  return pg_temp.entry(pg_temp.claim(local_ts), uid, 'weigh') is not null;
end;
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

reset role;
insert into public.person_profiles (household_id, user_id, sex, birth_date, height_cm)
values (pg_temp.t('hid'), pg_temp.admin(), 'male', '1990-05-10', 178);
insert into public.push_subscriptions (household_id, user_id, endpoint, p256dh, auth)
values (pg_temp.t('hid'), pg_temp.admin(), 'https://push.test/admin', repeat('p', 40), repeat('a', 20)),
  (pg_temp.t('hid'), pg_temp.partner(), 'https://push.test/pareja', repeat('p', 40), repeat('a', 20));
delete from public.meal_needs;
delete from public.notification_log;

-- 1-4. Sin guardar nada y con ajustes guardados sin las claves nuevas: apagado, con las horas por defecto.
select is(pg_temp.due('2026-11-17 07:00'), false, 'sin fila de ajustes no hay recordatorio (apagado por defecto)');
select pg_temp.login(pg_temp.admin());
select pg_temp.settings('{}');
reset role;
select is((select weigh_enabled from public.notification_settings where user_id = pg_temp.admin()), false,
  'una fila nueva nace con el recordatorio apagado');
select is((select weigh_weekday_time from public.notification_settings where user_id = pg_temp.admin()), time '07:00',
  'laborables a las 7:00 por defecto');
select is((select weigh_weekend_time from public.notification_settings where user_id = pg_temp.admin()), time '08:30',
  'fines de semana a las 8:30 por defecto');
select is(pg_temp.due('2026-11-17 07:00'), false, 'apagado: no sale a su hora');

-- 5-9. Activado: martes 7:00 (laborable) sí; fuera de su ventana o a la hora del fin de semana no.
select pg_temp.login(pg_temp.admin());
select pg_temp.settings('{"weigh_enabled": true}');
reset role;
select is(pg_temp.due('2026-11-17 07:00'), true, 'activado: sale el martes a las 7:00');
select is(pg_temp.due('2026-11-17 06:55'), false, 'no antes de su hora');
select is(pg_temp.due('2026-11-17 07:35'), false, 'ni pasada la ventana de 30 min');
select is(pg_temp.due('2026-11-17 08:30'), false, 'un laborable no usa la hora del fin de semana');
select is(pg_temp.due('2026-11-21 08:30'), true, 'el sábado sale a las 8:30');

-- 10. El sábado no sale a la hora de los laborables; el domingo sí a la del fin de semana.
select is(pg_temp.due('2026-11-21 07:00'), false, 'el sábado no sale a la hora de los laborables');
select is(pg_temp.due('2026-11-22 08:30'), true, 'el domingo sí sale a las 8:30');

-- 11-12. Una sola vez; con pesaje de hoy no sale.
delete from public.notification_log;
select pg_temp.claim('2026-11-17 07:00');
select is(pg_temp.entry(pg_temp.claim('2026-11-17 07:05'), pg_temp.admin(), 'weigh'), null, 'idempotente: no se repite');
insert into public.body_measurements (household_id, user_id, measured_on, source, weight_kg)
values (pg_temp.t('hid'), pg_temp.admin(), '2026-11-17', 'manual', 80);
select is(pg_temp.due('2026-11-17 07:00'), false, 'con pesaje de ese día no sale');
select is(pg_temp.due('2026-11-18 07:00'), true, 'otro día sin pesaje, sí');

-- 13. Es por persona: la pareja no lo activó.
select is(pg_temp.due('2026-11-18 07:00', pg_temp.partner()), false, 'la pareja no lo tiene activado');

-- 14. Un guardado de un cliente viejo (sin las claves) no lo apaga ni lo cambia; las horas editables sí se guardan.
select pg_temp.login(pg_temp.admin());
select pg_temp.settings('{"weigh_weekday_time": "06:30"}');
select pg_temp.settings('{}');
reset role;
select is((select weigh_enabled from public.notification_settings where user_id = pg_temp.admin()), true,
  'guardar sin las claves nuevas no pisa lo guardado');
select is(pg_temp.due('2026-11-19 06:30'), true, 'la hora editada de los laborables manda');

-- E. Corrección de kcal: la propia persona la cambia; la pareja (no admin) no; el CHECK limita el rango.
select pg_temp.login(pg_temp.admin());
update public.person_profiles set kcal_correction = -126, kcal_correction_on = '2026-11-17', kcal_proposal_on = '2026-11-17'
where user_id = pg_temp.admin();
select is((select kcal_correction from public.person_profiles where user_id = pg_temp.admin()), (-126)::smallint,
  'la propia persona guarda su corrección');
select pg_temp.login(pg_temp.partner());
update public.person_profiles set kcal_correction = 100 where user_id = pg_temp.admin();
select is((select kcal_correction from public.person_profiles where user_id = pg_temp.admin()), (-126)::smallint,
  'otra persona no la cambia');
select pg_temp.login(pg_temp.admin());
select throws_ok($$update public.person_profiles set kcal_correction = 600 where user_id = '11111111-1111-1111-1111-111111111111'$$,
  '23514', null, 'la corrección tiene tope de ±500');
update public.person_profiles set kcal_correction = 0, kcal_correction_on = null where user_id = pg_temp.admin();
select is((select kcal_correction_on from public.person_profiles where user_id = pg_temp.admin()), null::date,
  'quitar la corrección la deja en 0 y sin fecha');

select * from finish();
rollback;
