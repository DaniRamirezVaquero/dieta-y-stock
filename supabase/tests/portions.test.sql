begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'viewer@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

-- Alimento de prueba con macros coherentes; extra permite pisar campos.
create function pg_temp.food(n text, extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110, 'protein_100g', 23,
    'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'butcher', 'default_location', 'fridge',
    'is_pantry_staple', false) || extra;
$$;

-- Casa A (admin + pareja) y casa C (intruso)
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid_a', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(current_setting('test.hid_a')::uuid), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select set_config('test.whey_c', public.save_food(current_setting('test.hid_c')::uuid, pg_temp.food('Whey C'), '[]')::text, true);

-- Alimento whey y perfil del admin
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.whey', public.save_food(current_setting('test.hid_a')::uuid, pg_temp.food('Whey'), '[{"name":"cacito","grams":30}]')::text, true);
insert into public.person_profiles (household_id, user_id, sex, birth_date, height_cm)
  values (current_setting('test.hid_a')::uuid, auth.uid(), 'male', '1990-05-10', 178);

-- 1. El admin cambia sus ajustes de reparto y batido
select lives_ok(
  format($$ update public.person_profiles set lunch_share_pct = 60, shake_enabled = true,
     shake_meal = 'mid_morning', shake_food_id = %L, shake_dose_g = 25 where user_id = auth.uid() $$,
     current_setting('test.whey')),
  'el admin cambia sus ajustes de comidas y batido'
);

-- 2. La pareja no cambia los de Daniel
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select is_empty(
  $$ update public.person_profiles set lunch_share_pct = 40
     where user_id = '11111111-1111-1111-1111-111111111111' returning user_id $$,
  'la pareja no cambia los ajustes de Daniel'
);

-- 3-5. Restricciones del perfil
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(
  format($$ update public.person_profiles set shake_food_id = %L where user_id = auth.uid() $$,
    current_setting('test.whey_c')),
  '23503', null, 'el batido no puede apuntar a un alimento de otra casa'
);
select throws_ok(
  $$ update public.person_profiles set lunch_share_pct = 90 where user_id = auth.uid() $$,
  '23514', null, 'el reparto del almuerzo respeta el rango'
);
select throws_ok(
  $$ update public.person_profiles set shake_meal = 'lunch' where user_id = auth.uid() $$,
  '23514', null, 'el batido solo va en media mañana o merienda'
);

-- 6. Borrar la whey deja el batido sin alimento
select lives_ok(
  format($$ delete from public.foods where id = %L $$, current_setting('test.whey')),
  'se borra el alimento del batido'
);
select is(
  (select shake_food_id from public.person_profiles where user_id = auth.uid()), null,
  'borrar la whey deja shake_food_id a null'
);

-- 8-10. save_food con unidad de ración
select set_config('test.huevo', public.save_food(current_setting('test.hid_a')::uuid,
  pg_temp.food('Huevo', '{"portion_unit":"ud","portion_step_g":"50"}'), '[{"name":"ud","grams":60}]')::text, true);
select is(
  (select fu.name from public.foods f join public.food_units fu on fu.id = f.portion_unit_id
   where f.id = current_setting('test.huevo')::uuid), 'Ud',
  'save_food enlaza la unidad de ración por nombre'
);
select is(
  (select portion_step_g from public.foods where id = current_setting('test.huevo')::uuid), null,
  'con unidad de ración el paso en gramos queda a null'
);
select throws_ok(
  format($$ select public.save_food(%L, pg_temp.food('Pavo', '{"portion_unit":"inexistente"}'), '[]') $$,
    current_setting('test.hid_a')),
  'P0001', 'portion_unit_missing', 'una unidad de ración que no existe da portion_unit_missing'
);

-- 11. Quitar la unidad en otro save_food deja la ración sin unidad (y conserva el paso)
select public.save_food(current_setting('test.hid_a')::uuid,
  pg_temp.food('Huevo', jsonb_build_object('id', current_setting('test.huevo'), 'portion_step_g', '25')), '[]');
select is(
  (select portion_unit_id from public.foods where id = current_setting('test.huevo')::uuid), null,
  'quitar la unidad deja portion_unit_id a null'
);
select is(
  (select portion_step_g from public.foods where id = current_setting('test.huevo')::uuid), 25::numeric,
  'al quitar la unidad se conserva el paso en gramos que llega'
);

-- 12. El paso debe ser positivo
select throws_ok(
  format($$ select public.save_food(%L, pg_temp.food('Cero', '{"portion_step_g":"0"}'), '[]') $$,
    current_setting('test.hid_a')),
  '23514', null, 'el paso de ración debe ser mayor que 0'
);

-- 13. Borrar la unidad de ración deja el alimento sin ella
select set_config('test.lata', public.save_food(current_setting('test.hid_a')::uuid,
  pg_temp.food('Atún', '{"portion_unit":"lata"}'), '[{"name":"lata","grams":80}]')::text, true);
delete from public.food_units where food_id = current_setting('test.lata')::uuid;
select is(
  (select portion_unit_id from public.foods where id = current_setting('test.lata')::uuid), null,
  'borrar la unidad de ración la deja a null en el alimento'
);

-- 14. Borrar un alimento que tiene unidad de ración no da error
select set_config('test.huevo2', public.save_food(current_setting('test.hid_a')::uuid,
  pg_temp.food('Huevo M', '{"portion_unit":"ud"}'), '[{"name":"ud","grams":55}]')::text, true);
select lives_ok(
  format($$ delete from public.foods where id = %L $$, current_setting('test.huevo2')),
  'se borra un alimento con unidad de ración'
);

-- 15. save_food desde otra casa no vale
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok(
  format($$ select public.save_food(%L, pg_temp.food('Colado'), '[]') $$, current_setting('test.hid_a')),
  'P0001', 'not_member', 'save_food exige ser de la casa'
);

-- 16. La unidad de ración se enlaza sin importar mayúsculas
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.pan', public.save_food(current_setting('test.hid_a')::uuid,
  pg_temp.food('Pan', '{"portion_unit":"REBANADA"}'), '[{"name":"rebanada","grams":30}]')::text, true);
select isnt(
  (select portion_unit_id from public.foods where id = current_setting('test.pan')::uuid), null,
  'la unidad de ración se enlaza aunque cambie la capitalización'
);

-- 17-18. La dosis del batido respeta sus límites
select throws_ok(
  $$ update public.person_profiles set shake_dose_g = 4 where user_id = auth.uid() $$,
  '23514', null, 'la dosis del batido no baja de 5 g'
);
select throws_ok(
  $$ update public.person_profiles set shake_dose_g = 101 where user_id = auth.uid() $$,
  '23514', null, 'la dosis del batido no pasa de 100 g'
);

-- 19. Borrar la casa entera arrastra alimentos, unidades y perfiles sin error
reset role;
select lives_ok(
  format($$ delete from public.households where id = %L $$, current_setting('test.hid_a')),
  'borrar el hogar en cascada no falla'
);

select * from finish();
rollback;
