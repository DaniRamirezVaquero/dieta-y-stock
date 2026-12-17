begin;
create extension if not exists pgtap with schema extensions;
select plan(44);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

-- Casa A (admin + pareja) y casa C (intruso)
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid_a', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(current_setting('test.hid_a')::uuid), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);

-- 1-3. RLS activado
select ok((select relrowsecurity from pg_class where oid = 'public.diet_import_jobs'::regclass), 'RLS en diet_import_jobs');
select ok((select relrowsecurity from pg_class where oid = 'public.diet_import_chunks'::regclass), 'RLS en diet_import_chunks');
select ok((select relrowsecurity from pg_class where oid = 'public.gemini_calls'::regclass), 'RLS en gemini_calls');

-- 4-7. Un miembro (no admin) crea el trabajo y el trozo del índice y los ve
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok(
  format($$ insert into public.diet_import_jobs (id, household_id) values ('aaaaaaaa-0000-0000-0000-0000000000b1', %L) $$,
    current_setting('test.hid_a')),
  'miembro crea un trabajo de importación'
);
select lives_ok(
  format($$ insert into public.diet_import_chunks (id, household_id, job_id, kind)
    values ('aaaaaaaa-0000-0000-0000-0000000000c1', %L, 'aaaaaaaa-0000-0000-0000-0000000000b1', 'outline') $$,
    current_setting('test.hid_a')),
  'miembro crea el trozo del índice'
);
select is((select count(*)::int from public.diet_import_jobs), 1, 'miembro ve el trabajo');
select is((select count(*)::int from public.diet_import_chunks where status = 'queued'), 1, 'miembro ve el trozo en cola');

-- 8-10. El cliente solo crea trozos en cola y sin respuesta; no puede actualizarlos
select throws_ok(
  format($$ insert into public.diet_import_chunks (household_id, job_id, kind, status)
    values (%L, 'aaaaaaaa-0000-0000-0000-0000000000b1', 'fixed', 'done') $$, current_setting('test.hid_a')),
  '42501', null, 'no se puede crear un trozo ya hecho'
);
select throws_ok(
  format($$ insert into public.diet_import_chunks (household_id, job_id, kind, answer)
    values (%L, 'aaaaaaaa-0000-0000-0000-0000000000b1', 'fixed', '{}') $$, current_setting('test.hid_a')),
  '42501', null, 'no se puede crear un trozo con respuesta'
);
select throws_ok(
  $$ update public.diet_import_chunks set status = 'done' where id = 'aaaaaaaa-0000-0000-0000-0000000000c1' $$,
  '42501', null, 'authenticated no actualiza trozos (solo la función)'
);

-- 11-12. Borrar el trabajo borra sus trozos
select lives_ok(
  $$ delete from public.diet_import_jobs where id = 'aaaaaaaa-0000-0000-0000-0000000000b1' $$,
  'miembro borra el trabajo'
);
select is((select count(*)::int from public.diet_import_chunks), 0, 'el borrado del trabajo arrastra sus trozos');

-- Se vuelve a crear para el resto de pruebas
insert into public.diet_import_jobs (id, household_id)
  values ('aaaaaaaa-0000-0000-0000-0000000000b2', current_setting('test.hid_a')::uuid);
insert into public.diet_import_chunks (id, household_id, job_id, kind)
  values ('aaaaaaaa-0000-0000-0000-0000000000c2', current_setting('test.hid_a')::uuid, 'aaaaaaaa-0000-0000-0000-0000000000b2', 'outline');

-- 13-17. El intruso (casa C) no ve ni toca lo de A
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.diet_import_jobs), 0, 'intruso no ve trabajos de A');
select is((select count(*)::int from public.diet_import_chunks), 0, 'intruso no ve trozos de A');
select throws_ok(
  format($$ insert into public.diet_import_jobs (household_id) values (%L) $$, current_setting('test.hid_a')),
  '42501', null, 'intruso no crea trabajos en la casa A'
);
select throws_ok(
  format($$ insert into public.diet_import_chunks (household_id, job_id, kind)
    values (%L, 'aaaaaaaa-0000-0000-0000-0000000000b2', 'outline') $$, current_setting('test.hid_a')),
  '42501', null, 'intruso no crea trozos en la casa A'
);
select throws_ok(
  format($$ insert into public.diet_import_chunks (household_id, job_id, kind)
    values (%L, 'aaaaaaaa-0000-0000-0000-0000000000b2', 'outline') $$, current_setting('test.hid_c')),
  '23503', null, 'un trozo de C no puede colgar del trabajo de A (FK compuesta)'
);

