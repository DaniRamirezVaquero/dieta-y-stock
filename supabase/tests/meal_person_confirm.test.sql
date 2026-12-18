-- Fase 25B: confirmación y deshacer por persona. A = Daniel (admin), B = la pareja.
begin;
create extension if not exists pgtap with schema extensions;
select plan(61);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.a() returns uuid language sql as $$ select '11111111-1111-1111-1111-111111111111'::uuid $$;
create function pg_temp.b() returns uuid language sql as $$ select '22222222-2222-2222-2222-222222222222'::uuid $$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.food(n text) returns uuid language sql as $$
  select public.save_food(pg_temp.hid(), jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110,
    'protein_100g', 23, 'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'butcher', 'default_location', 'fridge',
    'is_pantry_staple', false), '[]');
$$;
create function pg_temp.stock(food uuid, grams numeric) returns uuid language sql as $$
  select public.add_stock(pg_temp.hid(), jsonb_build_object('food_id', food, 'quantity', grams,
    'location', 'fridge', 'kind', 'entry', 'opened', true));
$$;
create function pg_temp.qty(item uuid) returns numeric language sql as $$
  select coalesce(sum(m.delta), 0) from public.stock_movements m where m.item_id = item;
$$;
-- Raciones preparadas que quedan de un plato, y cuántos envases.
create function pg_temp.servings(dish uuid) returns numeric language sql as $$
  select coalesce(sum(m.delta), 0) from public.stock_movements m
  join public.stock_items s on s.id = m.item_id where s.dish_id = dish;
$$;
create function pg_temp.dish_items(dish uuid) returns int language sql as $$
  select count(*)::int from public.stock_items s where s.dish_id = dish;
$$;
create function pg_temp.p(who uuid, st text default 'eaten', extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('user_id', who, 'status', st)
    || case when st = 'away' then '{"away_size":"normal"}'::jsonb else '{}'::jsonb end || extra;
$$;
-- Línea de un alimento o de un plato; owner null = de la comida.
create function pg_temp.f(food uuid, grams numeric, owner uuid default null) returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('food_id', food, 'quantity', grams, 'user_id', owner));
$$;
create function pg_temp.d(dish uuid, n numeric, owner uuid default null) returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('dish_id', dish, 'quantity', n, 'user_id', owner));
$$;
create function pg_temp.ck(dish uuid, n int default 4) returns jsonb language sql as $$
  select jsonb_build_object('dish_id', dish, 'servings', n, 'location', 'fridge');
$$;
create function pg_temp.conf(off int, m text, ppl jsonb, ln jsonb default '[]', ck jsonb default null)
returns jsonb language sql as $$
  select public.confirm_meal(pg_temp.hid(), current_date + off, m::public.meal_type, ppl, ln, ck);
$$;
create function pg_temp.sql_conf(off int, m text, ppl jsonb, ln jsonb default '[]', ck jsonb default null)
returns text language sql as $$
  select format('select pg_temp.conf(%s, %L, %L::jsonb, %L::jsonb, %L::jsonb)', off, m, ppl::text, ln::text, ck::text);
$$;
create function pg_temp.undo(off int, m text, who uuid) returns void language sql as $$
  select public.undo_meal_confirmation(pg_temp.hid(), current_date + off, m::public.meal_type, who);
$$;
create function pg_temp.sql_undo(off int, m text, who uuid) returns text language sql as $$
  select format('select pg_temp.undo(%s, %L, %L)', off, m, who);
$$;
create function pg_temp.logs(off int, m text) returns int language sql as $$
  select count(*)::int from public.meal_logs
  where household_id = pg_temp.hid() and plan_date = current_date + off and meal = m::public.meal_type;
$$;
create function pg_temp.confs(off int, m text) returns int language sql as $$
  select count(*)::int from public.meal_confirmations
  where household_id = pg_temp.hid() and plan_date = current_date + off and meal = m::public.meal_type;
$$;

select pg_temp.login(pg_temp.a());
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid()), true);
select pg_temp.login(pg_temp.b());
select public.join_household(current_setting('test.code'), 'Pareja');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select public.create_household('Casa C', 'Intruso');

reset role;
insert into public.dishes (id, household_id, name, batch_friendly)
select ('aaaaaaaa-0000-0000-0000-00000000000' || n)::uuid, pg_temp.hid(), 'Tanda ' || n, true
from generate_series(1, 7) n;
select set_config('test.d' || n, 'aaaaaaaa-0000-0000-0000-00000000000' || n, true) from generate_series(1, 7) n;

