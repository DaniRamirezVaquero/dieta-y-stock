-- Fase 48: comida puntual. A = Daniel (admin), B = la pareja, C = intruso de otra casa.
begin;
create extension if not exists pgtap with schema extensions;
select plan(113);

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
create function pg_temp.c() returns uuid language sql as $$ select '33333333-3333-3333-3333-333333333333'::uuid $$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.hidc() returns uuid language sql as $$ select current_setting('test.hidc')::uuid $$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
-- «Hoy» como lo cuenta el servidor (Madrid), no current_date (UTC).
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'Europe/Madrid')::date $$;
create function pg_temp.food(h uuid, n text) returns uuid language sql as $$
  select public.save_food(h, jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110,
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
create function pg_temp.it(food uuid, g numeric) returns jsonb language sql as $$
  select jsonb_build_object('food_id', food, 'grams', g);
$$;
create function pg_temp.pf(who uuid, items jsonb, macros jsonb default '{"kcal":300,"protein_g":40,"carbs_g":0,"fat_g":6}')
returns jsonb language sql as $$
  select jsonb_build_object('user_id', who, 'source', 'foods', 'items', items) || macros;
$$;
create function pg_temp.pe(who uuid,
  est jsonb default '{"text":"Pizza","source":"manual","kcal":800,"protein_g":30,"carbs_g":90,"fat_g":35}')
returns jsonb language sql as $$
  select jsonb_build_object('user_id', who, 'source', 'estimate', 'estimate', est);
$$;
create function pg_temp.save(extra uuid, off int, ppl jsonb, nm text default 'Merienda', away boolean default false)
returns uuid language sql as $$
  select public.save_extra_meal(pg_temp.hid(), extra, pg_temp.today() + off, time '17:30', nm, away, ppl);
$$;
create function pg_temp.sql_save(extra uuid, off int, ppl jsonb, nm text default 'Merienda', away boolean default false)
returns text language sql as $$
  select format('select pg_temp.save(%L, %s, %L::jsonb, %L, %L)', extra, off, ppl::text, nm, away);
$$;
create function pg_temp.conf(extra uuid, who uuid default null) returns jsonb language sql as $$
  select public.confirm_extra_meal(pg_temp.hid(), extra, who);
$$;
create function pg_temp.sql_conf(extra uuid, who uuid default null) returns text language sql as $$
  select format('select pg_temp.conf(%L, %L)', extra, who);
$$;
create function pg_temp.undo(extra uuid, who uuid) returns void language sql as $$
  select public.undo_extra_meal(pg_temp.hid(), extra, who);
$$;
create function pg_temp.sql_undo(extra uuid, who uuid) returns text language sql as $$
  select format('select pg_temp.undo(%L, %L)', extra, who);
$$;
create function pg_temp.del(extra uuid) returns void language sql as $$
  select public.delete_extra_meal(pg_temp.hid(), extra);
$$;
create function pg_temp.sql_del(extra uuid) returns text language sql as $$
  select format('select pg_temp.del(%L)', extra);
$$;
create function pg_temp.moves(extra uuid) returns int language sql as $$
  select count(*)::int from public.stock_movements where extra_meal_id = extra;
$$;
create function pg_temp.pending(extra uuid) returns int language sql as $$
  select count(*)::int from public.extra_meal_people where extra_meal_id = extra and confirmed_at is null;
$$;

select pg_temp.login(pg_temp.a());
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid()), true);
select pg_temp.login(pg_temp.b());
select public.join_household(current_setting('test.code'), 'Pareja');
select pg_temp.login(pg_temp.c());
select set_config('test.hidc', public.create_household('Casa C', 'Intruso')::text, true);
select set_config('test.food_c', pg_temp.food(pg_temp.hidc(), 'Ajeno')::text, true);

select pg_temp.login(pg_temp.a());
select set_config('test.pollo', pg_temp.food(pg_temp.hid(), 'Pollo')::text, true);
select set_config('test.arroz', pg_temp.food(pg_temp.hid(), 'Arroz')::text, true);
select set_config('test.atun', pg_temp.food(pg_temp.hid(), 'Atún')::text, true);
select set_config('test.pollo_item', pg_temp.stock(pg_temp.t('pollo'), 5000)::text, true);
select set_config('test.arroz_item', pg_temp.stock(pg_temp.t('arroz'), 50)::text, true);
select set_config('test.atun_item', pg_temp.stock(pg_temp.t('atun'), 1000)::text, true);

