begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.food(n text) returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110, 'protein_100g', 23,
    'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'butcher', 'default_location', 'fridge',
    'is_pantry_staple', false);
$$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.add(who text, food text, day date, meal text, grams numeric, kind text, hid text default 'hid')
returns text language sql as $$
  select format('insert into public.meal_additions (household_id, plan_date, meal, user_id, food_id, grams, kind)
    values (%L, %L, %L, %L, %L, %s, %L)', current_setting('test.' || hid), day, meal, who,
    current_setting('test.' || food), grams, kind)
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.t('hid')), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select set_config('test.food_c', public.save_food(pg_temp.t('hid_c'), pg_temp.food('Pavo C'), '[]')::text, true);
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.whey', public.save_food(pg_temp.t('hid'), pg_temp.food('Whey'), '[]')::text, true);
select set_config('test.pavo', public.save_food(pg_temp.t('hid'), pg_temp.food('Pavo'), '[]')::text, true);

-- 1-2. Un miembro añade un batido para sí y otro, otro día, para su pareja
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok(pg_temp.add('22222222-2222-2222-2222-222222222222', 'whey', '2026-12-05', 'snack', 30, 'shake'), 'añade su batido');
select lives_ok(pg_temp.add('11111111-1111-1111-1111-111111111111', 'whey', '2026-12-06', 'snack', 30, 'shake'), 'añade el de su pareja otro día');

-- 3. Segundo batido de la misma persona y día
select throws_ok(pg_temp.add('22222222-2222-2222-2222-222222222222', 'whey', '2026-12-05', 'dinner', 30, 'shake'),
  '23505', null, 'un solo batido por persona y día');
-- 4. El mismo alimento dos veces en la misma comida
select lives_ok(pg_temp.add('22222222-2222-2222-2222-222222222222', 'pavo', '2026-12-05', 'snack', 40, 'protein'), 'añade pavo');
select throws_ok(pg_temp.add('22222222-2222-2222-2222-222222222222', 'pavo', '2026-12-05', 'snack', 30, 'protein'),
  '23505', null, 'mismo alimento dos veces en la comida');
-- 5. Gramos fuera de rango
select throws_ok(pg_temp.add('22222222-2222-2222-2222-222222222222', 'pavo', '2026-12-05', 'dinner', 0, 'protein'),
  '23514', null, 'grams = 0');
-- 6-7. Otra casa: la persona y el alimento
select throws_ok(pg_temp.add('33333333-3333-3333-3333-333333333333', 'pavo', '2026-12-05', 'dinner', 30, 'protein'),
  '23503', null, 'persona de otra casa');
select throws_ok(pg_temp.add('22222222-2222-2222-2222-222222222222', 'food_c', '2026-12-05', 'dinner', 30, 'protein'),
  '23503', null, 'alimento de otra casa');

-- 8-9. Un intruso no ve nada ni inserta
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is_empty($$ select 1 from public.meal_additions $$, 'un intruso no ve nada');
select throws_ok(pg_temp.add('22222222-2222-2222-2222-222222222222', 'pavo', '2026-12-07', 'dinner', 30, 'protein'),
  '42501', null, 'un intruso no inserta');

-- 10. El miembro cambia los gramos pero no el alimento
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok($$ update public.meal_additions set grams = 60 where kind = 'protein' $$, 'cambia los gramos');
select throws_ok(format($$ update public.meal_additions set food_id = %L where kind = 'protein' $$, current_setting('test.whey')),
  '42501', null, 'no cambia el alimento');

-- 11-13. Mover el batido de comida (fase 46): un miembro sí, alguien de otra casa no, y el alimento sigue sin cambiarse
select lives_ok($$ update public.meal_additions set meal = 'mid_morning'
  where kind = 'shake' and plan_date = '2026-12-05' $$, 'mueve su batido a media mañana');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select lives_ok($$ update public.meal_additions set meal = 'snack' where kind = 'shake' $$, 'un intruso no toca ninguna fila');
reset role;
select is((select meal::text from public.meal_additions where kind = 'shake' and plan_date = '2026-12-05'),
  'mid_morning', 'el batido sigue donde lo dejó su casa');
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select throws_ok(format($$ update public.meal_additions set food_id = %L where kind = 'shake' $$, current_setting('test.pavo')),
  '42501', null, 'no cambia el alimento del batido');

-- Borrar el alimento borra lo añadido
reset role;
delete from public.foods where id = pg_temp.t('pavo');
select is((select count(*)::int from public.meal_additions where kind = 'protein'), 0, 'borrar el alimento quita lo añadido');

-- Mejora 80: la marca de origen
select is((select column_default from information_schema.columns where table_schema = 'public' and table_name = 'meal_additions' and column_name = 'proposed'),
  'false', 'lo añadido no es propuesto por defecto');
select is((select is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'meal_additions' and column_name = 'proposed'),
  'NO', 'proposed no admite nulos');

-- Issue 364: sustituir o acompañar, elegible por fila; null = manda el perfil
select col_is_null('public', 'meal_additions', 'replaces_meal', 'replaces_meal admite nulos');
select col_hasnt_default('public', 'meal_additions', 'replaces_meal', 'replaces_meal no tiene valor por defecto');
select ok(has_column_privilege('authenticated', 'public.meal_additions', 'replaces_meal', 'update'), 'se puede cambiar de idea');

select * from finish();
rollback;
