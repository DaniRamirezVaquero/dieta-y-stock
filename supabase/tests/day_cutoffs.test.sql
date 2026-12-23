-- Mejora 102: inicio del día por persona (day_cutoffs + save_day_cutoff).
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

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

select lives_ok($$ select public.save_day_cutoff(pg_temp.hid(), '22222222-2222-2222-2222-222222222222', '03:00') $$,
  'cada persona guarda el suyo');
select lives_ok($$ select public.save_day_cutoff(pg_temp.hid(), '22222222-2222-2222-2222-222222222222', '05:00') $$,
  'y lo cambia');
select is((select starts_at from public.day_cutoffs where user_id = '22222222-2222-2222-2222-222222222222'),
  '05:00'::time, 'queda el último, en una sola fila');
select throws_ok($$ select public.save_day_cutoff(pg_temp.hid(), '22222222-2222-2222-2222-222222222222', '07:00') $$,
  '23514', null, 'no pasa de las 06:00');
select throws_ok($$ select public.save_day_cutoff(pg_temp.hid(), '11111111-1111-1111-1111-111111111111', '03:00') $$,
  '42501', null, 'la pareja no toca el del admin');

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select lives_ok($$ select public.save_day_cutoff(pg_temp.hid(), '22222222-2222-2222-2222-222222222222', '02:00') $$,
  'el admin puede cambiar el de la pareja');
select is((select count(*)::int from public.day_cutoffs), 1, 'un miembro ve los de su casa');

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select public.create_household('Casa C', 'Intruso');
select is((select count(*)::int from public.day_cutoffs), 0, 'otra casa no los ve');
select throws_ok($$ select public.save_day_cutoff(pg_temp.hid(), '22222222-2222-2222-2222-222222222222', '03:00') $$,
  '42501', null, 'ni los escribe');

select * from finish();
rollback;
