-- Fase 26 A/A3: RPC de escritura del MCP (compra). Solo service_role las ejecuta y actúan como la persona del token.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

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
select is((select count(*)::int from public.mcp_audit), 5, 'cada escritura dejó su fila de auditoría');

select * from finish();
rollback;
