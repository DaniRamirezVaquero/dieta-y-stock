-- Fase 26 A/A3/A5/A6 y corregir (issue 69): RPC de escritura del MCP (compra, comida puntual estimada y confirmar comida del plan). Solo service_role las
-- ejecuta y actúan como la persona del token.
begin;
create extension if not exists pgtap with schema extensions;
select plan(110);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.food(name text) returns uuid language sql as $$ select (current_setting('test.' || name))::uuid $$;

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select public.create_household('Casa C', 'Intruso');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid()), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');

reset role;
insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g, default_store, default_location)
values (current_setting('test.hid')::uuid, 'Pollo de prueba', 'other', 110, 23, 0, 2, 'butcher', 'fridge');
insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g, default_store, default_location, stock_mode)
values (current_setting('test.hid')::uuid, 'Perejil de prueba', 'other', 36, 3, 6, 0.8, 'greengrocer', 'fridge', 'presence');
insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g, default_store, default_location, is_household, stock_mode)
values (current_setting('test.hid')::uuid, 'Papel de prueba', 'other', 0, 0, 0, 0, 'mercadona', 'pantry', true, 'presence');
select set_config('test.pollo', (select id::text from public.foods where name = 'Pollo de prueba'), true),
       set_config('test.perejil', (select id::text from public.foods where name = 'Perejil de prueba'), true),
       set_config('test.papel', (select id::text from public.foods where name = 'Papel de prueba'), true);

-- 1-3. Nadie salvo service_role las ejecuta
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(format($f$select public.mcp_buy('11111111-1111-1111-1111-111111111111', %L, %L, 500, 'fridge', '2026-12-07')$f$,
  pg_temp.hid(), pg_temp.food('pollo')), '42501', null, 'un usuario normal no marca por el MCP');
select throws_ok(format($f$select public.mcp_unbuy('11111111-1111-1111-1111-111111111111', %L, %L, '{2026-12-07}')$f$,
  pg_temp.hid(), pg_temp.food('pollo')), '42501', null, 'ni desmarca');
select throws_ok(format($f$select public.mcp_add_shopping_extra('11111111-1111-1111-1111-111111111111', %L, %L, '2026-12-07', 100)$f$,
  pg_temp.hid(), pg_temp.food('pollo')), '42501', null, 'ni añade un extra');

-- Desde aquí, como la función del MCP.
reset role;
select set_config('role', 'service_role', true);

-- 4-6. Marcar comprado: entra al stock con su semana de compra, como la app, y queda auditado
select lives_ok(format($f$select public.mcp_buy('11111111-1111-1111-1111-111111111111', %L, %L, 500, 'fridge', '2026-12-07')$f$,
  pg_temp.hid(), pg_temp.food('pollo')), 'marca comprado el pollo');
select is((select sum(quantity)::int from public.stock_levels where food_id = pg_temp.food('pollo') and household_id = pg_temp.hid()),
  500, 'el stock tiene 500 g');
select is((select count(*)::int from public.stock_items where food_id = pg_temp.food('pollo') and list_week = '2026-12-07'),
  1, 'el envase lleva la semana de compra');
select is((select user_id::text from public.mcp_audit where tool = 'marcar_comprado'),
  '11111111-1111-1111-1111-111111111111', 'queda auditado quién lo marcó');

-- 7. «hay / no hay»: marcar apunta que hay
select lives_ok(format($f$select public.mcp_buy('22222222-2222-2222-2222-222222222222', %L, %L, 0, 'fridge', '2026-12-07')$f$,
  pg_temp.hid(), pg_temp.food('perejil')), 'marca el perejil como que hay');
select is((select in_stock from public.food_presence where food_id = pg_temp.food('perejil')), true, 'el perejil consta como que hay');