-- 1. Guardar una puntual pendiente con dos personas (alimentos y estimación): no gasta stock
select set_config('test.e1', pg_temp.save(null, 0, jsonb_build_array(
  pg_temp.pf(pg_temp.a(), jsonb_build_array(pg_temp.it(pg_temp.t('pollo'), 200))),
  pg_temp.pe(pg_temp.b())))::text, true);
select is((select count(*)::int from public.extra_meals where household_id = pg_temp.hid()), 1, '1: se crea la puntual');
select is((select count(*)::int from public.extra_meal_people where extra_meal_id = pg_temp.t('e1')), 2, '1: dos personas');
select is((select count(*)::int from public.extra_meal_items where extra_meal_id = pg_temp.t('e1')), 1, '1: una línea de alimentos');
select is((select meal_time from public.extra_meals where id = pg_temp.t('e1')), time '17:30', '1: guarda su hora');
select is((select created_by from public.extra_meals where id = pg_temp.t('e1')), pg_temp.a(), '1: guarda quién la creó');
select is(pg_temp.pending(pg_temp.t('e1')), 2, '1: las dos quedan pendientes');
select is(pg_temp.qty(pg_temp.t('pollo_item')), 5000::numeric, '1: guardar no gasta stock');
select is((select kcal from public.extra_meal_people where extra_meal_id = pg_temp.t('e1') and user_id = pg_temp.a()),
  300::numeric, '1: guarda los macros de los alimentos');
select is((select estimate_text from public.extra_meal_people where extra_meal_id = pg_temp.t('e1') and user_id = pg_temp.b()),
  'Pizza', '1: guarda lo escrito');
select is((select kcal from public.extra_meal_people where extra_meal_id = pg_temp.t('e1') and user_id = pg_temp.b()),
  800::numeric, '1: y los macros de la estimación');

-- 2. Confirmar a una persona: sale del stock con su dueño, sin comida y con la puntual
select is(pg_temp.conf(pg_temp.t('e1'), pg_temp.a()), '[]'::jsonb, '2: sin faltas');
select is(pg_temp.qty(pg_temp.t('pollo_item')), 4800::numeric, '2: sale lo de A');
select is((select count(*)::int from public.stock_movements
  where extra_meal_id = pg_temp.t('e1') and meal is null and plan_date = pg_temp.today()
    and for_user = pg_temp.a() and kind = 'consume'), 1, '2: la salida lleva su fecha, su puntual y su dueño');
select ok((select confirmed_at is not null from public.extra_meal_people
  where extra_meal_id = pg_temp.t('e1') and user_id = pg_temp.a()), '2: A queda confirmada');
select ok((select confirmed_at is null from public.extra_meal_people
  where extra_meal_id = pg_temp.t('e1') and user_id = pg_temp.b()), '2: B sigue pendiente');

-- 3. Confirmar a las pendientes (null): una estimación no gasta stock
select is(pg_temp.conf(pg_temp.t('e1')), '[]'::jsonb, '3: confirma a las pendientes');
select is(pg_temp.qty(pg_temp.t('pollo_item')), 4800::numeric, '3: la estimación no gasta stock');
select is(pg_temp.moves(pg_temp.t('e1')), 1, '3: sigue habiendo una sola salida');
select is(pg_temp.pending(pg_temp.t('e1')), 0, '3: no queda nadie pendiente');

-- 4. Errores al confirmar o editar lo ya confirmado
select throws_ok(pg_temp.sql_conf(pg_temp.t('e1')), 'P0001', 'already_confirmed', '4: nadie pendiente: already_confirmed');
select throws_ok(pg_temp.sql_conf(pg_temp.t('e1'), pg_temp.a()), 'P0001', 'already_confirmed', '4: A ya confirmada');
select throws_ok(pg_temp.sql_conf(pg_temp.t('e1'), pg_temp.c()), 'P0001', 'not_found', '4: quien no está en la puntual: not_found');
select throws_ok(pg_temp.sql_conf(gen_random_uuid()), 'P0001', 'not_found', '4: puntual inexistente');
select throws_ok(
  pg_temp.sql_save(pg_temp.t('e1'), 0, jsonb_build_array(pg_temp.pe(pg_temp.a()))),
  'P0001', 'already_confirmed', '4: una confirmada no se edita');

