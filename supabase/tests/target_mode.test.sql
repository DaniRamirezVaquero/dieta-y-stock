begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(current_setting('test.hid')::uuid), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');

select pg_temp.login('11111111-1111-1111-1111-111111111111');
insert into public.person_profiles (household_id, user_id, sex, birth_date, height_cm)
values (current_setting('test.hid')::uuid, '11111111-1111-1111-1111-111111111111', 'male', '1996-01-01', 178);

select is((select target_mode from public.person_profiles where user_id = '11111111-1111-1111-1111-111111111111'),
  'manual', 'un perfil sin modo queda en manual');
select lives_ok($$update public.person_profiles set target_mode = 'recommended', target_offer_kcal = 2006
  where user_id = '11111111-1111-1111-1111-111111111111'$$, 'la persona cambia el modo y la oferta');
select throws_ok($$update public.person_profiles set target_mode = 'otro'$$, '23514', null, 'solo recommended o manual');
update public.person_profiles set protein_g_per_kg = 1.80, fat_g_per_kg = 0.82;
select is((select fat_g_per_kg from public.person_profiles where user_id = '11111111-1111-1111-1111-111111111111'),
  0.82::numeric, 'la grasa guarda dos decimales');
select is((select protein_g_per_kg from public.person_profiles where user_id = '11111111-1111-1111-1111-111111111111'),
  1.80::numeric, 'la proteína guarda dos decimales');
select throws_ok($$update public.person_profiles set fat_g_per_kg = 2.01$$, '23514', null, 'el rango de la grasa no cambia');

select pg_temp.login('22222222-2222-2222-2222-222222222222');
update public.person_profiles set target_mode = 'manual' where user_id = '11111111-1111-1111-1111-111111111111';
select is((select target_mode from public.person_profiles where user_id = '11111111-1111-1111-1111-111111111111'),
  'recommended', 'otra persona no cambia el modo');
select is((select target_offer_kcal from public.person_profiles where user_id = '11111111-1111-1111-1111-111111111111'),
  2006, 'ni la oferta');

select * from finish();
rollback;
