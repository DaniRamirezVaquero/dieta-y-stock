-- #339: cada persona decide si comparte su progreso en casa (shares_progress + set_progress_sharing).
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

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

select is((select count(*)::int from public.household_members where shares_progress), 2, 'de inicio comparten los dos');

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select lives_ok($$ insert into public.body_measurements (household_id, user_id, measured_on, weight_kg)
  values (pg_temp.hid(), '22222222-2222-2222-2222-222222222222', '2026-10-24', 60) $$, 'el admin apunta a quien comparte');

select pg_temp.login('22222222-2222-2222-2222-222222222222');
select is(public.set_progress_sharing(pg_temp.hid(), false), false, 'la pareja deja de compartir');

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is((select shares_progress from public.household_members where user_id = '11111111-1111-1111-1111-111111111111'),
  true, 'solo cambia lo suyo');
select throws_ok($$ update public.household_members set shares_progress = true $$, '42501', null,
  'el admin no lo cambia por otra persona');
select throws_ok($$ insert into public.body_measurements (household_id, user_id, measured_on, weight_kg)
  values (pg_temp.hid(), '22222222-2222-2222-2222-222222222222', '2026-10-25', 60) $$, '42501', null,
  'el admin ya no le apunta medidas');
select is_empty($$ update public.body_measurements set weight_kg = 59
  where user_id = '22222222-2222-2222-2222-222222222222' returning id $$, 'ni las cambia');
select is_empty($$ delete from public.body_measurements
  where user_id = '22222222-2222-2222-2222-222222222222' returning id $$, 'ni las borra');
select isnt_empty($$ select 1 from public.body_measurements
  where user_id = '22222222-2222-2222-2222-222222222222' $$, 'siguen legibles para calcular raciones y compra');

select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok($$ insert into public.body_measurements (household_id, user_id, measured_on, weight_kg)
  values (pg_temp.hid(), auth.uid(), '2026-10-25', 60) $$, 'la propia persona sigue apuntando');
select throws_ok($$ select public.set_progress_sharing(pg_temp.hid(), null) $$, 'P0001', 'invalid_value', 'no admite null');

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok($$ select public.set_progress_sharing(pg_temp.hid(), false) $$, 'P0001', 'not_member', 'alguien de fuera no puede');

select * from finish();
rollback;
