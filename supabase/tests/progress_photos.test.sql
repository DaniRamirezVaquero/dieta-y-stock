begin;
create extension if not exists pgtap with schema extensions;
select plan(22);
-- Storage prohíbe el DELETE directo salvo con este ajuste (en la API lo hace el propio servicio).
select set_config('storage.allow_delete_query', 'true', true);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Admin')::text, true);
select set_config('test.code', public.get_invite_code(current_setting('test.hid')::uuid), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);

-- La pareja apunta unas medidas con perímetros nuevos y sube una foto vinculada a ellas.
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok(
  format($$ insert into public.body_measurements (household_id, user_id, measured_on, weight_kg, chest_cm, biceps_right_cm,
     biceps_left_cm, quad_right_cm, quad_left_cm, glute_cm) values (%L, auth.uid(), '2026-12-14', 61.5, 90, 28, 27.5, 52, 51.5, 95) $$,
    current_setting('test.hid')),
  'los perímetros nuevos se guardan'
);
select throws_ok(
  format($$ insert into public.body_measurements (household_id, user_id, measured_on, weight_kg, chest_cm)
     values (%L, auth.uid(), '2026-12-15', 61.5, 5) $$, current_setting('test.hid')),
  '23514', null, 'el perímetro tiene CHECK de rango'
);
select set_config('test.mid', (select id::text from public.body_measurements where measured_on = '2026-12-14'), true);
select lives_ok(
  format($$ insert into public.progress_photos (household_id, user_id, taken_on, pose, storage_path, measurement_id)
     values (%L, auth.uid(), '2026-12-14', 'front', %L, %L) $$,
    current_setting('test.hid'), current_setting('test.hid') || '/22222222-2222-2222-2222-222222222222/2026-12-14/front.jpg',
    current_setting('test.mid')),
  'la pareja sube los metadatos de su foto'
);
select lives_ok(
  format($$ insert into storage.objects (bucket_id, name, owner_id) values ('progress-photos', %L, auth.uid()::text) $$,
    current_setting('test.hid') || '/22222222-2222-2222-2222-222222222222/2026-12-14/front.jpg'),
  'la pareja sube su foto a su ruta'
);
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, owner_id) values ('progress-photos', %L, auth.uid()::text) $$,
    current_setting('test.hid') || '/11111111-1111-1111-1111-111111111111/2026-12-14/front.jpg'),
  '42501', null, 'no sube a la ruta de otra persona'
);
select throws_ok(
  format($$ insert into public.progress_photos (household_id, user_id, taken_on, pose, storage_path)
     values (%L, '11111111-1111-1111-1111-111111111111', '2026-12-14', 'side', 'x') $$, current_setting('test.hid')),
  '42501', null, 'no apunta una foto a nombre de otra persona'
);
select is((select count(*)::int from public.progress_photos), 1, 'la pareja ve sus metadatos');
select is((select count(*)::int from storage.objects where bucket_id = 'progress-photos'), 1, 'la pareja ve su foto');

-- El admin: no ve fotos ni metadatos, pero sí las medidas (con los perímetros nuevos).
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is((select count(*)::int from public.progress_photos), 0, 'el admin no ve los metadatos de las fotos de la pareja');
select is((select count(*)::int from storage.objects where bucket_id = 'progress-photos'), 0, 'el admin no ve las fotos de la pareja');
select is((select chest_cm from public.body_measurements where measured_on = '2026-12-14'), 90.0, 'el admin sí ve las medidas de la pareja');
select is_empty(
  $$ delete from public.progress_photos returning id $$,
  'el admin no borra los metadatos de la pareja'
);
select is_empty(
  $$ delete from storage.objects where bucket_id = 'progress-photos' returning name $$,
  'el admin no borra la foto de la pareja'
);
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, owner_id) values ('progress-photos', %L, auth.uid()::text) $$,
    current_setting('test.hid') || '/22222222-2222-2222-2222-222222222222/2026-12-20/front.jpg'),
  '42501', null, 'el admin no sube fotos a la ruta de la pareja'
);
-- Al admin tampoco le sirve el UPDATE de vinculación sobre fotos ajenas.
select is_empty(
  $$ update public.progress_photos set measurement_id = null returning id $$,
  'el admin no cambia la vinculación de la pareja'
);

-- Otra casa: nada.
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.progress_photos), 0, 'otra casa no ve metadatos');
select is((select count(*)::int from storage.objects where bucket_id = 'progress-photos'), 0, 'otra casa no ve fotos');

-- La pareja vuelve: puede borrar. Y borrar las medidas deja la foto sin vincular.
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok($$ delete from public.body_measurements where measured_on = '2026-12-14' $$, 'borrar las medidas no falla por la foto');
select is((select measurement_id from public.progress_photos limit 1), null, 'la foto queda sin vincular');
select is((select count(*)::int from public.progress_photos), 1, 'y la foto sigue ahí');
select lives_ok(
  $$ delete from storage.objects where bucket_id = 'progress-photos' $$, 'la pareja borra su foto');
select is((select count(*)::int from storage.objects where bucket_id = 'progress-photos'), 0, 'la foto ya no está');
-- La fecha de próxima revisión es de la propia persona (o el admin, como el resto del perfil).
select finish();
rollback;
