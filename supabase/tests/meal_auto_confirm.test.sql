-- Fase 32 (parte 3): foto de lo que se apunta solo (sync_meal_defaults) y private.auto_confirm_meals.
begin;
create extension if not exists pgtap with schema extensions;
select plan(38);

-- auto_confirm_meals recorre las fotos de todas las casas: con datos de otras ejecuciones (un E2E del día, otro test
-- que dejó filas) los recuentos cambian. Todo va dentro de la transacción y se deshace al final.
delete from public.meal_defaults;
delete from public.meal_confirmations;
delete from private.auto_confirm_skips;

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.d0() returns date language sql as $$ select (now() at time zone 'Europe/Madrid')::date $$;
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
  select public.confirm_meal(pg_temp.hid(), pg_temp.d0() + off, m::public.meal_type, ppl, ln, ck);
$$;
create function pg_temp.sql_conf(off int, m text, ppl jsonb, ln jsonb default '[]', ck jsonb default null)
returns text language sql as $$
  select format('select pg_temp.conf(%s, %L, %L::jsonb, %L::jsonb, %L::jsonb)', off, m, ppl::text, ln::text, ck::text);
$$;
create function pg_temp.undo(off int, m text, who uuid) returns void language sql as $$
  select public.undo_meal_confirmation(pg_temp.hid(), pg_temp.d0() + off, m::public.meal_type, who);
$$;
create function pg_temp.sql_undo(off int, m text, who uuid) returns text language sql as $$
  select format('select pg_temp.undo(%s, %L, %L)', off, m, who);
$$;
create function pg_temp.logs(off int, m text) returns int language sql as $$
  select count(*)::int from public.meal_logs
  where household_id = pg_temp.hid() and plan_date = pg_temp.d0() + off and meal = m::public.meal_type;
$$;
create function pg_temp.confs(off int, m text) returns int language sql as $$
  select count(*)::int from public.meal_confirmations
  where household_id = pg_temp.hid() and plan_date = pg_temp.d0() + off and meal = m::public.meal_type;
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
  select public.confirm_meal(pg_temp.hid(), pg_temp.d0() + off, m::public.meal_type, ppl, ln, null, fin);
$$;
create function pg_temp.repl(off int, m text, ppl jsonb, ln jsonb default '[]', fin jsonb default '[]')
returns jsonb language sql as $$
  select public.replace_meal_confirmation(pg_temp.hid(), pg_temp.d0() + off, m::public.meal_type, ppl, ln, null, fin);
$$;

-- Instante local de Madrid: día (desplazamiento sobre hoy) y hora.
create function pg_temp.at(off int, hhmm text) returns timestamptz language sql as $$
  select ((pg_temp.d0() + off) + hhmm::time) at time zone 'Europe/Madrid'
$$;
create function pg_temp.photo(off int, m text, ppl jsonb, ln jsonb default '[]', bs uuid[] default '{}')
returns void language sql as $$
  insert into public.meal_defaults (household_id, plan_date, meal, people, lines, basis)
  values (pg_temp.hid(), pg_temp.d0() + off, m::public.meal_type, ppl, ln, bs)
  on conflict (household_id, plan_date, meal) do update set people = excluded.people, lines = excluded.lines, basis = excluded.basis;
$$;
create function pg_temp.auto(off int, hhmm text) returns int language sql as $$
  select private.auto_confirm_meals(pg_temp.at(off, hhmm))
$$;
create function pg_temp.mlog(off int, m text, who uuid) returns public.meal_logs language sql as $$
  select ml from public.meal_logs ml
  where ml.household_id = pg_temp.hid() and ml.plan_date = pg_temp.d0() + off and ml.meal = m::public.meal_type and ml.user_id = who
$$;

