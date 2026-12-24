begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.save(who text) returns text language sql as $$
  select format($q$insert into public.day_compensations (household_id, user_id, plan_date, choice, compensation)
    values (%L, %L, '2027-01-10', 'accepted', %L::jsonb)$q$, current_setting('test.hid'), who,
    '{"targetKcal": 1907, "forecastKcal": 2600, "meals": [{"meal": "dinner", "optionId": "o1", "dropped": false,
      "before": {"kcal": 661}, "lines": [{"ingredientId": "i1", "foodId": "f1", "grams": 40, "fromGrams": 90, "units": null}]}]}')
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid()), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Ana');

select lives_ok(pg_temp.save('22222222-2222-2222-2222-222222222222'), 'cada persona guarda lo suyo');
select throws_ok(pg_temp.save('11111111-1111-1111-1111-111111111111'), '42501', null, 'no guarda por la otra');
select is((select count(*)::int from public.day_compensations), 1, 've su fila');
select is((select count(*)::int from public.lightened_meals(pg_temp.hid(), '2027-01-10', '2027-01-10')), 0,
  'la función no devuelve lo propio');

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is((select count(*)::int from public.day_compensations), 0, 'ni el admin ve la fila de la otra persona');
select is_empty($$update public.day_compensations set choice = 'rejected' returning 1$$, 'ni la cambia');
select is_empty($$delete from public.day_compensations returning 1$$, 'ni la borra');
select results_eq(
  $$select meal, option_id, dropped, lines from public.lightened_meals(pg_temp.hid(), '2027-01-10', '2027-01-10')$$,
  $$values ('dinner', 'o1', false, '[{"ingredientId": "i1", "foodId": "f1", "grams": 40, "units": null}]'::jsonb)$$,
  'de la otra persona solo llegan comida y gramos, sin cifras ni motivo');
select is((select user_id from public.lightened_meals(pg_temp.hid(), '2027-01-10', '2027-01-10')),
  '22222222-2222-2222-2222-222222222222'::uuid, 'y de quién son');
select is((select count(*)::int from public.lightened_meals(pg_temp.hid(), '2027-01-11', '2027-01-11')), 0,
  'solo las fechas pedidas');

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.lightened_meals(pg_temp.hid(), '2027-01-10', '2027-01-10')), 0,
  'fuera de la casa no se ve nada');
select throws_ok(pg_temp.save('33333333-3333-3333-3333-333333333333'), '42501', null, 'ni se escribe en ella');

-- Cena ligera (issue 169): lo que se cena en su lugar llega sin cifras ni motivo; la marca es solo de cenas.
select pg_temp.login('22222222-2222-2222-2222-222222222222');
update public.day_compensations set compensation = '{"targetKcal": 1907, "meals": [{"meal": "dinner", "optionId": "o1",
  "dropped": false, "lines": [], "before": {"kcal": 600}, "after": {"kcal": 220},
  "light": {"name": "Yogur", "kcal": 220, "items": [{"foodId": "f9", "grams": 250, "units": 2, "kcal": 220}]}}]}';
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is((select light from public.lightened_meals(pg_temp.hid(), '2027-01-10', '2027-01-10')),
  '{"name": "Yogur", "items": [{"foodId": "f9", "grams": 250, "units": 2}]}'::jsonb,
  'de la cena ligera ajena solo llegan nombre, alimentos y gramos');

select lives_ok($$insert into public.own_options (household_id, meal, name, light_dinner)
  values (pg_temp.hid(), 'dinner', 'Yogur con fruta', true)$$, 'un miembro marca una cena como ligera');
select is((select light_dinner from public.own_options where name = 'Yogur con fruta'), true, 'y queda marcada');
select throws_ok($$insert into public.own_options (household_id, meal, name, light_dinner)
  values (pg_temp.hid(), 'lunch', 'Otra', true)$$, '23514', null, 'solo en la cena');
select lives_ok($$insert into public.own_options (household_id, meal, name)
  values (pg_temp.hid(), 'lunch', 'Sin marca')$$, 'sin indicarla, como antes');
select is((select light_dinner from public.own_options where name = 'Sin marca'), false, 'por defecto no está marcada');

select set_config('role', 'anon', true);
select throws_ok($$select * from public.lightened_meals(pg_temp.hid(), '2027-01-10', '2027-01-10')$$, '42501', null,
  'sin sesión no hay función');

select * from finish();
rollback;
