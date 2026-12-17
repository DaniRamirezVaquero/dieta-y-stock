begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

-- La función de tres argumentos desapareció en la fase 32: lo mismo, persona a persona.
create function pg_temp.undo_all(hid uuid, d date, m public.meal_type) returns void
language plpgsql security definer set search_path = '' as $$
declare person uuid;
begin
  if not exists (select 1 from public.meal_confirmations c where c.household_id = hid and c.plan_date = d and c.meal = m) then
    raise exception 'not_found';
  end if;
  for person in select ml.user_id from public.meal_logs ml
    where ml.household_id = hid and ml.plan_date = d and ml.meal = m order by ml.from_pot, ml.user_id loop
    perform public.undo_meal_confirmation(hid, d, m, person);
  end loop;
end;
$$;

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

create function pg_temp.hid_a() returns uuid language sql as $$ select current_setting('test.hid_a')::uuid $$;
-- Hoy en Madrid, como la RPC: todas las fechas del test son relativas.
create function pg_temp.day(off int) returns date language sql as $$
  select (now() at time zone 'Europe/Madrid')::date + off
$$;

-- Una comida del rango: off = días respecto a hoy; ppl = personas.
create function pg_temp.m(off int, meal text, ppl jsonb) returns jsonb language sql as $$
  select jsonb_build_object('date', pg_temp.day(off), 'meal', meal, 'people', ppl)
$$;
-- Las dos personas de la casa con el mismo estado (away lleva tamaño y macros).
create function pg_temp.both(st text) returns jsonb language sql as $$
  select case when st = 'away' then
    '[{"user_id":"11111111-1111-1111-1111-111111111111","status":"away","away_size":"normal","kcal":500,"protein":30,"carbs":50,"fat":10},
      {"user_id":"22222222-2222-2222-2222-222222222222","status":"away","away_size":"normal","kcal":400,"protein":25,"carbs":40,"fat":8}]'::jsonb
  else jsonb_build_array(
    jsonb_build_object('user_id', '11111111-1111-1111-1111-111111111111', 'status', st),
    jsonb_build_object('user_id', '22222222-2222-2222-2222-222222222222', 'status', st)) end
$$;
create function pg_temp.rs(meals jsonb) returns jsonb language sql as $$
  select public.resolve_meals(pg_temp.hid_a(), meals)
$$;
-- SQL de una llamada (para throws_ok).
create function pg_temp.sql_rs(meals jsonb) returns text language sql as $$
  select format('select pg_temp.rs(%L::jsonb)', meals::text)
$$;
create function pg_temp.n_conf(off int) returns int language sql as $$
  select count(*)::int from public.meal_confirmations where household_id = pg_temp.hid_a() and plan_date = pg_temp.day(off)
$$;
create function pg_temp.n_logs(off int) returns int language sql as $$
  select count(*)::int from public.meal_logs where household_id = pg_temp.hid_a() and plan_date = pg_temp.day(off)
$$;

-- Casa A (admin + pareja)
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid_a', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid_a()), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');

-- 1-3. Dos comidas de hace 20 días, las dos personas «away» con macros: sin plazo hacia atrás
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select lives_ok(
  format('select pg_temp.rs(%L::jsonb)', jsonb_build_array(pg_temp.m(-20, 'lunch', pg_temp.both('away')), pg_temp.m(-20, 'dinner', pg_temp.both('away')))::text),
  'un rango de hace 20 días se resuelve'
);
select is(pg_temp.n_conf(-20), 2, 'quedan 2 confirmaciones');
select is(pg_temp.n_logs(-20), 4, 'y 4 registros (2 personas × 2 comidas)');

-- 4. La pareja (no admin) también puede
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok(
  format('select pg_temp.rs(%L::jsonb)', jsonb_build_array(pg_temp.m(-21, 'lunch', pg_temp.both('skipped')))::text),
  'un miembro que no es admin resuelve comidas'
);

-- 5-6. Con una ya confirmada se salta y no cambia sus registros
select is(
  pg_temp.rs(jsonb_build_array(pg_temp.m(-20, 'lunch', pg_temp.both('skipped')), pg_temp.m(-22, 'lunch', pg_temp.both('skipped')))),
  '{"resolved": 1, "already": 1}'::jsonb, 'la ya confirmada cuenta como already y la nueva como resolved'
);
select is(
  (select count(*)::int from public.meal_logs where household_id = pg_temp.hid_a() and plan_date = pg_temp.day(-20)
    and meal = 'lunch' and status = 'away'),
  2, 'los registros de la ya confirmada no cambian'
);

-- 7-8. «Sin registrar» guarda el log sin macros
select lives_ok(
  format('select pg_temp.rs(%L::jsonb)', jsonb_build_array(pg_temp.m(-23, 'lunch', pg_temp.both('unrecorded')))::text),
  '«Sin registrar» se resuelve'
);
select is(
  (select count(*)::int from public.meal_logs where household_id = pg_temp.hid_a() and plan_date = pg_temp.day(-23)
    and status = 'unrecorded' and kcal is null and protein_g is null),
  2, 'sus registros no tienen macros'
);