select pg_temp.login(pg_temp.a());
select set_config('test.pollo', pg_temp.food('Pollo')::text, true);
select set_config('test.olla', pg_temp.food('Cebolla')::text, true);
select set_config('test.pollo_item', pg_temp.stock(pg_temp.t('pollo'), 5000)::text, true);
select set_config('test.olla_item', pg_temp.stock(pg_temp.t('olla'), 5000)::text, true);

-- 1. Cada persona con su salida: deshacer una solo devuelve lo suyo
select pg_temp.conf(0, 'breakfast', jsonb_build_array(pg_temp.p(pg_temp.a())),
  jsonb_build_array(pg_temp.f(pg_temp.t('pollo'), 100, pg_temp.a())));
select is(pg_temp.qty(pg_temp.t('pollo_item')), 4900::numeric, '1: sale lo de A');
select is(
  (select m.for_user from public.stock_movements m where m.plan_date = current_date and m.meal = 'breakfast'),
  pg_temp.a(), '1: la salida es de A');
select pg_temp.login(pg_temp.b());
select lives_ok(
  pg_temp.sql_conf(0, 'breakfast', jsonb_build_array(pg_temp.p(pg_temp.b())),
    jsonb_build_array(pg_temp.f(pg_temp.t('pollo'), 60, pg_temp.b()))),
  '2: B confirma con la comida ya creada');
select is(pg_temp.confs(0, 'breakfast'), 1, '2: una sola confirmación de la comida');
-- 2. Dos veces la misma persona
select throws_ok(
  pg_temp.sql_conf(0, 'breakfast', jsonb_build_array(pg_temp.p(pg_temp.a()))),
  'P0001', 'already_confirmed', '2: A no confirma dos veces');
select pg_temp.undo(0, 'breakfast', pg_temp.a());
select is(pg_temp.qty(pg_temp.t('pollo_item')), 4940::numeric, '1: deshacer A devuelve solo lo de A');
select is(pg_temp.logs(0, 'breakfast'), 1, '1: queda el registro de B');
select throws_ok(pg_temp.sql_undo(0, 'breakfast', pg_temp.a()), 'P0001', 'not_found', 'sin registro no hay qué deshacer');
select pg_temp.undo(0, 'breakfast', pg_temp.b());
select is(pg_temp.confs(0, 'breakfast'), 0, 'con el último registro se borra la confirmación');
select is(pg_temp.qty(pg_temp.t('pollo_item')), 5000::numeric, 'y todo ha vuelto');

-- 3. La olla es de la primera persona que come de ella
select pg_temp.conf(0, 'lunch', jsonb_build_array(pg_temp.p(pg_temp.a())),
  jsonb_build_array(pg_temp.f(pg_temp.t('olla'), 400)));
select throws_ok(
  pg_temp.sql_conf(0, 'lunch', jsonb_build_array(pg_temp.p(pg_temp.b())),
    jsonb_build_array(pg_temp.f(pg_temp.t('olla'), 400))),
  'P0001', 'already_confirmed', '3: B ya no puede mandar la olla');
select is(pg_temp.logs(0, 'lunch'), 1, '3: el intento no deja registro');
select throws_ok(
  pg_temp.sql_conf(0, 'lunch', jsonb_build_array(pg_temp.p(pg_temp.b())), '[]', pg_temp.ck(pg_temp.t('d1'))),
  'P0001', 'already_confirmed', '3: ni cocinar la tanda');

-- 4 y 5. Tanda: A cocina 4 y se come 1; B se come otra. Deshacer A y después B
select pg_temp.conf(0, 'dinner', jsonb_build_array(pg_temp.p(pg_temp.a())),
  jsonb_build_array(pg_temp.f(pg_temp.t('olla'), 300), pg_temp.d(pg_temp.t('d1'), 1, pg_temp.a())),
  pg_temp.ck(pg_temp.t('d1')));
select is(pg_temp.servings(pg_temp.t('d1')), 3::numeric, '4: quedan 3 de 4');
select pg_temp.conf(0, 'dinner', jsonb_build_array(pg_temp.p(pg_temp.b())),
  jsonb_build_array(pg_temp.d(pg_temp.t('d1'), 1, pg_temp.b())));
