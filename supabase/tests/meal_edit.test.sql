-- Fase 32 (parte 1): replace_meal_confirmation, detail, finished, núcleo privado.
begin;
create extension if not exists pgtap with schema extensions;
select plan(35);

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


create function pg_temp.conf7(off int, m text, ppl jsonb, ln jsonb default '[]', fin jsonb default '[]')
returns jsonb language sql as $$
  select public.confirm_meal(pg_temp.hid(), current_date + off, m::public.meal_type, ppl, ln, null, fin);
$$;
create function pg_temp.repl(off int, m text, ppl jsonb, ln jsonb default '[]', fin jsonb default '[]')
returns jsonb language sql as $$
  select public.replace_meal_confirmation(pg_temp.hid(), current_date + off, m::public.meal_type, ppl, ln, null, fin);
$$;
create function pg_temp.sql_repl(off int, m text, ppl jsonb, ln jsonb default '[]', fin jsonb default '[]')
returns text language sql as $$
  select format('select pg_temp.repl(%s, %L, %L::jsonb, %L::jsonb, %L::jsonb)', off, m, ppl::text, ln::text, fin::text);
$$;
create function pg_temp.sql_conf7(off int, m text, ppl jsonb, ln jsonb default '[]', fin jsonb default '[]')
returns text language sql as $$
  select format('select pg_temp.conf7(%s, %L, %L::jsonb, %L::jsonb, %L::jsonb)', off, m, ppl::text, ln::text, fin::text);
$$;
create function pg_temp.pfood(n text) returns uuid language sql as $$
  select public.save_food(pg_temp.hid(), jsonb_build_object('name', n, 'category', 'other', 'kcal_100g', 20,
    'protein_100g', 2, 'carbs_100g', 3, 'fat_100g', 0, 'default_store', 'mercadona', 'default_location', 'fridge',
    'is_pantry_staple', false, 'stock_mode', 'presence'), '[]');
$$;
create function pg_temp.has(food uuid) returns boolean language sql as $$
  select (select fp.in_stock from public.food_presence fp where fp.household_id = pg_temp.hid() and fp.food_id = food)
$$;
create function pg_temp.monday() returns date language sql as $$
  select (date_trunc('week', current_date))::date
$$;

select pg_temp.login(pg_temp.a());
select set_config('test.pollo', pg_temp.food('Pollo')::text, true);
select set_config('test.olla', pg_temp.food('Cebolla')::text, true);
select set_config('test.pollo_item', pg_temp.stock(pg_temp.t('pollo'), 5000)::text, true);
select set_config('test.olla_item', pg_temp.stock(pg_temp.t('olla'), 5000)::text, true);
select set_config('test.esp', pg_temp.pfood('Espinacas')::text, true);
select set_config('test.esp2', pg_temp.pfood('Aguacate')::text, true);
select set_config('test.esp3', pg_temp.pfood('Rúcula')::text, true);

-- 1. Cliente anterior: confirm_meal con 6 argumentos con nombre
select lives_ok(
  format($f$select public.confirm_meal(hid := %L, on_date := current_date, which_meal := 'breakfast',
    people := %L::jsonb, lines := '[]'::jsonb, cooked := null)$f$,
    pg_temp.hid(), jsonb_build_array(pg_temp.p(pg_temp.a()))::text),
  '1: confirm_meal con 6 argumentos con nombre sigue funcionando');
select pg_temp.undo(0, 'breakfast', pg_temp.a());

-- 2. detail: objeto se guarda, otra cosa queda null
select pg_temp.conf7(0, 'breakfast',
  jsonb_build_array(pg_temp.p(pg_temp.a(), 'eaten', '{"detail":{"v":1,"mains":{"x":100}}}')));
select is((select detail->'mains'->>'x' from public.meal_logs where plan_date = current_date and meal = 'breakfast'),
  '100', '2: se guarda el detail');
select pg_temp.undo(0, 'breakfast', pg_temp.a());
select pg_temp.conf7(0, 'breakfast', jsonb_build_array(pg_temp.p(pg_temp.a(), 'eaten', '{"detail":"basura"}')));
select is((select detail from public.meal_logs where plan_date = current_date and meal = 'breakfast'),
  null::jsonb, '2: un detail que no es objeto queda null');
select pg_temp.undo(0, 'breakfast', pg_temp.a());