-- 5. Deshacer a una persona: devuelve lo suyo y deja lo de la otra
select pg_temp.undo(pg_temp.t('e1'), pg_temp.a());
select is(pg_temp.qty(pg_temp.t('pollo_item')), 5000::numeric, '5: deshacer devuelve el stock');
select is(pg_temp.moves(pg_temp.t('e1')), 0, '5: sin salidas');
select ok((select confirmed_at is null from public.extra_meal_people
  where extra_meal_id = pg_temp.t('e1') and user_id = pg_temp.a()), '5: A vuelve a pendiente');
select ok((select confirmed_at is not null from public.extra_meal_people
  where extra_meal_id = pg_temp.t('e1') and user_id = pg_temp.b()), '5: B sigue confirmada');
select throws_ok(pg_temp.sql_undo(pg_temp.t('e1'), pg_temp.a()), 'P0001', 'not_found', '5: lo pendiente no se deshace');
select throws_ok(
  pg_temp.sql_save(pg_temp.t('e1'), 0, jsonb_build_array(pg_temp.pe(pg_temp.a()))),
  'P0001', 'already_confirmed', '5: con alguien confirmado tampoco se edita');
select pg_temp.undo(pg_temp.t('e1'), pg_temp.b());

-- 6. Editar una pendiente: cambia fecha, nombre y personas
select is(pg_temp.save(pg_temp.t('e1'), 1, jsonb_build_array(
  pg_temp.pf(pg_temp.a(), jsonb_build_array(pg_temp.it(pg_temp.t('atun'), 80)), '{}')), 'Cambiada'),
  pg_temp.t('e1'), '6: editar devuelve el mismo id');
select is((select name from public.extra_meals where id = pg_temp.t('e1')), 'Cambiada', '6: cambia el nombre');
select is((select plan_date from public.extra_meals where id = pg_temp.t('e1')), pg_temp.today() + 1, '6: cambia la fecha');
select is((select count(*)::int from public.extra_meal_people where extra_meal_id = pg_temp.t('e1')), 1, '6: quita a B');
select is((select food_id from public.extra_meal_items where extra_meal_id = pg_temp.t('e1')), pg_temp.t('atun'),
  '6: cambia las líneas');
select ok((select kcal is null from public.extra_meal_people where extra_meal_id = pg_temp.t('e1')),
  '6: macros no calculables = null');

-- 7. Validación
select throws_ok(pg_temp.sql_save(null, 0, jsonb_build_array(
  pg_temp.pf(pg_temp.a(), jsonb_build_array(pg_temp.it(pg_temp.t('pollo'), 100))) || '{"estimate":{"source":"manual"}}')),
  'P0001', 'invalid_extra', '7: no se mezclan alimentos y estimación');
select throws_ok(pg_temp.sql_save(null, 0, jsonb_build_array(
  pg_temp.pe(pg_temp.a()) || jsonb_build_object('items', jsonb_build_array(pg_temp.it(pg_temp.t('pollo'), 100))))),
  'P0001', 'invalid_extra', '7: una estimación no lleva alimentos');
select throws_ok(pg_temp.sql_save(null, 0, jsonb_build_array(
  pg_temp.pf(pg_temp.a(), jsonb_build_array(pg_temp.it(pg_temp.t('pollo'), 100)))), 'Fuera', true),
  'P0001', 'invalid_extra', '7: fuera de casa solo admite estimación');
select throws_ok(pg_temp.sql_save(null, 0, jsonb_build_array(pg_temp.pe(pg_temp.a()), pg_temp.pe(pg_temp.a()))),
  'P0001', 'invalid_extra', '7: una persona dos veces');
select throws_ok(pg_temp.sql_save(null, 0, jsonb_build_array(pg_temp.pe(pg_temp.c()))),
  'P0001', 'invalid_extra', '7: quien no es de la casa');