-- 18-19. authenticated no toca el registro ni la RPC
select throws_ok(
  format($$ select public.claim_gemini_call('aaaaaaaa-0000-0000-0000-0000000000c2', 'm1', 5, 20, 24, 30, 100) $$),
  '42501', null, 'authenticated no ejecuta claim_gemini_call'
);
select throws_ok($$ select count(*) from public.gemini_calls $$, '42501', null, 'authenticated no lee gemini_calls');

-- 20-30. La RPC, como service_role
reset role;
set local role service_role;
select is((select public.claim_gemini_call('aaaaaaaa-0000-0000-0000-0000000000c2', 'm1', 2, 100, 24, 30, 100)->>'ok'), 'true', 'primera llamada cabe');
select is((select public.claim_gemini_call('aaaaaaaa-0000-0000-0000-0000000000c2', 'm1', 2, 100, 24, 30, 100)->>'ok'), 'true', 'segunda llamada cabe');
select is((select public.claim_gemini_call('aaaaaaaa-0000-0000-0000-0000000000c2', 'm1', 2, 100, 24, 30, 100)->>'reason'), 'rate', 'la tercera pasa del ritmo por minuto');
select ok(
  (select (public.claim_gemini_call('aaaaaaaa-0000-0000-0000-0000000000c2', 'm1', 2, 100, 24, 30, 100)->>'wait_s')::int between 1 and 60),
  'indica cuántos segundos esperar'
);
select is((select count(*)::int from public.gemini_calls where model = 'm1'), 2, 'solo las llamadas aceptadas quedan registradas');

-- El resultado de cada intento se guarda por id, que devuelve la RPC
select set_config('test.call', (select public.claim_gemini_call('aaaaaaaa-0000-0000-0000-0000000000c2', 'm5', 5, 100, 24, 30, 100)->>'call_id'), true);
select ok(current_setting('test.call') ~ '^[0-9]+$', 'la RPC devuelve el id de la llamada');
select lives_ok(
  $$ update public.gemini_calls set outcome = 'timeout', duration_ms = 135000, http_status = null where id = current_setting('test.call')::bigint $$,
  'la función guarda el resultado del intento'
);
select throws_ok(
  $$ update public.gemini_calls set outcome = 'raro' where id = current_setting('test.call')::bigint $$,
  '23514', null, 'solo se admiten los resultados conocidos'
);

-- Cuota diaria del modelo: dos llamadas antiguas (de otro trabajo) ya la agotan
insert into public.gemini_calls (household_id, job_id, chunk_id, model, called_at)
  select current_setting('test.hid_a')::uuid, gen_random_uuid(), gen_random_uuid(), 'm2', now() - interval '2 minutes'
  from generate_series(1, 2);
select is((select public.claim_gemini_call('aaaaaaaa-0000-0000-0000-0000000000c2', 'm2', 5, 2, 24, 30, 100)->>'reason'), 'daily', 'cuota diaria del modelo');

select is((select public.claim_gemini_call('aaaaaaaa-0000-0000-0000-0000000000c2', 'm3', 5, 100, 2, 30, 100)->>'reason'), 'job_budget', 'tope de llamadas por trabajo');
select is((select public.claim_gemini_call('aaaaaaaa-0000-0000-0000-0000000000c2', 'm3', 5, 100, 24, 1, 100)->>'reason'), 'household_daily', 'tope diario por casa');
select throws_ok(
  $$ select public.claim_gemini_call('00000000-0000-0000-0000-000000000000', 'm1', 5, 20, 24, 30, 100) $$,
  'P0001', 'not_found', 'trozo inexistente'
);
select is((select public.claim_gemini_call('aaaaaaaa-0000-0000-0000-0000000000c2', 'm4', 5, 100, 24, 30, 100)->>'ok'), 'true', 'otro modelo tiene su propio ritmo');
select is((select count(*)::int from public.gemini_calls where model = 'm4'), 1, 'cada llamada aceptada inserta exactamente una fila');

-- Tope por casa y modelo: la casa A ya gastó 2 llamadas de m2, así que con tope 2 no cabe otra aunque al modelo le sobre cupo
select is((select public.claim_gemini_call('aaaaaaaa-0000-0000-0000-0000000000c2', 'm2', 5, 100, 24, 30, 2)->>'reason'), 'household_model_daily', 'tope diario por casa y modelo');