-- 3. replace: de 150 g a 100 g
select pg_temp.conf7(0, 'lunch', jsonb_build_array(pg_temp.p(pg_temp.a(), 'eaten', '{"detail":{"v":1,"mains":{"a":150}}}')),
  jsonb_build_array(pg_temp.f(pg_temp.t('pollo'), 150, pg_temp.a())));
select is(pg_temp.qty(pg_temp.t('pollo_item')), 4850::numeric, '3: sale lo de A');
select lives_ok(
  pg_temp.sql_repl(0, 'lunch', jsonb_build_array(pg_temp.p(pg_temp.a(), 'adjusted', '{"detail":{"v":1,"mains":{"a":100}}}')),
    jsonb_build_array(pg_temp.f(pg_temp.t('pollo'), 100, pg_temp.a()))),
  '3: replace de A');
select is(pg_temp.qty(pg_temp.t('pollo_item')), 4900::numeric, '3: neto −100 g');
select is(pg_temp.logs(0, 'lunch'), 1, '3: un solo registro');
select is((select detail->'mains'->>'a' from public.meal_logs where plan_date = current_date and meal = 'lunch'),
  '100', '3: con el detail nuevo');
select is((select status::text from public.meal_logs where plan_date = current_date and meal = 'lunch'),
  'adjusted', '3: y el estado nuevo');
select is(pg_temp.confs(0, 'lunch'), 1, '3: la comida sigue confirmada');

-- 4. Con otra persona from_pot: solo vuelve lo de A, la olla sigue
select pg_temp.conf7(0, 'dinner', jsonb_build_array(pg_temp.p(pg_temp.a())),
  jsonb_build_array(pg_temp.f(pg_temp.t('olla'), 300), pg_temp.f(pg_temp.t('pollo'), 100, pg_temp.a())));
select pg_temp.login(pg_temp.b());
select pg_temp.conf7(0, 'dinner', jsonb_build_array(pg_temp.p(pg_temp.b())),
  jsonb_build_array(pg_temp.f(pg_temp.t('pollo'), 50, pg_temp.b())));
select pg_temp.login(pg_temp.a());
select is(pg_temp.qty(pg_temp.t('olla_item')), 4700::numeric, '4: antes, la olla sacó 300');
select pg_temp.repl(0, 'dinner', jsonb_build_array(pg_temp.p(pg_temp.a())),
  jsonb_build_array(pg_temp.f(pg_temp.t('pollo'), 40, pg_temp.a())));
select is(pg_temp.qty(pg_temp.t('olla_item')), 4700::numeric, '4: la olla de la comida sigue fuera');
select is(pg_temp.qty(pg_temp.t('pollo_item')), 4810::numeric,
  '4: del pollo, vuelven 100 de la cena de A y salen 40 (el almuerzo de A y los 50 de B siguen)');
select is(pg_temp.logs(0, 'dinner'), 2, '4: los dos registros siguen');

-- 5. Sin registro
select throws_ok(pg_temp.sql_repl(0, 'snack', jsonb_build_array(pg_temp.p(pg_temp.a()))), 'P0001', 'not_found',
  '5: replace de una comida sin confirmar');
select throws_ok(pg_temp.sql_repl(0, 'dinner', jsonb_build_array(pg_temp.p('33333333-3333-3333-3333-333333333333'))),
  'P0001', 'not_found', '5: replace de quien no tiene registro');

-- 6. Lo salido ya se ajustó a mano: nada cambia
select set_config('test.merluza', pg_temp.food('Merluza')::text, true);
select set_config('test.merluza_item', pg_temp.stock(pg_temp.t('merluza'), 500)::text, true);
select pg_temp.conf7(-1, 'dinner', jsonb_build_array(pg_temp.p(pg_temp.a())),
  jsonb_build_array(pg_temp.f(pg_temp.t('merluza'), 100, pg_temp.a())));
select public.set_stock_quantity(pg_temp.hid(), pg_temp.t('merluza_item'), 200, 'consume');
select throws_ok(pg_temp.sql_repl(-1, 'dinner', jsonb_build_array(pg_temp.p(pg_temp.a())),
  jsonb_build_array(pg_temp.f(pg_temp.t('merluza'), 50, pg_temp.a()))), 'P0001', 'confirmation_changed',
  '6: confirmation_changed');
