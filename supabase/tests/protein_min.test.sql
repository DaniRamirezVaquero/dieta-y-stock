begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select public.create_household('Casa C', 'Intruso');

select pg_temp.login('11111111-1111-1111-1111-111111111111');
insert into public.person_profiles (household_id, user_id, sex, birth_date, height_cm)
  values (current_setting('test.hid')::uuid, auth.uid(), 'male', '1990-05-10', 178);

-- 1. Sin la columna, el mínimo es 1,6
select is(
  (select protein_min_g_per_kg from public.person_profiles where user_id = auth.uid()), 1.6,
  'el mínimo por defecto es 1,6 g/kg'
);

-- 2. Un objetivo bajo (1,4) con su mínimo explícito (1,4) es válido; el mínimo no puede pasarlo
select lives_ok(
  $$ update public.person_profiles set protein_g_per_kg = 1.4, protein_min_g_per_kg = 1.4 where user_id = auth.uid() $$,
  'el mínimo puede igualar un objetivo de 1,4'
);
select throws_ok(
  $$ update public.person_profiles set protein_min_g_per_kg = 1.5 where user_id = auth.uid() $$,
  '23514', null, 'el mínimo no pasa del objetivo'
);

-- 3. Rango
select throws_ok(
  $$ update public.person_profiles set protein_min_g_per_kg = 0.7 where user_id = auth.uid() $$,
  '23514', null, 'el mínimo respeta el rango (0,8 a 3,5)'
);

-- 4. La propia persona lo actualiza
select lives_ok(
  $$ update public.person_profiles set protein_g_per_kg = 2.0, protein_min_g_per_kg = 1.8 where user_id = auth.uid() $$,
  'la propia persona actualiza su mínimo'
);

-- 5. #329: en Recomendado la proteína sale con dos decimales (1,76) y el mínimo se recorta a ese valor;
-- guardarlo no puede fallar por redondeo ni quedar por encima del objetivo.
select lives_ok(
  $$ update public.person_profiles set protein_g_per_kg = 1.76, protein_min_g_per_kg = 1.76 where user_id = auth.uid() $$,
  'el mínimo recortado a la proteína recomendada (1,76) se guarda'
);
select is(
  (select protein_min_g_per_kg from public.person_profiles where user_id = auth.uid()), 1.76,
  'el mínimo se guarda tal cual (1,76), sin redondear a 1,8'
);

-- 6. Otra casa no cambia nada
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is_empty(
  $$ update public.person_profiles set protein_min_g_per_kg = 1.0 where user_id = '11111111-1111-1111-1111-111111111111' returning user_id $$,
  'un miembro de otra casa no cambia el mínimo'
);

select * from finish();
rollback;