-- Otra casa no se ve frenada por el gasto de A en ese modelo
insert into public.diet_import_jobs (id, household_id) values ('cccccccc-0000-0000-0000-0000000000b1', current_setting('test.hid_c')::uuid);
insert into public.diet_import_chunks (id, household_id, job_id, kind)
  values ('cccccccc-0000-0000-0000-0000000000c1', current_setting('test.hid_c')::uuid, 'cccccccc-0000-0000-0000-0000000000b1', 'outline');
select is((select public.claim_gemini_call('cccccccc-0000-0000-0000-0000000000c1', 'm2', 5, 100, 24, 30, 2)->>'ok'), 'true', 'otra casa sí cabe en m2');

-- Día del Pacífico: una llamada de justo antes de la medianoche del Pacífico no cuenta; una de justo después, sí
insert into public.gemini_calls (household_id, job_id, chunk_id, model, called_at)
  select current_setting('test.hid_a')::uuid, gen_random_uuid(), gen_random_uuid(), 'mp',
    (date_trunc('day', now() at time zone 'America/Los_Angeles') at time zone 'America/Los_Angeles') - interval '1 minute';
select is((select public.claim_gemini_call('aaaaaaaa-0000-0000-0000-0000000000c2', 'mp', 5, 1, 24, 30, 100)->>'ok'), 'true', 'la llamada de ayer (hora del Pacífico) no cuenta');
select is((select public.claim_gemini_call('aaaaaaaa-0000-0000-0000-0000000000c2', 'mp', 5, 1, 24, 30, 100)->>'reason'), 'daily', 'la de hoy (hora del Pacífico) sí cuenta');

-- Limpieza al reservar: trabajos de la casa de más de 1 h y llamadas de más de 30 días
insert into public.diet_import_jobs (id, household_id, created_at)
  values ('aaaaaaaa-0000-0000-0000-0000000000b9', current_setting('test.hid_a')::uuid, now() - interval '2 hours');
insert into public.gemini_calls (household_id, job_id, chunk_id, model, called_at)
  values (current_setting('test.hid_a')::uuid, gen_random_uuid(), gen_random_uuid(), 'mold', now() - interval '31 days');
select public.claim_gemini_call('aaaaaaaa-0000-0000-0000-0000000000c2', 'm6', 5, 100, 24, 30, 100);
select is((select count(*)::int from public.diet_import_jobs where id = 'aaaaaaaa-0000-0000-0000-0000000000b9'), 0, 'al reservar se borran los trabajos de más de 1 h');
select is((select count(*)::int from public.gemini_calls where model = 'mold'), 0, 'al reservar se purgan las llamadas de más de 30 días');
select is((select count(*)::int from public.diet_import_jobs where id = 'aaaaaaaa-0000-0000-0000-0000000000b2'), 1, 'el trabajo en curso se conserva');

-- Limpieza al crear un trabajo (como miembro)
insert into public.diet_import_jobs (id, household_id, created_at)
  values ('aaaaaaaa-0000-0000-0000-0000000000b8', current_setting('test.hid_a')::uuid, now() - interval '3 hours');
select pg_temp.login('22222222-2222-2222-2222-222222222222');
insert into public.diet_import_jobs (id, household_id) values ('aaaaaaaa-0000-0000-0000-0000000000b7', current_setting('test.hid_a')::uuid);
select is((select count(*)::int from public.diet_import_jobs where id = 'aaaaaaaa-0000-0000-0000-0000000000b8'), 0, 'al crear un trabajo se borran los de más de 1 h de la casa');
reset role;
set local role service_role;
select lives_ok(
  $$ update public.gemini_calls set outcome = 'too_long' where id = current_setting('test.call')::bigint $$,
  'resultado too_long admitido'
);

-- Trozo de alimentos (foods): el cliente lo crea (como miembro) y un tipo inventado sigue fallando
reset role;
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok(
  format($$ insert into public.diet_import_chunks (household_id, job_id, kind)
    values (%L, 'aaaaaaaa-0000-0000-0000-0000000000b2', 'foods') $$, current_setting('test.hid_a')),
  'miembro crea un trozo de alimentos'
);
select throws_ok(
  format($$ insert into public.diet_import_chunks (household_id, job_id, kind)
    values (%L, 'aaaaaaaa-0000-0000-0000-0000000000b2', 'nope') $$, current_setting('test.hid_a')),
  '23514', null, 'un tipo de trozo inventado sigue fallando'
);

select * from finish();
rollback;
