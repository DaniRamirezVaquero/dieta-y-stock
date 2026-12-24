-- Fase 99 (issue 115): revisiones de progreso. Solo la propia persona; ni el admin ni la pareja ni otra casa.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Admin')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid()), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');

select lives_ok($$ insert into public.progress_reviews (household_id, user_id, reviewed_on, hunger, note)
  values (pg_temp.hid(), '22222222-2222-2222-2222-222222222222', '2026-12-10', 3, 'Con hambre') $$,
  'cada persona guarda la suya');
select lives_ok($$ insert into public.progress_reviews (household_id, user_id, reviewed_on, hunger)
  values (pg_temp.hid(), '22222222-2222-2222-2222-222222222222', '2026-12-10', 2)
  on conflict (household_id, user_id, reviewed_on) do update set hunger = excluded.hunger $$,
  'y la corrige el mismo día');
select is((select hunger::int from public.progress_reviews), 2, 'queda una fila con lo último');
select throws_ok($$ insert into public.progress_reviews (household_id, user_id, reviewed_on, energy)
  values (pg_temp.hid(), '22222222-2222-2222-2222-222222222222', '2026-12-11', 4) $$,
  '23514', null, 'los niveles van de 1 a 3');
select throws_ok($$ insert into public.progress_reviews (household_id, user_id, reviewed_on, note)
  values (pg_temp.hid(), '22222222-2222-2222-2222-222222222222', '2026-12-11', repeat('a', 1001)) $$,
  '23514', null, 'la nota no pasa de 1000 caracteres');

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is((select count(*)::int from public.progress_reviews), 0, 'el admin no ve las de la pareja');
select throws_ok($$ insert into public.progress_reviews (household_id, user_id, reviewed_on)
  values (pg_temp.hid(), '22222222-2222-2222-2222-222222222222', '2026-12-12') $$,
  '42501', null, 'ni las crea en su nombre');
update public.progress_reviews set hunger = 1;
delete from public.progress_reviews;

select pg_temp.login('22222222-2222-2222-2222-222222222222');
select is((select hunger::int from public.progress_reviews), 2, 'ni las edita ni las borra');

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select public.create_household('Casa C', 'Intruso');
select is((select count(*)::int from public.progress_reviews), 0, 'otra casa no las ve');
select throws_ok($$ insert into public.progress_reviews (household_id, user_id, reviewed_on)
  values (pg_temp.hid(), '33333333-3333-3333-3333-333333333333', '2026-12-12') $$,
  '42501', null, 'ni escribe en una casa que no es la suya');

set local role anon;
select throws_ok($$ select count(*) from public.progress_reviews $$, '42501', null, 'sin sesión no se lee nada');

select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok($$ delete from public.progress_reviews $$, 'cada persona borra la suya');
select is((select count(*)::int from public.progress_reviews), 0, 'y desaparece');

select * from finish();
rollback;
