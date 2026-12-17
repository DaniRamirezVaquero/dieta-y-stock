begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
insert into public.person_profiles (household_id, user_id, sex, birth_date, height_cm)
  values (current_setting('test.hid')::uuid, auth.uid(), 'male', '1990-05-10', 178);

-- 1. Por defecto, desactivado
select is(
  (select shake_replaces_meal from public.person_profiles where user_id = auth.uid()), false,
  'por defecto el batido no sustituye a la comida'
);

-- 2. La propia persona lo activa y desactiva (grant por columna)
select lives_ok(
  $$ update public.person_profiles set shake_replaces_meal = true where user_id = auth.uid() $$,
  'la propia persona activa el ajuste'
);
select is(
  (select shake_replaces_meal from public.person_profiles where user_id = auth.uid()), true,
  'el ajuste queda guardado'
);

-- 3. No admite nulos
select throws_ok(
  $$ update public.person_profiles set shake_replaces_meal = null where user_id = auth.uid() $$,
  '23502', null, 'el ajuste no admite nulos'
);

select * from finish();
rollback;