select throws_ok(pg_temp.sql_save(null, 0, '[]'::jsonb), 'P0001', 'invalid_extra', '7: sin personas');
select throws_ok(pg_temp.sql_save(null, 0, jsonb_build_array(pg_temp.pf(pg_temp.a(), '[]'::jsonb))),
  'P0001', 'invalid_extra', '7: alimentos sin líneas');
select throws_ok(pg_temp.sql_save(null, 0, jsonb_build_array(
  pg_temp.pf(pg_temp.a(), jsonb_build_array(pg_temp.it(pg_temp.t('pollo'), 0))))),
  'P0001', 'invalid_extra', '7: gramos a 0');
select throws_ok(pg_temp.sql_save(null, 0, jsonb_build_array(
  pg_temp.pf(pg_temp.a(), jsonb_build_array(pg_temp.it(pg_temp.t('pollo'), 20001))))),
  'P0001', 'invalid_extra', '7: gramos por encima de 20 000');
select throws_ok(pg_temp.sql_save(null, 0, jsonb_build_array(
  pg_temp.pf(pg_temp.a(), jsonb_build_array(pg_temp.it(pg_temp.t('pollo'), 10), pg_temp.it(pg_temp.t('pollo'), 20))))),
  'P0001', 'invalid_extra', '7: el mismo alimento dos veces');
select throws_ok(pg_temp.sql_save(null, 0, jsonb_build_array(
  pg_temp.pf(pg_temp.a(), jsonb_build_array(pg_temp.it(pg_temp.t('pollo'), 100)), '{"kcal":100}'))),
  'P0001', 'invalid_extra', '7: macros a medias');
select throws_ok(pg_temp.sql_save(null, 0, jsonb_build_array(
  pg_temp.pf(pg_temp.a(), jsonb_build_array(pg_temp.it(pg_temp.t('pollo'), 100)),
    '{"kcal":20001,"protein_g":1,"carbs_g":1,"fat_g":1}'))),
  'P0001', 'invalid_extra', '7: kcal por encima de 20 000');
select throws_ok(pg_temp.sql_save(null, 0, jsonb_build_array(
  pg_temp.pe(pg_temp.a(), '{"text":"x","source":"otra","kcal":1,"protein_g":1,"carbs_g":1,"fat_g":1}'))),
  'P0001', 'invalid_extra', '7: origen de estimación desconocido');
select throws_ok(pg_temp.sql_save(null, 0, jsonb_build_array(
  pg_temp.pe(pg_temp.a(), jsonb_build_object('text', repeat('x', 501), 'source', 'manual')))),
  'P0001', 'invalid_extra', '7: texto de más de 500 caracteres');
select throws_ok(pg_temp.sql_save(null, 0, jsonb_build_array(pg_temp.pe(pg_temp.a())), repeat('n', 81)),
  'P0001', 'invalid_extra', '7: nombre de más de 80 caracteres');
select throws_ok(pg_temp.sql_save(null, 0, jsonb_build_array(
  jsonb_build_object('user_id', pg_temp.a(), 'source', 'otra'))),
  'P0001', 'invalid_extra', '7: fuente desconocida');
select throws_ok(pg_temp.sql_save(null, 0, jsonb_build_array(
  pg_temp.pf(pg_temp.a(), jsonb_build_array(pg_temp.it(pg_temp.t('food_c'), 100))))),
  'P0001', 'not_found', '7: alimento de otra casa');
select throws_ok(pg_temp.sql_save(gen_random_uuid(), 0, jsonb_build_array(pg_temp.pe(pg_temp.a()))),
  'P0001', 'not_found', '7: editar una puntual que no existe');
select is((select count(*)::int from public.extra_meals where household_id = pg_temp.hid()), 1,
  '7: lo rechazado no deja nada guardado');

-- 8. Fuera de casa: solo estimación, sin stock, y el nombre es opcional
select set_config('test.e2', pg_temp.save(null, 0, jsonb_build_array(pg_temp.pe(pg_temp.b())), null, true)::text, true);
select ok((select away and name is null from public.extra_meals where id = pg_temp.t('e2')), '8: fuera y sin nombre');
select pg_temp.conf(pg_temp.t('e2'));
select is(pg_temp.moves(pg_temp.t('e2')), 0, '8: fuera de casa no gasta stock');
select is(pg_temp.qty(pg_temp.t('pollo_item')), 5000::numeric, '8: el stock sigue igual');