select pg_temp.login(pg_temp.a());
select set_config('test.pollo', pg_temp.food('Pollo')::text, true);
select set_config('test.olla', pg_temp.food('Cebolla')::text, true);
select set_config('test.pollo_item', pg_temp.stock(pg_temp.t('pollo'), 5000)::text, true);
select set_config('test.olla_item', pg_temp.stock(pg_temp.t('olla'), 5000)::text, true);
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.foreign', public.save_food(
  (select household_id from public.household_members where user_id = '33333333-3333-3333-3333-333333333333'),
  '{"name":"Ajeno","category":"protein","kcal_100g":100,"protein_100g":10,"carbs_100g":0,"fat_100g":1,"default_store":"butcher","default_location":"fridge","is_pantry_staple":false}'::jsonb,
  '[]')::text, true);
reset role;
update private.auto_confirm_config set since = pg_temp.d0();

-- 1-4. Una persona sin objetivo (macros null): a las 16:29 aún no, a las 16:31 sí, una sola vez
select pg_temp.photo(0, 'lunch', jsonb_build_array(pg_temp.p(pg_temp.a())), jsonb_build_array(pg_temp.f(pg_temp.t('pollo'), 100, pg_temp.a())));
select is(pg_temp.auto(0, '16:29'), 0, '1: comida de las 14:30, a las 16:29 no se apunta');
select is(pg_temp.auto(0, '16:31'), 1, '2: a las 16:31 se apunta');
select ok((pg_temp.mlog(0, 'lunch', pg_temp.a())).auto_confirmed and (pg_temp.mlog(0, 'lunch', pg_temp.a())).status = 'eaten'
  and (pg_temp.mlog(0, 'lunch', pg_temp.a())).kcal is null, '2: registro eaten, auto_confirmed y macros null');
select is(pg_temp.qty(pg_temp.t('pollo_item')), 4900::numeric, '2: el stock baja');
select is((select confirmed_by from public.meal_confirmations where plan_date = pg_temp.d0() and meal = 'lunch'),
  null::uuid, '2: confirmed_by null (lo apunta el servidor)');
select is(pg_temp.auto(0, '16:45'), 0, '3: segunda pasada: idempotente');

-- 5. Editar una apuntada sola la convierte en real
select pg_temp.login(pg_temp.a());
select pg_temp.repl(0, 'lunch', jsonb_build_array(pg_temp.p(pg_temp.a())), jsonb_build_array(pg_temp.f(pg_temp.t('pollo'), 80, pg_temp.a())));
select ok(not (pg_temp.mlog(0, 'lunch', pg_temp.a())).auto_confirmed, '5: editarla la deja como confirmada a mano');
reset role;

-- 6. Hora propia: 13:00 en su horario → a las 15:00
insert into public.meal_times (household_id, user_id, day_kind, meal, at) values
  (pg_temp.hid(), pg_temp.b(), 'workday', 'snack', '13:00'), (pg_temp.hid(), pg_temp.b(), 'weekend', 'snack', '13:00');
select pg_temp.photo(0, 'snack', jsonb_build_array(pg_temp.p(pg_temp.b())));
select is(pg_temp.auto(0, '14:59'), 0, '6: con hora propia, a las 14:59 no');
select is(pg_temp.auto(0, '15:01'), 1, '6: a las 15:01 sí');

-- 7. Antes del día de corte no se apunta nada
select pg_temp.photo(-1, 'breakfast', jsonb_build_array(pg_temp.p(pg_temp.a())));
select is(pg_temp.auto(0, '22:00'), 0, '7: lo anterior a since no se apunta');
update private.auto_confirm_config set since = pg_temp.d0() - 1;
select is(pg_temp.auto(0, '22:00'), 1, '7: con since de ayer, ayer sí (recupera ayer)');
update private.auto_confirm_config set since = pg_temp.d0();