-- 9. «Saltada» con macros a 0
select lives_ok(
  format('select pg_temp.rs(%L::jsonb)', jsonb_build_array(pg_temp.m(-24, 'dinner',
    '[{"user_id":"11111111-1111-1111-1111-111111111111","status":"skipped","kcal":0,"protein":0,"carbs":0,"fat":0}]'::jsonb))::text),
  '«Saltada» con una sola persona se resuelve'
);

-- 10-11. Un estado que gasta stock no vale y no queda nada (todo o nada: ni la primera comida válida)
select throws_ok(
  pg_temp.sql_rs(jsonb_build_array(pg_temp.m(-30, 'lunch', pg_temp.both('skipped')), pg_temp.m(-31, 'lunch', pg_temp.both('eaten')))),
  'P0001', 'invalid_range', '«eaten» no se admite'
);
select is(pg_temp.n_conf(-30) + pg_temp.n_conf(-31), 0, 'no queda nada de ese intento (atómico)');

-- 12. adjusted
select throws_ok(
  pg_temp.sql_rs(jsonb_build_array(pg_temp.m(-30, 'lunch', pg_temp.both('adjusted')))),
  'P0001', 'invalid_range', '«adjusted» no se admite'
);

-- 13. Mañana
select throws_ok(
  pg_temp.sql_rs(jsonb_build_array(pg_temp.m(1, 'lunch', pg_temp.both('skipped')))),
  'P0001', 'invalid_range', 'una fecha futura no vale'
);

-- 14. away sin away_size (CHECK)
select throws_ok(
  pg_temp.sql_rs(jsonb_build_array(pg_temp.m(-30, 'lunch',
    '[{"user_id":"11111111-1111-1111-1111-111111111111","status":"away","kcal":1,"protein":1,"carbs":1,"fat":1}]'::jsonb))),
  'P0001', 'invalid_range', '«away» sin tamaño rompe el CHECK y da invalid_range'
);

-- 15. Una persona que no es de la casa
select throws_ok(
  pg_temp.sql_rs(jsonb_build_array(pg_temp.m(-30, 'lunch',
    '[{"user_id":"33333333-3333-3333-3333-333333333333","status":"skipped"}]'::jsonb))),
  'P0001', 'invalid_range', 'una persona de otra casa no vale'
);

-- 16. La misma persona dos veces en una comida
select throws_ok(
  pg_temp.sql_rs(jsonb_build_array(pg_temp.m(-30, 'lunch',
    '[{"user_id":"11111111-1111-1111-1111-111111111111","status":"skipped"},
      {"user_id":"11111111-1111-1111-1111-111111111111","status":"skipped"}]'::jsonb))),
  'P0001', 'invalid_range', 'una persona repetida no vale'
);

-- 17-18. 0 y 201 comidas
select throws_ok(pg_temp.sql_rs('[]'::jsonb), 'P0001', 'invalid_range', '0 comidas no vale');
select throws_ok(
  pg_temp.sql_rs((select jsonb_agg(pg_temp.m(-40 - g, 'lunch', pg_temp.both('skipped'))) from generate_series(1, 201) g)),
  'P0001', 'invalid_range', '201 comidas no valen'
);

-- 19. 200 comidas sí
select lives_ok(
  pg_temp.sql_rs((select jsonb_agg(pg_temp.m(-40 - g, 'lunch', pg_temp.both('skipped'))) from generate_series(1, 200) g)),
  '200 comidas valen'
);

-- 20. El intruso no es de la casa A
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok(
  pg_temp.sql_rs(jsonb_build_array(pg_temp.m(-30, 'lunch', pg_temp.both('skipped')))),
  'P0001', 'not_member', 'el intruso no es de la casa A'
);

-- 21. Sin sesión no se puede ni llamar
select set_config('role', 'anon', true);
select throws_ok(
  pg_temp.sql_rs(jsonb_build_array(pg_temp.m(-30, 'lunch', pg_temp.both('skipped')))),
  '42501', null, 'anon no puede ejecutar la RPC'
);

-- 22. Nadie escribe directamente en las confirmaciones
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select throws_ok(
  format($$ insert into public.meal_confirmations (household_id, plan_date, meal) values (%L, %L, 'lunch') $$,
    current_setting('test.hid_a'), pg_temp.day(-50)),
  '42501', null, 'insert directo sin permiso'
);

-- 23-25. Deshacer una comida resuelta de hace 20 días no tiene plazo
select lives_ok(
  format($$ select pg_temp.undo_all(%L, %L, 'lunch') $$, current_setting('test.hid_a'), pg_temp.day(-20)),
  'se deshace una comida resuelta de hace 20 días'
);
select is(pg_temp.n_conf(-20), 1, 'solo queda la cena');
select is(pg_temp.n_logs(-20), 2, 'y los registros de la cena');

select * from finish();
rollback;