-- 9. Falta de stock: se apunta en missing, por persona, y deshacer lo borra
select set_config('test.e3', pg_temp.save(null, 0, jsonb_build_array(
  pg_temp.pf(pg_temp.a(), jsonb_build_array(pg_temp.it(pg_temp.t('arroz'), 80))))) ::text, true);
select set_config('test.gaps', pg_temp.conf(pg_temp.t('e3'))::text, true);
select is((current_setting('test.gaps')::jsonb->0->>'quantity')::numeric, 30::numeric, '9: devuelve lo que faltó');
select is((current_setting('test.gaps')::jsonb->0->>'user_id')::uuid, pg_temp.a(), '9: con su persona');
select is(pg_temp.qty(pg_temp.t('arroz_item')), 0::numeric, '9: sale lo que había');
select is((select missing from public.extra_meal_people where extra_meal_id = pg_temp.t('e3')),
  current_setting('test.gaps')::jsonb, '9: se apunta en missing');
select pg_temp.undo(pg_temp.t('e3'), pg_temp.a());
select is(pg_temp.qty(pg_temp.t('arroz_item')), 50::numeric, '9: deshacer devuelve lo que salió');
select is((select missing from public.extra_meal_people where extra_meal_id = pg_temp.t('e3')), '[]'::jsonb,
  '9: y deja de avisar de la falta');

-- 10. Fecha futura: se guarda pendiente pero no se confirma; se puede borrar
select set_config('test.e4', pg_temp.save(null, 2, jsonb_build_array(
  pg_temp.pf(pg_temp.a(), jsonb_build_array(pg_temp.it(pg_temp.t('pollo'), 100))))) ::text, true);
select throws_ok(pg_temp.sql_conf(pg_temp.t('e4')), 'P0001', 'future', '10: no se confirma una puntual futura');
select is(pg_temp.pending(pg_temp.t('e4')), 1, '10: sigue pendiente');
select pg_temp.del(pg_temp.t('e4'));
select is((select count(*)::int from public.extra_meals where id = pg_temp.t('e4')), 0, '10: borrar una pendiente la quita');
select is((select count(*)::int from public.extra_meal_items where extra_meal_id = pg_temp.t('e4')), 0, '10: y sus líneas');

-- 11. Fecha pasada: sin límite de días; borrar una confirmada devuelve el stock
select set_config('test.e5', pg_temp.save(null, -30, jsonb_build_array(
  pg_temp.pf(pg_temp.a(), jsonb_build_array(pg_temp.it(pg_temp.t('pollo'), 150))))) ::text, true);
select pg_temp.conf(pg_temp.t('e5'));
select is(pg_temp.qty(pg_temp.t('pollo_item')), 4850::numeric, '11: una puntual de hace 30 días se confirma');
select is((select m.plan_date from public.stock_movements m where m.extra_meal_id = pg_temp.t('e5')),
  pg_temp.today() - 30, '11: la salida lleva la fecha de la puntual');
select pg_temp.del(pg_temp.t('e5'));
select is(pg_temp.qty(pg_temp.t('pollo_item')), 5000::numeric, '11: borrar una confirmada devuelve al stock');
select is(pg_temp.moves(pg_temp.t('e5')), 0, '11: sin salidas');
select is((select count(*)::int from public.extra_meal_people where extra_meal_id = pg_temp.t('e5')), 0, '11: sin personas');

-- 12. Si lo que habría que devolver ya se ajustó, ni se deshace ni se borra
select set_config('test.e6', pg_temp.save(null, 0, jsonb_build_array(
  pg_temp.pf(pg_temp.a(), jsonb_build_array(pg_temp.it(pg_temp.t('atun'), 100))))) ::text, true);
select pg_temp.conf(pg_temp.t('e6'));
select is(pg_temp.qty(pg_temp.t('atun_item')), 900::numeric, '12: sale el atún');
select public.set_stock_quantity(pg_temp.hid(), pg_temp.t('atun_item'), 500, 'adjust');
select throws_ok(pg_temp.sql_undo(pg_temp.t('e6'), pg_temp.a()), 'P0001', 'confirmation_changed', '12: deshacer tras un ajuste');
select throws_ok(pg_temp.sql_del(pg_temp.t('e6')), 'P0001', 'confirmation_changed', '12: borrar tras un ajuste');
select is((select count(*)::int from public.extra_meals where id = pg_temp.t('e6')), 1, '12: la puntual sigue ahí');
select is(pg_temp.qty(pg_temp.t('atun_item')), 500::numeric, '12: y el ajuste también');