-- 8. Foto obsoleta: A confirmó a mano después de calcularla (basis vacío) → B no se apunta
select pg_temp.photo(0, 'mid_morning', jsonb_build_array(pg_temp.p(pg_temp.a()), pg_temp.p(pg_temp.b())));
select pg_temp.login(pg_temp.a());
select pg_temp.conf7(0, 'mid_morning', jsonb_build_array(pg_temp.p(pg_temp.a())));
reset role;
select is(pg_temp.auto(0, '23:00'), 1, '8: foto obsoleta sin olla ni tanda: la de B se apunta igual');
select is(pg_temp.logs(0, 'mid_morning'), 2, '8: quedan los registros de A y de B');

-- 8b. Con olla calculada antes de que A confirmara sin comer de ella, B se queda pendiente
select pg_temp.photo(-1, 'dinner', jsonb_build_array(pg_temp.p(pg_temp.a()), pg_temp.p(pg_temp.b())),
  jsonb_build_array(pg_temp.f(pg_temp.t('olla'), 200)));
select pg_temp.login(pg_temp.a());
select pg_temp.conf7(-1, 'dinner', jsonb_build_array(pg_temp.p(pg_temp.a()) || '{"status":"away","away_size":"normal","from_pot":false}'::jsonb));
reset role;
update private.auto_confirm_config set since = pg_temp.d0() - 1;
select is(pg_temp.auto(0, '23:00'), 0, '8b: foto obsoleta con olla: no se apunta');
select is(pg_temp.logs(-1, 'dinner'), 1, '8b: solo queda el registro de A');
update private.auto_confirm_config set since = pg_temp.d0();

-- 9-11. Dos personas con horas distintas: la olla sale una sola vez
insert into public.meal_times (household_id, user_id, day_kind, meal, at) values
  (pg_temp.hid(), pg_temp.a(), 'workday', 'breakfast', '14:00'), (pg_temp.hid(), pg_temp.a(), 'weekend', 'breakfast', '14:00'),
  (pg_temp.hid(), pg_temp.b(), 'workday', 'breakfast', '14:30'), (pg_temp.hid(), pg_temp.b(), 'weekend', 'breakfast', '14:30');
select pg_temp.photo(0, 'breakfast',
  jsonb_build_array(pg_temp.p(pg_temp.a()), pg_temp.p(pg_temp.b())),
  jsonb_build_array(pg_temp.f(pg_temp.t('olla'), 200), pg_temp.f(pg_temp.t('pollo'), 50, pg_temp.a()), pg_temp.f(pg_temp.t('pollo'), 50, pg_temp.b())));
select is(pg_temp.auto(0, '16:01'), 1, '9: a las 16:00 se apunta A');
select is(pg_temp.qty(pg_temp.t('olla_item')), 4800::numeric, '9: la olla sale una vez');
select is(pg_temp.auto(0, '16:31'), 1, '10: a las 16:30 se apunta B');
select is(pg_temp.qty(pg_temp.t('olla_item')), 4800::numeric, '10: la olla no vuelve a salir');
select is(pg_temp.qty(pg_temp.t('pollo_item')), 4820::numeric, '10: y cada uno lo suyo (50 g de A y de B, tras el replace de 80)');
select ok((pg_temp.mlog(0, 'breakfast', pg_temp.b())).from_pot and (pg_temp.mlog(0, 'breakfast', pg_temp.b())).auto_confirmed,
  '11: B queda from_pot y apuntada sola');

-- 12. Un alimento de otra casa: fallo atrapado, el resto sigue
select pg_temp.photo(0, 'dinner', jsonb_build_array(pg_temp.p(pg_temp.a())), jsonb_build_array(pg_temp.f(pg_temp.t('foreign'), 100, pg_temp.a())));
select pg_temp.photo(-1, 'lunch', jsonb_build_array(pg_temp.p(pg_temp.b())));
update private.auto_confirm_config set since = pg_temp.d0() - 1;
select is(pg_temp.auto(0, '23:30'), 1, '12: la comida rota no se apunta y la otra sí');
select is(pg_temp.logs(0, 'dinner'), 0, '12: la rota se queda sin registro (Pendientes)');
update private.auto_confirm_config set since = pg_temp.d0();