select is(pg_temp.servings(pg_temp.t('d1')), 2::numeric, '4: con B quedan 2');
select pg_temp.undo(0, 'dinner', pg_temp.a());
select is(pg_temp.servings(pg_temp.t('d1')), 3::numeric, '5: deshacer A devuelve su ración y la tanda sigue');
select is(pg_temp.qty(pg_temp.t('olla_item')), 4300::numeric, '5: la olla sigue fuera (300 de esta y 400 del almuerzo)');
select pg_temp.undo(0, 'dinner', pg_temp.b());
select is(pg_temp.dish_items(pg_temp.t('d1')), 0, '5: al deshacer la última desaparece el plato preparado');
select is(pg_temp.qty(pg_temp.t('olla_item')), 4600::numeric, '5: y vuelve la olla');
select is(pg_temp.confs(0, 'dinner'), 0, '5: sin confirmación');

-- 4 (alternativa). B fuera: con 4 raciones quedan n − 1
select pg_temp.conf(-1, 'breakfast', jsonb_build_array(pg_temp.p(pg_temp.a())),
  jsonb_build_array(pg_temp.d(pg_temp.t('d2'), 1, pg_temp.a())), pg_temp.ck(pg_temp.t('d2')));
select pg_temp.conf(-1, 'breakfast', jsonb_build_array(pg_temp.p(pg_temp.b(), 'away')));
select is(pg_temp.servings(pg_temp.t('d2')), 3::numeric, '4: uno come y el otro fuera: quedan 3');

-- 6. El otro orden: B primero y luego A
select pg_temp.conf(-1, 'lunch', jsonb_build_array(pg_temp.p(pg_temp.a())),
  jsonb_build_array(pg_temp.f(pg_temp.t('olla'), 300), pg_temp.d(pg_temp.t('d3'), 1, pg_temp.a())),
  pg_temp.ck(pg_temp.t('d3')));
select pg_temp.conf(-1, 'lunch', jsonb_build_array(pg_temp.p(pg_temp.b())),
  jsonb_build_array(pg_temp.d(pg_temp.t('d3'), 1, pg_temp.b())));
select pg_temp.undo(-1, 'lunch', pg_temp.b());
select is(pg_temp.servings(pg_temp.t('d3')), 3::numeric, '6: deshacer B devuelve su ración y la tanda sigue');
select pg_temp.undo(-1, 'lunch', pg_temp.a());
select is(pg_temp.dish_items(pg_temp.t('d3')), 0, '6: al deshacer A desaparece la tanda');
select is(pg_temp.qty(pg_temp.t('olla_item')), 4600::numeric, '6: mismo final');

-- 7. A come y B fuera; deshacer A: nadie come, vuelve todo y queda el registro de B
select pg_temp.undo(-1, 'breakfast', pg_temp.a());
select is(pg_temp.dish_items(pg_temp.t('d2')), 0, '7: sin nadie que coma vuelve la tanda');
select is(pg_temp.logs(-1, 'breakfast'), 1, '7: la confirmación sigue con el registro de B');
select is(
  (select count(*)::int from public.stock_movements where plan_date = current_date - 1 and meal = 'breakfast'), 0,
  '7: sin movimientos de la comida');
-- …y A puede volver a confirmar y cocinar
select lives_ok(
  pg_temp.sql_conf(-1, 'breakfast', jsonb_build_array(pg_temp.p(pg_temp.a())),
    jsonb_build_array(pg_temp.d(pg_temp.t('d2'), 1, pg_temp.a())), pg_temp.ck(pg_temp.t('d2'))),
  '7: A vuelve a cocinar');
select is(pg_temp.servings(pg_temp.t('d2')), 3::numeric, '7: otra vez 3');

-- 8. Un gasto manual en el envase de A bloquea deshacer A, no B
select set_config('test.merluza', pg_temp.food('Merluza')::text, true);
select set_config('test.merluza_item', pg_temp.stock(pg_temp.t('merluza'), 500)::text, true);
select pg_temp.conf(-1, 'dinner', jsonb_build_array(pg_temp.p(pg_temp.a())),
  jsonb_build_array(pg_temp.f(pg_temp.t('merluza'), 100, pg_temp.a())));
select pg_temp.conf(-1, 'dinner', jsonb_build_array(pg_temp.p(pg_temp.b(), 'skipped')));
select public.set_stock_quantity(pg_temp.hid(), pg_temp.t('merluza_item'), 200, 'consume');
select throws_ok(pg_temp.sql_undo(-1, 'dinner', pg_temp.a()), 'P0001', 'confirmation_changed', '8: lo de A ya cambió');
select lives_ok(pg_temp.sql_undo(-1, 'dinner', pg_temp.b()), '8: B, sin salidas, sí se deshace');
select is(pg_temp.logs(-1, 'dinner'), 1, '8: queda el de A');