-- 13. Compatibilidad: confirm_meal sigue gastando con la firma de 7 argumentos y sin puntual
select lives_ok(
  format($$ select public.confirm_meal(%L, pg_temp.today(), 'breakfast',
    jsonb_build_array(jsonb_build_object('user_id', %L, 'status', 'eaten')),
    jsonb_build_array(jsonb_build_object('food_id', %L, 'quantity', 10, 'user_id', %L))) $$,
    pg_temp.hid(), pg_temp.a(), pg_temp.t('pollo'), pg_temp.a()),
  '13: confirm_meal sigue funcionando');
select is((select count(*)::int from public.stock_movements
  where household_id = pg_temp.hid() and meal = 'breakfast' and extra_meal_id is null and kind = 'consume'), 1,
  '13: su salida no lleva puntual');
select lives_ok(
  format($$ select public.undo_meal_confirmation(%L, pg_temp.today(), 'breakfast', %L) $$, pg_temp.hid(), pg_temp.a()),
  '13: y se deshace como siempre');
select is(pg_temp.qty(pg_temp.t('pollo_item')), 5000::numeric, '13: el stock vuelve');

-- 14. RLS: el intruso no ve ni escribe nada de otra casa
select pg_temp.login(pg_temp.c());
select is((select count(*)::int from public.extra_meals), 0, '14: C no ve las puntuales de otra casa');
select is((select count(*)::int from public.extra_meal_people), 0, '14: ni sus personas');
select is((select count(*)::int from public.extra_meal_items), 0, '14: ni sus líneas');
select throws_ok(
  format($$ select public.save_extra_meal(%L, null, current_date, time '10:00', null, false,
    '[{"user_id":"33333333-3333-3333-3333-333333333333","source":"estimate","estimate":{"source":"manual"}}]') $$, pg_temp.hid()),
  'P0001', 'not_member', '14: C no guarda en otra casa');
select throws_ok(
  format($$ select public.confirm_extra_meal(%L, %L, null) $$, pg_temp.hid(), pg_temp.t('e1')),
  'P0001', 'not_member', '14: C no confirma');
select throws_ok(
  format($$ select public.undo_extra_meal(%L, %L, %L) $$, pg_temp.hid(), pg_temp.t('e6'), pg_temp.a()),
  'P0001', 'not_member', '14: C no deshace');
select throws_ok(
  format($$ select public.delete_extra_meal(%L, %L) $$, pg_temp.hid(), pg_temp.t('e1')),
  'P0001', 'not_member', '14: C no borra');
select throws_ok(
  format($$ insert into public.extra_meals (household_id, plan_date, meal_time) values (%L, current_date, '10:00') $$,
    pg_temp.hidc()),
  '42501', null, '14: no se escribe directo en la tabla');

-- 15. Cualquier miembro puede, y tampoco se escribe directo siendo miembro
select pg_temp.login(pg_temp.b());
select is((select count(*)::int from public.extra_meals), 4, '15: B ve las puntuales de la casa');
select set_config('test.e7', pg_temp.save(null, 0, jsonb_build_array(pg_temp.pe(pg_temp.b())))::text, true);
select is((select created_by from public.extra_meals where id = pg_temp.t('e7')), pg_temp.b(), '15: B crea la suya');
select lives_ok(pg_temp.sql_conf(pg_temp.t('e7')), '15: B confirma');
select lives_ok(pg_temp.sql_del(pg_temp.t('e1')), '15: B borra la de A (pendiente)');
select throws_ok(
  format($$ update public.extra_meals set away = true where id = %L $$, pg_temp.t('e7')),
  '42501', null, '15: un miembro tampoco actualiza directo');
select lives_ok(pg_temp.sql_del(pg_temp.t('e7')), '15: B borra la suya confirmada');

