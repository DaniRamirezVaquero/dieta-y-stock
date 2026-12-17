begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'otra@test.local');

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

-- Otra casa, para comprobar que su contador va aparte
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_b', public.create_household('Casa B', 'Otra')::text, true);

select pg_temp.login('11111111-1111-1111-1111-111111111111');

-- 1-2. Fuera con texto y origen `google`, con macros: se guardan las cuatro cosas
select lives_ok(
  pg_temp.sql_conf(-1, 'lunch', pg_temp.free('11111111-1111-1111-1111-111111111111', 'normal', 1640,
    '{"status":"away","estimate_text":"Menú del día","estimate_source":"google"}')),
  'fuera con estimación vale'
);
select is(
  (select status::text || ':' || kcal::text || ':' || estimate_text || ':' || estimate_source from public.meal_logs
   where plan_date = current_date - 1 and meal = 'lunch' and user_id = '11111111-1111-1111-1111-111111111111'),
  'away:1640.0:Menú del día:google', 'el log guarda estado, kcal, texto y origen'
);

-- 3-4. Libre a mano sin texto, y libre por tamaños con texto
select lives_ok(
  pg_temp.sql_conf(-2, 'dinner', pg_temp.free('11111111-1111-1111-1111-111111111111', 'normal', 700, '{"estimate_source":"manual"}')),
  'libre a mano sin texto vale'
);
select lives_ok(
  pg_temp.sql_conf(-3, 'dinner', pg_temp.free('11111111-1111-1111-1111-111111111111', 'heavy', 900,
    '{"estimate_text":"Pizza","estimate_source":"sizes"}')),
  'libre por tamaños con texto vale'
);

-- 5-7. Lo que no vale
select throws_ok(
  pg_temp.sql_conf(-4, 'dinner', pg_temp.free('11111111-1111-1111-1111-111111111111', 'normal', 700,
    '{"status":"eaten","away_size":null,"estimate_source":"manual"}')),
  'P0001', 'invalid_confirmation', 'una estimación en un log comido no vale'
);
select throws_ok(
  pg_temp.sql_conf(-4, 'dinner', pg_temp.free('11111111-1111-1111-1111-111111111111', 'normal', 700, '{"estimate_source":"claude"}')),
  'P0001', 'invalid_confirmation', 'origen desconocido no vale'
);
select throws_ok(
  pg_temp.sql_conf(-4, 'dinner', pg_temp.free('11111111-1111-1111-1111-111111111111', 'normal', 700,
    jsonb_build_object('estimate_source', 'google', 'estimate_text', repeat('a', 501)))),
  'P0001', 'invalid_confirmation', 'texto de 501 caracteres no vale'
);

-- 8. Cambiar de tamaños a estimación conserva el texto nuevo
select pg_temp.conf(-5, 'dinner', pg_temp.free('11111111-1111-1111-1111-111111111111', 'heavy', 900));
select public.replace_meal_confirmation(pg_temp.hid(), current_date - 5, 'dinner',
  pg_temp.free('11111111-1111-1111-1111-111111111111', 'normal', 1100, '{"estimate_text":"Dos pizzas","estimate_source":"manual"}'), '[]', null);
select is(
  (select kcal::text || ':' || estimate_text || ':' || estimate_source from public.meal_logs
   where plan_date = current_date - 5 and meal = 'dinner' and user_id = '11111111-1111-1111-1111-111111111111'),
  '1100.0:Dos pizzas:manual', 'replace cambia de tamaños a estimación'
);

-- 9-10. Un usuario no puede llamar al contador ni leerlo
select throws_ok(
  format('select public.claim_meal_estimate(%L, ''m'', 5)', pg_temp.hid()),
  '42501', null, 'authenticated no puede ejecutar claim_meal_estimate'
);
select throws_ok(
  'select count(*) from public.meal_estimate_calls',
  '42501', null, 'authenticated no puede leer meal_estimate_calls'
);

-- 11-15. El contador, como service_role: tope diario por casa y modelo
select set_config('role', 'service_role', true);
create function pg_temp.claim(hid uuid, model text, daily int) returns jsonb language sql as $$
  select public.claim_meal_estimate(hid, model, daily);
$$;
select is(
  (pg_temp.claim(pg_temp.hid(), 'm1', 2)->>'ok') || ':' || (pg_temp.claim(pg_temp.hid(), 'm1', 2)->>'ok'),
  'true:true', 'las dos primeras llamadas del día entran'
);
select is(
  (pg_temp.claim(pg_temp.hid(), 'm1', 2))::text, '{"ok": false, "reason": "daily"}',
  'la tercera da daily'
);
select is(
  (pg_temp.claim(current_setting('test.hid_b')::uuid, 'm1', 2)->>'ok'), 'true', 'otra casa no cuenta'
);
select is(
  (pg_temp.claim(pg_temp.hid(), 'm2', 2)->>'ok'), 'true', 'otro modelo tiene su propio tope'
);
select public.finish_meal_estimate(
  (select max(id) from public.meal_estimate_calls where model = 'm2'), 'ok');
select is(
  (select outcome from public.meal_estimate_calls where model = 'm2'), 'ok', 'finish_meal_estimate apunta el resultado'
);

select * from finish();
rollback;