-- 8-9. Desmarcar deshace la compra intacta; no hay nada que deshacer la segunda vez
select is(public.mcp_unbuy('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.food('pollo'), '{2026-12-07}'), 1,
  'desmarca una compra');
select is((select count(*)::int from public.stock_items where food_id = pg_temp.food('pollo')), 0, 'el stock vuelve a estar vacío');
select throws_ok(format($f$select public.mcp_unbuy('11111111-1111-1111-1111-111111111111', %L, %L, '{2026-12-07}')$f$,
  pg_temp.hid(), pg_temp.food('pollo')), 'P0001', 'nothing_to_undo', 'sin compra no hay nada que deshacer');

-- 10. Una compra tocada no se deshace
select public.mcp_buy('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.food('pollo'), 500, 'fridge', '2026-12-07');
reset role;
update public.stock_items set opened_on = current_date where food_id = pg_temp.food('pollo');
select set_config('role', 'service_role', true);
select throws_ok(format($f$select public.mcp_unbuy('11111111-1111-1111-1111-111111111111', %L, %L, '{2026-12-07}')$f$,
  pg_temp.hid(), pg_temp.food('pollo')), 'P0001', 'stock_changed', 'un envase abierto no se deshace');

-- 11-13. Extra de la lista, como en la pantalla
select lives_ok(format($f$select public.mcp_add_shopping_extra('22222222-2222-2222-2222-222222222222', %L, %L, '2026-12-07', 300)$f$,
  pg_temp.hid(), pg_temp.food('pollo')), 'añade un extra');
select is((select grams::int from public.shopping_extras where food_id = pg_temp.food('pollo')), 300, 'el extra está en la lista');
select is((select user_id::text from public.mcp_audit where tool = 'anadir_extra_compra'),
  '22222222-2222-2222-2222-222222222222', 'queda auditado quién lo añadió');
select throws_ok(format($f$select public.mcp_add_shopping_extra('11111111-1111-1111-1111-111111111111', %L, %L, '2026-12-07', null)$f$,
  pg_temp.hid(), pg_temp.food('papel')), 'P0001', 'invalid_food', 'un producto de la casa no es un extra');

-- 17-19. Quien no es de la casa, o un alimento ajeno, no pasa
select throws_ok(format($f$select public.mcp_buy('33333333-3333-3333-3333-333333333333', %L, %L, 100, 'fridge', '2026-12-07')$f$,
  pg_temp.hid(), pg_temp.food('pollo')), 'P0001', 'not_member', 'el intruso no actúa en la casa A');
select throws_ok(format($f$select public.mcp_buy('11111111-1111-1111-1111-111111111111', %L, gen_random_uuid(), 100, 'fridge', '2026-12-07')$f$,
  pg_temp.hid()), 'P0001', 'invalid_food', 'un alimento que no es de la casa no entra');
-- 20-21. Comida puntual del agente (A5): un usuario normal no la ejecuta y el intruso no actúa en la casa A
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(format($f$select public.mcp_add_extra_meal('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date, '14:35', 'Cerveza', true,
  '[{"quien":"yo","texto":"Una cerveza","kcal":210,"proteina_g":2,"hidratos_g":18,"grasa_g":0}]'::jsonb)$f$,
  pg_temp.hid()), '42501', null, 'un usuario normal no mete puntuales por el MCP');
reset role;
select set_config('role', 'service_role', true);
select throws_ok(format($f$select public.mcp_add_extra_meal('33333333-3333-3333-3333-333333333333', %L,
  (now() at time zone 'Europe/Madrid')::date, '14:35', 'Cerveza', true,
  '[{"quien":"yo","texto":"Una cerveza","kcal":210,"proteina_g":2,"hidratos_g":18,"grasa_g":0}]'::jsonb)$f$,
  pg_temp.hid()), 'P0001', 'not_member', 'el intruso no mete puntuales en la casa A');

-- 22-26. Solo para el dueño del token: queda confirmada, con fuente agente y auditada
select lives_ok(format($f$select public.mcp_add_extra_meal('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date, '14:35', 'Cerveza Alhambra Roja', true,
  '[{"quien":"yo","texto":"Una Alhambra Reserva Roja de 33 cl","kcal":210,"proteina_g":2,"hidratos_g":18,"grasa_g":0}]'::jsonb)$f$,
  pg_temp.hid()), 'mete la puntual solo para mí');
select is((select count(*)::int from public.extra_meals where household_id = pg_temp.hid() and name = 'Cerveza Alhambra Roja'),
  1, 'la puntual existe');
select is((select count(*)::int from public.extra_meal_people x
  join public.extra_meals e on e.household_id = x.household_id and e.id = x.extra_meal_id
  where x.household_id = pg_temp.hid() and e.name = 'Cerveza Alhambra Roja'
    and x.user_id = '11111111-1111-1111-1111-111111111111'
    and x.source = 'estimate' and x.estimate_source = 'agente' and x.confirmed_at is not null),
  1, 'confirmada para mí con fuente agente');
select is((select x.kcal::int from public.extra_meal_people x
  join public.extra_meals e on e.household_id = x.household_id and e.id = x.extra_meal_id
  where x.household_id = pg_temp.hid() and e.name = 'Cerveza Alhambra Roja'),
  210, 'con los macros estimados por el agente');
select is((select count(*)::int from public.mcp_audit where tool = 'anadir_comida_puntual'
  and detail->'people'->0->>'quien' = 'yo' and not (detail ? 'texto')),
  1, 'auditada sin texto libre');

-- 27-29. Para los dos, con macros por persona
select lives_ok(format($f$select public.mcp_add_extra_meal('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date - 1, '21:15', 'Pizza compartida', false,
  '[{"quien":"yo","texto":"Media pizza cada uno","kcal":600,"proteina_g":25,"hidratos_g":70,"grasa_g":22},
    {"quien":"otra","texto":"Media pizza cada uno","kcal":450,"proteina_g":20,"hidratos_g":55,"grasa_g":16}]'::jsonb)$f$,
  pg_temp.hid()), 'mete la puntual para los dos');
select is((select count(*)::int from public.extra_meal_people x
  join public.extra_meals e on e.household_id = x.household_id and e.id = x.extra_meal_id
  where x.household_id = pg_temp.hid() and e.name = 'Pizza compartida' and x.confirmed_at is not null),
  2, 'confirmada para los dos');
select is((select x.kcal::int from public.extra_meal_people x
  join public.extra_meals e on e.household_id = x.household_id and e.id = x.extra_meal_id
  where x.household_id = pg_temp.hid() and e.name = 'Pizza compartida'
    and x.user_id = '22222222-2222-2222-2222-222222222222'),
  450, 'la otra persona lleva sus macros');

-- 30-32. Fecha futura y macros inválidos se rechazan sin crear nada
select throws_ok(format($f$select public.mcp_add_extra_meal('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date + 1, '14:35', 'Mañana', true,
  '[{"quien":"yo","texto":"Lo que sea","kcal":100,"proteina_g":1,"hidratos_g":10,"grasa_g":1}]'::jsonb)$f$,
  pg_temp.hid()), 'P0001', 'future', 'una fecha futura se rechaza');
select throws_ok(format($f$select public.mcp_add_extra_meal('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date, '14:35', 'Imposible', true,
  '[{"quien":"yo","texto":"Lo que sea","kcal":6000,"proteina_g":1,"hidratos_g":10,"grasa_g":1}]'::jsonb)$f$,
  pg_temp.hid()), 'P0001', 'invalid_extra', 'unas kcal fuera de rango se rechazan');
select is((select count(*)::int from public.extra_meals where household_id = pg_temp.hid()),
  2, 'los rechazos no crearon ninguna puntual');


-- 33-45. Fase 26 A6: confirmar una comida del plan (comida, saltada, fuera), sin pisar lo ya confirmado
select lives_ok(format($f$select public.mcp_confirm_meal('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date, 'lunch', 'comida',
  '[{"quien":"yo","kcal":800,"protein":60,"carbs":80,"fat":20,"from_pot":false}]'::jsonb,
  '[{"food_id":"%s","quantity":200,"user_id":"11111111-1111-1111-1111-111111111111"}]'::jsonb, null)$f$,
  pg_temp.hid(), pg_temp.food('pollo')), 'confirma el almuerzo como planificado');
select is((select status::text || ':' || kcal::int from public.meal_logs
  where household_id = pg_temp.hid() and meal = 'lunch' and user_id = '11111111-1111-1111-1111-111111111111'),
  'eaten:800', 'queda comido con los macros del plan');
select is((select coalesce(sum(quantity), 0)::int from public.stock_levels
  where food_id = pg_temp.food('pollo') and household_id = pg_temp.hid()),
  300, 'el stock descuenta lo comido, como en la app');
select throws_ok(format($f$select public.mcp_confirm_meal('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date, 'lunch', 'saltada', '[{"quien":"yo"}]'::jsonb, '[]'::jsonb, null)$f$,
  pg_temp.hid()), 'P0001', 'already_confirmed', 'ya confirmada no se pisa');
select lives_ok(format($f$select public.mcp_confirm_meal('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date, 'dinner', 'saltada',
  '[{"quien":"yo"},{"quien":"otra"}]'::jsonb, '[]'::jsonb, null)$f$,
  pg_temp.hid()), 'salta la cena para los dos');
select is((select count(*)::int from public.meal_logs
  where household_id = pg_temp.hid() and meal = 'dinner' and status = 'skipped' and kcal = 0),
  2, 'saltada para los dos, sin macros');
select lives_ok(format($f$select public.mcp_confirm_meal('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date, 'breakfast', 'fuera',
  '[{"quien":"yo","texto":"Una pizza","kcal":900,"protein":35,"carbs":110,"fat":32}]'::jsonb, '[]'::jsonb, null)$f$,
  pg_temp.hid()), 'marca el desayuno fuera con estimación del agente');
select is((select status::text || ':' || estimate_source || ':' || estimate_text from public.meal_logs
  where household_id = pg_temp.hid() and meal = 'breakfast' and user_id = '11111111-1111-1111-1111-111111111111'),
  'away:agente:Una pizza', 'fuera con fuente agente y su texto');
select throws_ok(format($f$select public.mcp_confirm_meal('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date + 1, 'lunch', 'comida', '[{"quien":"yo"}]'::jsonb, '[]'::jsonb, null)$f$,
  pg_temp.hid()), 'P0001', 'future', 'una comida futura no se confirma');
select throws_ok(format($f$select public.mcp_confirm_meal('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date - 8, 'lunch', 'comida', '[{"quien":"yo"}]'::jsonb, '[]'::jsonb, null)$f$,
  pg_temp.hid()), 'P0001', 'too_old', 'pasado el plazo de 7 días no se confirma');
select throws_ok(format($f$select public.mcp_confirm_meal('33333333-3333-3333-3333-333333333333', %L,
  (now() at time zone 'Europe/Madrid')::date, 'snack', 'saltada', '[{"quien":"yo"}]'::jsonb, '[]'::jsonb, null)$f$,
  pg_temp.hid()), 'P0001', 'not_member', 'el intruso no confirma en la casa A');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(format($f$select public.mcp_confirm_meal('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date, 'snack', 'saltada', '[{"quien":"yo"}]'::jsonb, '[]'::jsonb, null)$f$,
  pg_temp.hid()), '42501', null, 'un usuario normal no confirma por el MCP');
reset role;
select set_config('role', 'service_role', true);
select is((select count(*)::int from public.mcp_audit where tool = 'confirmar_comida'
  and not (detail ? 'texto')),
  3, 'cada confirmación auditada sin texto libre');


-- 47-56. Corregir una comida ya confirmada (issue 69): deshace y reconfirma, devolviendo el stock
select lives_ok(format($f$select public.mcp_replace_meal('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date, 'lunch', 'fuera',
  '[{"quien":"yo","texto":"Costillar y burrito","kcal":1100,"protein":55,"carbs":80,"fat":60}]'::jsonb, '[]'::jsonb, null)$f$,
  pg_temp.hid()), 'corrige el almuerzo confirmado a fuera');
select is((select status::text || ':' || kcal::int || ':' || estimate_source from public.meal_logs
  where household_id = pg_temp.hid() and meal = 'lunch' and user_id = '11111111-1111-1111-1111-111111111111'),
  'away:1100:agente', 'queda fuera con los macros estimados por el agente');
select is((select coalesce(sum(quantity), 0)::int from public.stock_levels
  where food_id = pg_temp.food('pollo') and household_id = pg_temp.hid()),
  500, 'el stock de lo autoconfirmado vuelve entero');
select lives_ok(format($f$select public.mcp_replace_meal('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date, 'dinner', 'comida',
  '[{"quien":"yo","kcal":700,"protein":50,"carbs":60,"fat":20,"from_pot":false}]'::jsonb,
  '[{"food_id":"%s","quantity":100,"user_id":"11111111-1111-1111-1111-111111111111"}]'::jsonb, null)$f$,
  pg_temp.hid(), pg_temp.food('pollo')), 'corrige la cena saltada a comida del plan');
select is((select status::text || ':' || kcal::int from public.meal_logs
  where household_id = pg_temp.hid() and meal = 'dinner' and user_id = '11111111-1111-1111-1111-111111111111'),
  'eaten:700', 'la cena queda comida; la otra persona sigue saltada');
select is((select coalesce(sum(quantity), 0)::int from public.stock_levels
  where food_id = pg_temp.food('pollo') and household_id = pg_temp.hid()),
  400, 'el stock descuenta lo corregido a comida');
select throws_ok(format($f$select public.mcp_replace_meal('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date, 'snack', 'saltada', '[{"quien":"yo"}]'::jsonb, '[]'::jsonb, null)$f$,
  pg_temp.hid()), 'P0001', 'not_found', 'sin confirmar no se corrige ni se crea');
select throws_ok(format($f$select public.mcp_replace_meal('33333333-3333-3333-3333-333333333333', %L,
  (now() at time zone 'Europe/Madrid')::date, 'lunch', 'saltada', '[{"quien":"yo"}]'::jsonb, '[]'::jsonb, null)$f$,
  pg_temp.hid()), 'P0001', 'not_member', 'el intruso no corrige en la casa A');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(format($f$select public.mcp_replace_meal('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date, 'lunch', 'saltada', '[{"quien":"yo"}]'::jsonb, '[]'::jsonb, null)$f$,
  pg_temp.hid()), '42501', null, 'un usuario normal no corrige por el MCP');
reset role;
select set_config('role', 'service_role', true);
select is((select count(*)::int from public.mcp_audit where tool = 'corregir_comida'
  and not (detail ? 'texto')),
  2, 'cada corrección auditada sin texto libre');

-- 57-67. Otra cosa, comida libre y deshacer (issue 477)
select throws_ok(format($f$select public.mcp_confirm_meal('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date, 'snack', 'otra_cosa', '[{"quien":"yo"}]'::jsonb, '[]'::jsonb, null)$f$,
  pg_temp.hid()), 'P0001', 'invalid_confirmation', 'otra cosa exige macros y detalle');
select lives_ok(format($f$select public.mcp_confirm_meal('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date, 'snack', 'otra_cosa',
  '[{"quien":"yo","kcal":55,"protein":11,"carbs":0,"fat":1,"detail":{"v":1,"mains":{},"lines":{},"other":[]}}]'::jsonb,
  '[{"food_id":"%s","quantity":50,"user_id":"11111111-1111-1111-1111-111111111111"}]'::jsonb, null)$f$,
  pg_temp.hid(), pg_temp.food('pollo')), 'apunta otra cosa en casa');
select is((select status::text from public.meal_logs where household_id = pg_temp.hid() and meal = 'snack'
  and user_id = '11111111-1111-1111-1111-111111111111'), 'other', 'queda como «otra cosa»');
select is((select coalesce(sum(quantity), 0)::int from public.stock_levels
  where food_id = pg_temp.food('pollo') and household_id = pg_temp.hid()), 350, 'y descuenta el stock');
select lives_ok(format($f$select public.mcp_undo_meal('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date, 'snack', '["yo"]'::jsonb)$f$, pg_temp.hid()), 'deshace lo apuntado');
select is((select coalesce(sum(quantity), 0)::int from public.stock_levels
  where food_id = pg_temp.food('pollo') and household_id = pg_temp.hid()), 400, 'el stock vuelve');
select throws_ok(format($f$select public.mcp_undo_meal('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date, 'snack', '["yo"]'::jsonb)$f$, pg_temp.hid()),
  'P0001', 'not_found', 'sin confirmar no hay nada que deshacer');
select lives_ok(format($f$select public.mcp_confirm_meal('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date, 'snack', 'libre',
  '[{"quien":"yo","away_size":"heavy"}]'::jsonb, '[]'::jsonb, null)$f$, pg_temp.hid()), 'marca una comida libre copiosa');
select is((select status::text || ':' || away_size::text from public.meal_logs where household_id = pg_temp.hid()
  and meal = 'snack' and user_id = '11111111-1111-1111-1111-111111111111'), 'free:heavy', 'queda como libre');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(format($f$select public.mcp_undo_meal('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date, 'snack', '["yo"]'::jsonb)$f$, pg_temp.hid()),
  '42501', null, 'un usuario normal no deshace por el MCP');
reset role;
select set_config('role', 'service_role', true);
select is((select count(*)::int from public.mcp_audit where tool = 'deshacer_confirmacion'), 1, 'deshacer queda auditado');

-- 68-76. Comida puntual completa (issue 477)
create function pg_temp.extra_people() returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('user_id', '11111111-1111-1111-1111-111111111111', 'source', 'foods',
    'items', jsonb_build_array(jsonb_build_object('food_id', pg_temp.food('pollo'), 'grams', 30)),
    'kcal', 33, 'protein_g', 7, 'carbs_g', 0, 'fat_g', 1));
$$;
select set_config('test.extra', (public.mcp_save_extra_meal('11111111-1111-1111-1111-111111111111', pg_temp.hid(), null,
  (now() at time zone 'Europe/Madrid')::date + 2, '18:00', 'Merienda futura', false, pg_temp.extra_people())->>'id'), true);
select is((select count(*)::int from public.extra_meal_people where extra_meal_id = current_setting('test.extra')::uuid
  and confirmed_at is null), 1, 'una puntual futura queda pendiente');
select throws_ok(format($f$select public.mcp_extra_meal_action('11111111-1111-1111-1111-111111111111', %L,
  %L, 'confirmar', '["yo"]'::jsonb)$f$, pg_temp.hid(), current_setting('test.extra')), 'P0001', 'future',
  'no se confirma antes de su día');
select lives_ok(format($f$select public.mcp_extra_meal_action('11111111-1111-1111-1111-111111111111', %L,
  %L, 'borrar', '["yo"]'::jsonb)$f$, pg_temp.hid(), current_setting('test.extra')), 'la borra');
select set_config('test.extra', (public.mcp_save_extra_meal('11111111-1111-1111-1111-111111111111', pg_temp.hid(), null,
  (now() at time zone 'Europe/Madrid')::date - 1, '18:00', 'Merienda de ayer', false, pg_temp.extra_people())->>'id'), true);
select is((select coalesce(sum(quantity), 0)::int from public.stock_levels
  where food_id = pg_temp.food('pollo') and household_id = pg_temp.hid()), 370, 'una pasada se confirma y sale del stock');
select lives_ok(format($f$select public.mcp_extra_meal_action('11111111-1111-1111-1111-111111111111', %L,
  %L, 'deshacer', '["yo"]'::jsonb)$f$, pg_temp.hid(), current_setting('test.extra')), 'se deshace');
select is((select coalesce(sum(quantity), 0)::int from public.stock_levels
  where food_id = pg_temp.food('pollo') and household_id = pg_temp.hid()), 400, 'y el stock vuelve');
select throws_ok(format($f$select public.mcp_extra_meal_action('33333333-3333-3333-3333-333333333333', %L,
  %L, 'borrar', '["yo"]'::jsonb)$f$, pg_temp.hid(), current_setting('test.extra')), 'P0001', 'not_member',
  'el intruso no toca las puntuales');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(format($f$select public.mcp_extra_meal_action('11111111-1111-1111-1111-111111111111', %L,
  %L, 'borrar', '["yo"]'::jsonb)$f$, pg_temp.hid(), current_setting('test.extra')), '42501', null,
  'un usuario normal no usa estas RPC');
reset role;
select set_config('role', 'service_role', true);
select is((select count(*)::int from public.mcp_audit where tool in ('guardar_comida_puntual', 'comida_puntual')), 4,
  'las escrituras de puntuales quedan auditadas');

-- 77-87. Batido y aligerar (issue 477)
select set_config('test.shake', public.mcp_shake('11111111-1111-1111-1111-111111111111', pg_temp.hid(), 'yo', 'anadir',
  (now() at time zone 'Europe/Madrid')::date, null, 'snack', pg_temp.food('pollo'), 30, false, true)::text, true);
select is((select grams::int from public.meal_additions where id = current_setting('test.shake')::uuid), 30, 'añade el batido');
select lives_ok(format($f$select public.mcp_shake('11111111-1111-1111-1111-111111111111', %L, 'yo', 'mover',
  (now() at time zone 'Europe/Madrid')::date, %L, 'mid_morning', %L, 25, true, false)$f$,
  pg_temp.hid(), current_setting('test.shake'), pg_temp.food('pollo')), 'lo mueve');
select is((select meal::text || ':' || grams::int || ':' || replaces_meal::text from public.meal_additions
  where id = current_setting('test.shake')::uuid), 'mid_morning:25:true', 'con su comida, dosis y modo');
select lives_ok(format($f$select public.mcp_shake('11111111-1111-1111-1111-111111111111', %L, 'yo', 'quitar',
  (now() at time zone 'Europe/Madrid')::date, %L, 'mid_morning', null, null, null, false)$f$,
  pg_temp.hid(), current_setting('test.shake')), 'lo quita');
select lives_ok(format($f$select public.mcp_set_compensation('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date, 'aceptar', 'accepted', '{"meals":[]}'::jsonb, false)$f$, pg_temp.hid()),
  'acepta un aligerado');
select lives_ok(format($f$select public.mcp_set_compensation('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date, 'rechazar', 'rejected', null, true)$f$, pg_temp.hid()), 'rechazar no lo borra');
select is((select choice || ':' || (compensation is not null)::text from public.day_compensations
  where household_id = pg_temp.hid() and user_id = '11111111-1111-1111-1111-111111111111'), 'rejected:true',
  'queda lo aceptado antes');
select lives_ok(format($f$select public.mcp_sync_meal_needs('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date, (now() at time zone 'Europe/Madrid')::date, '[]'::jsonb)$f$, pg_temp.hid()),
  'vuelve a subir lo que lleva cada comida');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(format($f$select public.mcp_set_compensation('11111111-1111-1111-1111-111111111111', %L,
  (now() at time zone 'Europe/Madrid')::date, 'deshacer', null, null, false)$f$, pg_temp.hid()), '42501', null,
  'un usuario normal no usa estas RPC');
reset role;
select set_config('role', 'service_role', true);
select is((select count(*)::int from public.mcp_audit where tool = 'batido_del_dia'), 3, 'el batido queda auditado');
select is((select count(*)::int from public.mcp_audit where tool = 'aligerar_dia'), 2, 'aligerar queda auditado');

-- 88-97. Stock (issue 475): plato preparado, raciones y corregir envase
reset role;
insert into public.dishes (household_id, name) values (pg_temp.hid(), 'Lentejas de prueba');
select set_config('test.dish', (select id::text from public.dishes where name = 'Lentejas de prueba'), true);
update public.foods set opens = true where id = pg_temp.food('pollo');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(format($f$select public.mcp_add_prepared('11111111-1111-1111-1111-111111111111', %L, %L, 2, 'fridge')$f$,
  pg_temp.hid(), pg_temp.food('dish')), '42501', null, 'un usuario normal no guarda platos por el MCP');
reset role;
select set_config('role', 'service_role', true);
select lives_ok(format($f$select public.mcp_add_prepared('11111111-1111-1111-1111-111111111111', %L, %L, 3, 'fridge')$f$,
  pg_temp.hid(), pg_temp.food('dish')), 'guarda tres raciones');
select is((select public.mcp_remove_dish_stock('11111111-1111-1111-1111-111111111111', pg_temp.hid(),
  pg_temp.food('dish'), 1, 'consume', null))::int, 1, 'quita una ración');
select is((select public.mcp_remove_dish_stock('11111111-1111-1111-1111-111111111111', pg_temp.hid(),
  pg_temp.food('dish'), null, 'discard', null))::int, 2, 'y después todas las que quedan');
select public.mcp_add_stock('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.food('pollo'), 1234, 'fridge');
select set_config('test.item', (select id::text from public.stock_levels
  where food_id = pg_temp.food('pollo') and household_id = pg_temp.hid() and quantity = 1234), true);
select lives_ok(format($f$select public.mcp_fix_stock('11111111-1111-1111-1111-111111111111', %L, %L, 600, true, 2)$f$,
  pg_temp.hid(), pg_temp.food('item')), 'corrige cantidad, abre y pone los días');
select is((select quantity::int || ':' || ((now() at time zone 'Europe/Madrid')::date - opened_on)::text
  from public.stock_levels where id = pg_temp.food('item')), '600:2', 'queda lo pedido');
select throws_ok(format($f$select public.mcp_fix_stock('11111111-1111-1111-1111-111111111111', %L, %L, 0, null, null)$f$,
  pg_temp.hid(), pg_temp.food('item')), 'P0001', 'invalid_stock', 'a 0 se rechaza');
select throws_ok(format($f$select public.mcp_fix_stock('33333333-3333-3333-3333-333333333333', %L, %L, 10, null, null)$f$,
  pg_temp.hid(), pg_temp.food('item')), 'P0001', 'not_member', 'el intruso no corrige envases');
select public.mcp_remove_stock('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.food('pollo'), null, 'consume', null);
select is((select coalesce(sum(quantity), 0)::int from public.stock_levels
  where food_id = pg_temp.food('pollo') and household_id = pg_temp.hid()), 0, '«todo» vacía todos los sitios');
select is((select count(*)::int from public.mcp_audit where tool in ('guardar_plato_preparado', 'corregir_envase')), 2,
  'quedan auditadas');

-- 98-. Productos de casa y ajustes de la compra (issue 475)
reset role;
select set_config('role', 'authenticated', true);
select throws_ok(format($f$select public.mcp_household_item('11111111-1111-1111-1111-111111111111', %L, 'crear', null,
  'Servilletas', null, 'other', null, null)$f$, pg_temp.hid()), '42501', null, 'un usuario normal no usa estas RPC');
reset role;
select set_config('role', 'service_role', true);
select set_config('test.serv', public.mcp_household_item('11111111-1111-1111-1111-111111111111', pg_temp.hid(), 'crear',
  null, 'Servilletas de prueba', 'pack', 'other', null, 2)::text, true);
select is((select in_stock::text || ':' || want_qty::int from public.food_presence where food_id = pg_temp.food('serv')),
  'false:2', 'crear lo deja en la lista con su cantidad');
select public.mcp_household_item('11111111-1111-1111-1111-111111111111', pg_temp.hid(), 'cantidad', pg_temp.food('serv'),
  null, null, null, null, 5);
select is((select want_qty::int from public.food_presence where food_id = pg_temp.food('serv')), 5, 'cambia la cantidad');
select lives_ok(format($f$select public.mcp_household_item('11111111-1111-1111-1111-111111111111', %L, 'pedir', %L,
  null, null, null, null, null)$f$, pg_temp.hid(), pg_temp.food('serv')), 'pedir sin cantidad mantiene la recordada');
select throws_ok(format($f$select public.mcp_household_item('11111111-1111-1111-1111-111111111111', %L, 'borrar', %L,
  null, null, null, null, null)$f$, pg_temp.hid(), pg_temp.food('pollo')), 'P0001', 'invalid_item',
  'la comida no se borra por aquí');
select public.mcp_household_item('11111111-1111-1111-1111-111111111111', pg_temp.hid(), 'borrar', pg_temp.food('serv'),
  null, null, null, null, null);
select is((select count(*)::int from public.foods where id = pg_temp.food('serv')), 0, 'borra el producto');
select is(public.mcp_set_margin('11111111-1111-1111-1111-111111111111', pg_temp.hid(), 12), 5, 'el margen devuelve el de antes');
select is(public.mcp_adjust_shopping('11111111-1111-1111-1111-111111111111', pg_temp.hid(), 'esta_vez_no',
  pg_temp.food('pollo'), '2026-12-07', null, null), 1, 'salta la fila');
select is(public.mcp_adjust_shopping('11111111-1111-1111-1111-111111111111', pg_temp.hid(), 'volver_a_pedir',
  pg_temp.food('pollo'), '2026-12-07', null, null), 1, 'y la vuelve a pedir');
select public.mcp_add_shopping_extra('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.food('pollo'), '2026-12-07', 100);
select cmp_ok(public.mcp_adjust_shopping('11111111-1111-1111-1111-111111111111', pg_temp.hid(), 'quitar_extra',
  pg_temp.food('pollo'), '2026-12-14', null, null), '>=', 1, 'quita lo añadido a mano');
select public.mcp_adjust_shopping('11111111-1111-1111-1111-111111111111', pg_temp.hid(), 'usar_equivalente',
  pg_temp.food('pollo'), null, pg_temp.food('perejil'), 100);
select is((select accepted from public.food_swaps where food_id = pg_temp.food('pollo')), true, 'acepta el equivalente');
select throws_ok(format($f$select public.mcp_adjust_shopping('33333333-3333-3333-3333-333333333333', %L, 'esta_vez_no',
  %L, '2026-12-07', null, null)$f$, pg_temp.hid(), pg_temp.food('pollo')), 'P0001', 'not_member', 'el intruso no ajusta');
select is((select count(*)::int from public.mcp_audit where tool in ('producto_de_casa', 'ajustar_compra', 'margen_compra')),
  9, 'quedan auditadas');

select is((select count(*)::int from public.mcp_audit), 40, 'cada escritura dejó su fila de auditoría');

select * from finish();
rollback;