-- 16. Claves foráneas compuestas y comprobaciones (como superusuario)
reset role;
select set_config('test.e8', (select id::text from public.extra_meals where household_id = pg_temp.hid() limit 1), true);
select throws_ok(
  format($$ insert into public.extra_meal_people (household_id, extra_meal_id, user_id, source, estimate_source)
    values (%L, %L, %L, 'estimate', 'manual') $$, pg_temp.hidc(), pg_temp.t('e8'), pg_temp.c()),
  '23503', null, '16: una persona no cruza de casa');
select throws_ok(
  format($$ insert into public.extra_meal_people (household_id, extra_meal_id, user_id, source, estimate_text)
    values (%L, %L, %L, 'foods', 'x') $$, pg_temp.hid(), pg_temp.t('e8'), pg_temp.b()),
  '23514', null, '16: lo escrito solo existe con una estimación');
select throws_ok(
  format($$ insert into public.extra_meal_items (household_id, extra_meal_id, user_id, food_id, grams)
    values (%L, %L, %L, %L, 10) $$, pg_temp.hid(), pg_temp.t('e8'), pg_temp.a(), pg_temp.t('food_c')),
  '23503', null, '16: un alimento de otra casa no entra');
select throws_ok(
  format($$ insert into public.stock_movements (household_id, item_id, kind, delta, plan_date, extra_meal_id)
    values (%L, %L, 'consume', -1, current_date, gen_random_uuid()) $$, pg_temp.hid(), pg_temp.t('atun_item')),
  '23503', null, '16: la salida de una puntual que no existe');
select throws_ok(
  format($$ insert into public.stock_movements (household_id, item_id, kind, delta, plan_date)
    values (%L, %L, 'consume', -1, current_date) $$, pg_temp.hid(), pg_temp.t('atun_item')),
  '23514', null, '16: fecha sin comida ni puntual no vale');
select throws_ok(
  format($$ insert into public.extra_meals (household_id, plan_date, meal_time, name)
    values (%L, current_date, '10:00', %L) $$, pg_temp.hid(), repeat('n', 81)),
  '23514', null, '16: nombre de más de 80 caracteres');
select throws_ok(
  format($$ delete from public.extra_meals where id = %L $$, pg_temp.t('e6')),
  '23503', null, '16: no se borra directo una puntual con salidas (NO ACTION)');

-- 17. Permisos de ejecución
select ok(not has_function_privilege('anon', 'public.save_extra_meal(uuid, uuid, date, time, text, boolean, jsonb)', 'execute'),
  '17: anon no guarda');
select ok(not has_function_privilege('anon', 'public.confirm_extra_meal(uuid, uuid, uuid)', 'execute'), '17: anon no confirma');
select ok(not has_function_privilege('anon', 'public.undo_extra_meal(uuid, uuid, uuid)', 'execute'), '17: anon no deshace');
select ok(not has_function_privilege('anon', 'public.delete_extra_meal(uuid, uuid)', 'execute'), '17: anon no borra');
select ok(has_function_privilege('authenticated', 'public.save_extra_meal(uuid, uuid, date, time, text, boolean, jsonb)', 'execute')
  and has_function_privilege('authenticated', 'public.confirm_extra_meal(uuid, uuid, uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.undo_extra_meal(uuid, uuid, uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.delete_extra_meal(uuid, uuid)', 'execute'),
  '17: los miembros sí pueden ejecutarlas');
select ok(not has_function_privilege('authenticated', 'private.undo_extra_person(uuid, uuid, uuid)', 'execute'),
  '17: el auxiliar no es ejecutable');
select ok(not has_function_privilege('authenticated',
  'private.consume_food(uuid, uuid, numeric, date, public.meal_type, uuid, uuid, uuid)', 'execute'),
  '17: consume_food tampoco');

-- 18. Borrar la casa se lleva la puntual y sus salidas (NO ACTION: la cascada no se atasca)
select lives_ok(format($$ delete from public.households where id = %L $$, pg_temp.hid()), '18: se borra la casa');
select is((select count(*)::int from public.extra_meals where household_id = pg_temp.hid()), 0, '18: sin puntuales');
select is((select count(*)::int from public.stock_movements where extra_meal_id is not null), 0, '18: ni salidas de puntual');

select * from finish();
rollback;