-- 8b. Si de la tanda ha comido alguien que no la comparte («otra cosa»), no se deshace quien la cocinó
select pg_temp.conf(-2, 'breakfast', jsonb_build_array(pg_temp.p(pg_temp.a())),
  jsonb_build_array(pg_temp.d(pg_temp.t('d4'), 1, pg_temp.a())), pg_temp.ck(pg_temp.t('d4')));
select pg_temp.conf(-2, 'breakfast', jsonb_build_array(pg_temp.p(pg_temp.b(), 'other', '{"from_pot":false}')),
  jsonb_build_array(pg_temp.d(pg_temp.t('d4'), 1, pg_temp.b())));
select throws_ok(pg_temp.sql_undo(-2, 'breakfast', pg_temp.a()), 'P0001', 'confirmation_changed',
  '8b: de la tanda ya salió algo de otra persona');
select pg_temp.undo(-2, 'breakfast', pg_temp.b());
select lives_ok(pg_temp.sql_undo(-2, 'breakfast', pg_temp.a()), '8b: deshecho lo de B, A sí');
select is(pg_temp.dish_items(pg_temp.t('d4')), 0, '8b: sin tanda');

-- 9. Confirmación de antes de esta fase (sin dueño): vuelve solo al deshacer a la última persona
select pg_temp.conf(-2, 'lunch', jsonb_build_array(pg_temp.p(pg_temp.a()), pg_temp.p(pg_temp.b(), 'other')),
  jsonb_build_array(pg_temp.f(pg_temp.t('pollo'), 200)));
select pg_temp.undo(-2, 'lunch', pg_temp.a());
select is(pg_temp.qty(pg_temp.t('pollo_item')), 4800::numeric, '9: deshacer A no devuelve nada');
select pg_temp.undo(-2, 'lunch', pg_temp.b());
select is(pg_temp.qty(pg_temp.t('pollo_item')), 5000::numeric, '9: deshacer B devuelve todo');

-- 9b. «Otra cosa» (u otra opción sin olla) primero: la siguiente persona saca la olla y la deshace ella sola
select pg_temp.conf(-2, 'dinner', jsonb_build_array(pg_temp.p(pg_temp.a(), 'other', '{"from_pot":false}')),
  jsonb_build_array(pg_temp.f(pg_temp.t('pollo'), 50, pg_temp.a())));
select lives_ok(
  pg_temp.sql_conf(-2, 'dinner', jsonb_build_array(pg_temp.p(pg_temp.b())),
    jsonb_build_array(pg_temp.f(pg_temp.t('olla'), 400), pg_temp.d(pg_temp.t('d5'), 1, pg_temp.b())),
    pg_temp.ck(pg_temp.t('d5'))),
  '9b: B cocina aunque A ya haya confirmado otra cosa');
select pg_temp.undo(-2, 'dinner', pg_temp.b());
select is(pg_temp.qty(pg_temp.t('olla_item')), 4600::numeric, '9b: al deshacer B vuelve la olla aunque A siga');
select is(pg_temp.dish_items(pg_temp.t('d5')), 0, '9b: y la tanda');
select is(pg_temp.qty(pg_temp.t('pollo_item')), 4950::numeric, '9b: lo de A sigue fuera');
select is((select from_pot from public.meal_logs where plan_date = current_date - 2 and meal = 'dinner'), false,
  '9b: A no comió de la olla');
-- Quien no come nunca cuenta como de la olla, diga lo que diga la llamada
select pg_temp.conf(-3, 'breakfast', jsonb_build_array(pg_temp.p(pg_temp.a(), 'skipped', '{"from_pot":true}')));
select is((select from_pot from public.meal_logs where plan_date = current_date - 3 and meal = 'breakfast'), false,
  'saltada no es de la olla');

-- 10. Deshacer a las dos personas, la de la olla la última
select pg_temp.conf(-3, 'lunch', jsonb_build_array(pg_temp.p(pg_temp.a())),
  jsonb_build_array(pg_temp.f(pg_temp.t('olla'), 300), pg_temp.d(pg_temp.t('d6'), 1, pg_temp.a())),
  pg_temp.ck(pg_temp.t('d6')));
select pg_temp.conf(-3, 'lunch', jsonb_build_array(pg_temp.p(pg_temp.b(), 'other', '{"from_pot":false}')),
  jsonb_build_array(pg_temp.d(pg_temp.t('d6'), 1, pg_temp.b())));
select lives_ok(pg_temp.sql_undo(-3, 'lunch', pg_temp.b()) || '; ' || pg_temp.sql_undo(-3, 'lunch', pg_temp.a()),
  '10: se deshacen las dos personas');