select is(pg_temp.logs(-1, 'dinner'), 1, '6: el registro sigue');
select is(pg_temp.qty(pg_temp.t('merluza_item')), 200::numeric, '6: y el stock como estaba');

-- 7. Intruso
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok(
  format($f$select public.replace_meal_confirmation(%L, current_date, 'lunch', %L::jsonb)$f$,
    pg_temp.hid(), jsonb_build_array(pg_temp.p(pg_temp.a()))::text),
  'P0001', 'not_member', '7: un intruso no edita');
select pg_temp.login(pg_temp.a());

-- 8. finished: presence → «no hay»; un alimento ajeno → invalid_presence (weighed se ignora desde 35b C)
select public.set_food_presence(pg_temp.hid(), pg_temp.t('esp2'), true, pg_temp.monday());
select pg_temp.conf7(-2, 'lunch', jsonb_build_array(pg_temp.p(pg_temp.a())), '[]',
  jsonb_build_array(pg_temp.t('esp'), pg_temp.t('esp2')));
select is(pg_temp.has(pg_temp.t('esp')), false, '8: espinacas, sin fila previa, pasan a «no hay»');
select is(pg_temp.has(pg_temp.t('esp2')), false, '8: aguacate, que estaba «hay» con compra, también');
select throws_ok(pg_temp.sql_conf7(-2, 'dinner', jsonb_build_array(pg_temp.p(pg_temp.a())), '[]',
  jsonb_build_array(gen_random_uuid())), 'P0001', 'invalid_presence', '8: un alimento que no es de la casa no vale');
select is(pg_temp.logs(-2, 'dinner'), 0, '8: y nada se guarda');

-- 9. Ida y vuelta de «Se acabó»
select pg_temp.undo(-2, 'lunch', pg_temp.a());
select is(pg_temp.has(pg_temp.t('esp2')), true, '9: deshacer devuelve «hay»');
select is((select list_week from public.food_presence where food_id = pg_temp.t('esp2')), pg_temp.monday(),
  '9: con su semana de compra de antes');
select is((select count(*)::int from public.food_presence where food_id = pg_temp.t('esp')), 0,
  '9: lo que no tenía fila, la pierde');
-- replace: restaura y vuelve a aplicar lo nuevo
select pg_temp.conf7(-2, 'lunch', jsonb_build_array(pg_temp.p(pg_temp.a())), '[]', jsonb_build_array(pg_temp.t('esp')));
select pg_temp.repl(-2, 'lunch', jsonb_build_array(pg_temp.p(pg_temp.a())), '[]', jsonb_build_array(pg_temp.t('esp3')));
select is(pg_temp.has(pg_temp.t('esp')), null::boolean, '9: replace devuelve lo viejo');
select is(pg_temp.has(pg_temp.t('esp3')), false, '9: y aplica lo nuevo');
-- si alguien lo tocó después, deshacer no lo pisa
select public.set_food_presence(pg_temp.hid(), pg_temp.t('esp3'), true);
select public.set_food_presence(pg_temp.hid(), pg_temp.t('esp3'), false);
select pg_temp.undo(-2, 'lunch', pg_temp.a());
select is(pg_temp.has(pg_temp.t('esp3')), false, '9: con un cambio a mano entre medias, no se toca');

-- 10. replace a «skipped»
select pg_temp.repl(0, 'lunch', jsonb_build_array(pg_temp.p(pg_temp.a(), 'skipped')));
select is((select status::text from public.meal_logs where plan_date = current_date and meal = 'lunch'), 'skipped',
  '10: queda saltada');
select is(pg_temp.qty(pg_temp.t('pollo_item')), 4910::numeric, '10: vuelve lo que A sacó en el almuerzo');

-- 11. La de 3 argumentos ya no existe y las privadas no se ejecutan
select hasnt_function('public', 'undo_meal_confirmation', array['uuid', 'date', 'meal_type'], '11: la de 3 args ya no existe');
select ok(not has_function_privilege('authenticated',
  'private.confirm_meal_core(uuid, date, public.meal_type, jsonb, jsonb, jsonb, jsonb, uuid)', 'execute'),
  '11: el núcleo no es ejecutable');
select ok(not has_function_privilege('authenticated',
  'private.undo_person(uuid, date, public.meal_type, uuid)', 'execute'), '11: undo_person tampoco');

select * from finish();
rollback;