-- 12b. Deshacer una comida vencida la deja pendiente: ni el cron ni una foto nueva la vuelven a apuntar
update private.auto_confirm_config set since = pg_temp.d0() - 1;
select pg_temp.photo(-1, 'snack', jsonb_build_array(pg_temp.p(pg_temp.a())));
select is(pg_temp.auto(0, '23:45'), 1, '12b: la comida vencida se apunta sola');
select pg_temp.login(pg_temp.a());
select pg_temp.undo(-1, 'snack', pg_temp.a());
reset role;
select is(pg_temp.auto(0, '23:59'), 0, '12b: tras deshacerla, el cron no la vuelve a apuntar');
select is(pg_temp.logs(-1, 'snack'), 0, '12b: sigue pendiente');
select pg_temp.photo(-1, 'snack', jsonb_build_array(pg_temp.p(pg_temp.a())));
select is(pg_temp.auto(0, '23:59'), 0, '12b: ni con la foto resubida');
select is((select count(*)::int from private.auto_confirm_skips where meal = 'snack' and plan_date = pg_temp.d0() - 1), 1,
  '12b: queda la marca de descartada');
select is((select count(*)::int from private.auto_confirm_skips where meal = 'lunch' and plan_date = pg_temp.d0()), 0,
  '12b: editar (replace) no deja marca');
update private.auto_confirm_config set since = pg_temp.d0();

-- 13-16. sync_meal_defaults
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok(format($f$select public.sync_meal_defaults(%L, pg_temp.d0(), pg_temp.d0(), '[]')$f$, pg_temp.hid()),
  '42501', 'not_member', '13: un intruso no sube la foto');
select pg_temp.login(pg_temp.a());
select throws_ok(format($f$select public.sync_meal_defaults(%L, pg_temp.d0(), pg_temp.d0() + 4, '[]')$f$, pg_temp.hid()),
  'P0001', 'invalid_defaults', '14: un rango de 5 días no vale');
select throws_ok(format($f$select public.sync_meal_defaults(%L, pg_temp.d0() + 1, pg_temp.d0() + 1, %L::jsonb)$f$, pg_temp.hid(),
  jsonb_build_array(jsonb_build_object('date', pg_temp.d0() + 1, 'meal', 'lunch',
    'people', jsonb_build_array(pg_temp.p('33333333-3333-3333-3333-333333333333')), 'lines', '[]'::jsonb, 'basis', '[]'::jsonb))::text),
  'P0001', 'invalid_defaults', '15: una persona que no es de la casa no vale');
select lives_ok(format($f$select public.sync_meal_defaults(%L, pg_temp.d0() + 1, pg_temp.d0() + 1, %L::jsonb)$f$, pg_temp.hid(),
  jsonb_build_array(jsonb_build_object('date', pg_temp.d0() + 1, 'meal', 'lunch',
    'people', jsonb_build_array(pg_temp.p(pg_temp.a())), 'lines', '[]'::jsonb, 'cooked', null, 'basis', '[]'::jsonb))::text),
  '16: la foto de mañana se sube');
select is((select count(*)::int from public.meal_defaults where plan_date = pg_temp.d0() + 1), 1, '16: y los miembros la ven');
select throws_ok($f$insert into public.meal_defaults (household_id, plan_date, meal, people) values (gen_random_uuid(), pg_temp.d0(), 'lunch', '[]')$f$,
  '42501', null, '16: authenticated no escribe en la tabla');

-- 17-18. Permisos y cron
select ok(not has_function_privilege('authenticated', 'private.auto_confirm_meals(timestamptz)', 'execute'),
  '17: authenticated no ejecuta auto_confirm_meals');
select ok(not has_function_privilege('authenticated', 'private.meal_due_at(uuid, uuid, date, public.meal_type)', 'execute'),
  '17: ni meal_due_at');
reset role;
select is((select schedule from cron.job where jobname = 'auto-confirm-meals'), '*/15 * * * *', '18: el job auto-confirm-meals existe');

select * from finish();
rollback;