select is(pg_temp.confs(-3, 'lunch'), 0, '10: sin confirmación');
select is(pg_temp.dish_items(pg_temp.t('d6')), 0, '10: sin tanda');
select is(pg_temp.qty(pg_temp.t('olla_item')), 4600::numeric, '10: la olla vuelve');

-- Las faltas se acumulan por persona y se van con quien las deshace
select set_config('test.arroz', pg_temp.food('Arroz')::text, true);
select pg_temp.conf(-3, 'dinner', jsonb_build_array(pg_temp.p(pg_temp.a())),
  jsonb_build_array(pg_temp.f(pg_temp.t('arroz'), 80, pg_temp.a())));
select pg_temp.conf(-3, 'dinner', jsonb_build_array(pg_temp.p(pg_temp.b())),
  jsonb_build_array(pg_temp.f(pg_temp.t('arroz'), 60, pg_temp.b())));
select is(
  (select jsonb_array_length(missing) from public.meal_confirmations where plan_date = current_date - 3 and meal = 'dinner'),
  2, 'missing se acumula');
select pg_temp.undo(-3, 'dinner', pg_temp.a());
select is(
  (select (missing->0->>'quantity')::numeric from public.meal_confirmations
   where plan_date = current_date - 3 and meal = 'dinner' and jsonb_array_length(missing) = 1),
  60::numeric, 'quedan solo las faltas de B');

-- 11. resolve_meals completa a quien falta
select pg_temp.conf(-4, 'lunch', jsonb_build_array(pg_temp.p(pg_temp.a())));
select set_config('test.range', jsonb_build_array(jsonb_build_object('date', current_date - 4, 'meal', 'lunch',
  'people', jsonb_build_array(pg_temp.p(pg_temp.a(), 'skipped'), pg_temp.p(pg_temp.b(), 'skipped'))))::text, true);
select is(public.resolve_meals(pg_temp.hid(), current_setting('test.range')::jsonb),
  '{"resolved": 1, "already": 0}'::jsonb, '11: añade a B');
select is(
  (select string_agg(status::text, ',' order by user_id) from public.meal_logs
   where plan_date = current_date - 4 and meal = 'lunch'),
  'eaten,skipped', '11: lo de A no cambia');
select is(public.resolve_meals(pg_temp.hid(), current_setting('test.range')::jsonb),
  '{"resolved": 0, "already": 1}'::jsonb, '11: con las dos ya estaba');

-- 12. El dueño de una línea tiene que estar en la llamada y comer
select throws_ok(
  pg_temp.sql_conf(-4, 'dinner', jsonb_build_array(pg_temp.p(pg_temp.a())),
    jsonb_build_array(pg_temp.f(pg_temp.t('pollo'), 10, pg_temp.b()))),
  'P0001', 'invalid_confirmation', '12: dueño fuera de la llamada');
select throws_ok(
  pg_temp.sql_conf(-4, 'dinner', jsonb_build_array(pg_temp.p(pg_temp.a()), pg_temp.p(pg_temp.b(), 'away')),
    jsonb_build_array(pg_temp.f(pg_temp.t('pollo'), 10, pg_temp.b()))),
  'P0001', 'invalid_confirmation', '12: dueño que no come');
select throws_ok(
  pg_temp.sql_conf(-4, 'dinner', jsonb_build_array(pg_temp.p(pg_temp.a())),
    '[{"food_id":null,"quantity":1,"user_id":"nadie"}]'::jsonb),
  'P0001', 'invalid_confirmation', '12: dueño que no es un id');
select is(pg_temp.confs(-4, 'dinner'), 0, '12: un intento fallido no deja confirmación');

-- Permisos
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok(pg_temp.sql_undo(-4, 'lunch', pg_temp.a()), 'P0001', 'not_member', 'un intruso no deshace');
select ok(not has_function_privilege('anon',
  'public.undo_meal_confirmation(uuid, date, public.meal_type, uuid)', 'execute'), 'anon no deshace');
select ok(has_function_privilege('authenticated',
  'public.undo_meal_confirmation(uuid, date, public.meal_type, uuid)', 'execute'), 'authenticated sí');
select ok(not has_function_privilege('authenticated',
  'private.consume_food(uuid, uuid, numeric, date, public.meal_type, uuid, uuid, uuid)', 'execute'),
  'consume_food sigue sin ejecutarse desde la API');
select ok(not has_function_privilege('authenticated',
  'private.consume_dish(uuid, uuid, numeric, date, public.meal_type, uuid, uuid)', 'execute'),
  'consume_dish tampoco');

select * from finish();
rollback;
