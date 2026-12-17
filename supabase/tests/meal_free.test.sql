begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.food(n text) returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110, 'protein_100g', 23,
    'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'butcher', 'default_location', 'fridge', 'is_pantry_staple', false);
$$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.conf(off int, m text, ppl jsonb, ln jsonb default '[]') returns jsonb language sql as $$
  select public.confirm_meal(pg_temp.hid(), current_date + off, m::public.meal_type, ppl, ln, null);
$$;
create function pg_temp.sql_conf(off int, m text, ppl jsonb, ln jsonb default '[]') returns text language sql as $$
  select format('select pg_temp.conf(%s, %L, %L::jsonb, %L::jsonb)', off, m, ppl::text, ln::text)
$$;
create function pg_temp.line(food uuid, grams numeric) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('food_id', food, 'quantity', grams));
$$;
-- Una persona marca su comida libre con un tamaño y los macros que le tocan.
create function pg_temp.free(uid uuid, size text, kcal numeric, extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('user_id', uid, 'status', 'free', 'away_size', size,
    'kcal', kcal, 'protein', 40, 'carbs', 90, 'fat', 35) || extra);
$$;
create function pg_temp.logs(uid uuid) returns bigint language sql as $$
  select count(*) from public.meal_logs where plan_date = current_date - 1 and meal = 'dinner' and user_id = uid;
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid()), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
select set_config('test.pollo', public.save_food(pg_temp.hid(), pg_temp.food('Pollo'), '[]')::text, true);

select pg_temp.login('11111111-1111-1111-1111-111111111111');

-- 1-3. Daniel marca la cena libre copiosa: se guarda como `free`, con su tamaño y sin tocar el stock
select lives_ok(
  pg_temp.sql_conf(-1, 'dinner', pg_temp.free('11111111-1111-1111-1111-111111111111', 'heavy', 900)),
  'marcar la libre copiosa vale'
);
select is(
  (select status::text || ':' || away_size::text || ':' || kcal::text || ':' || from_pot::text from public.meal_logs
   where plan_date = current_date - 1 and meal = 'dinner' and user_id = '11111111-1111-1111-1111-111111111111'),
  'free:heavy:900.0:false', 'el log guarda estado, tamaño, kcal y no viene del táper'
);
select is(
  (select count(*)::int from public.stock_movements m where m.plan_date = current_date - 1 and m.meal = 'dinner'),
  0, 'no sale nada del stock'
);

-- 4-6. Lo que no es una libre válida se rechaza
select throws_ok(
  pg_temp.sql_conf(-2, 'dinner', '[{"user_id":"11111111-1111-1111-1111-111111111111","status":"free","kcal":900}]'::jsonb),
  'P0001', 'invalid_confirmation', 'libre sin tamaño no vale'
);
select throws_ok(
  pg_temp.sql_conf(-2, 'dinner', pg_temp.free('11111111-1111-1111-1111-111111111111', 'heavy', 900),
    pg_temp.line(pg_temp.t('pollo'), 100)),
  'P0001', 'invalid_confirmation', 'libre con alimentos del stock no vale (nadie come)'
);
select throws_ok(
  pg_temp.sql_conf(-2, 'dinner', pg_temp.free('11111111-1111-1111-1111-111111111111', 'heavy', 900,
    '{"status":"eaten"}')),
  'P0001', 'invalid_confirmation', 'comida con tamaño no vale: el CHECK sigue valiendo para el resto'
);

-- 7. Cambiar el tamaño
select lives_ok(
  format('select public.replace_meal_confirmation(%L, current_date - 1, ''dinner'', %L::jsonb, ''[]'', null)',
    pg_temp.hid(), pg_temp.free('11111111-1111-1111-1111-111111111111', 'light', 450)::text),
  'cambiar a ligera vale'
);
select is(
  (select away_size::text || ':' || kcal::text from public.meal_logs
   where plan_date = current_date - 1 and meal = 'dinner' and user_id = '11111111-1111-1111-1111-111111111111'),
  'light:450.0', 'el log lleva el tamaño y las kcal nuevos'
);

-- 8. La pareja marca la suya y cambia la de Daniel: cualquier miembro edita, por persona
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok(
  format($f$
    select pg_temp.conf(-1, 'dinner', %L::jsonb);
    select public.replace_meal_confirmation(%L, current_date - 1, 'dinner', %L::jsonb, '[]', null);
  $f$, pg_temp.free('22222222-2222-2222-2222-222222222222', 'heavy', 800)::text,
    pg_temp.hid(), pg_temp.free('11111111-1111-1111-1111-111111111111', 'heavy', 900)::text),
  'cada miembro marca y edita por persona'
);

-- 9-10. Volver a «Normal» es deshacer: solo esa persona; luego la otra
select public.undo_meal_confirmation(pg_temp.hid(), current_date - 1, 'dinner', '11111111-1111-1111-1111-111111111111');
select is(
  pg_temp.logs('11111111-1111-1111-1111-111111111111') || ':' || pg_temp.logs('22222222-2222-2222-2222-222222222222'),
  '0:1', 'deshacer quita solo el log de esa persona'
);
select public.undo_meal_confirmation(pg_temp.hid(), current_date - 1, 'dinner', '22222222-2222-2222-2222-222222222222');
select is(
  (select count(*)::int from public.meal_confirmations where plan_date = current_date - 1 and meal = 'dinner'),
  0, 'sin logs no queda confirmación'
);

-- 11. resolve_meals no la admite
select throws_ok(
  format('select public.resolve_meals(%L, %L::jsonb)', pg_temp.hid(),
    jsonb_build_array(jsonb_build_object('date', current_date - 3, 'meal', 'dinner',
      'people', pg_temp.free('11111111-1111-1111-1111-111111111111', 'heavy', 900)))::text),
  'P0001', 'invalid_range', 'resolve_meals no admite libre'
);

-- 12. Plazo de 7 días
select throws_ok(
  pg_temp.sql_conf(-8, 'dinner', pg_temp.free('11111111-1111-1111-1111-111111111111', 'heavy', 900)),
  'P0001', 'invalid_confirmation', 'pasados 7 días ya no se marca'
);

select * from finish();
rollback;
