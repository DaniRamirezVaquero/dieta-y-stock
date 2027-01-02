-- Issue 474: consultar, editar y borrar alimentos por el MCP (solo service_role, como la persona del token).
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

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
select set_config('test.hid', public.create_household('Casa A', 'Admin demo')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid()), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja demo');

reset role;
insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g, default_store, default_location)
select current_setting('test.hid')::uuid, n, 'other', 100, 10, 5, 2, 'mercadona', 'fridge'
from unnest(array['Yogur de prueba', 'Queso de prueba', 'Leche de prueba', 'Avena de prueba']) n;
select set_config('test.yogur', (select id::text from public.foods where name = 'Yogur de prueba'), true),
       set_config('test.queso', (select id::text from public.foods where name = 'Queso de prueba'), true),
       set_config('test.leche', (select id::text from public.foods where name = 'Leche de prueba'), true),
       set_config('test.avena', (select id::text from public.foods where name = 'Avena de prueba'), true);
-- La otra persona: toma el queso en lugar de la avena y no toma la leche.
insert into public.food_exclusions (household_id, user_id, food_id, substitute_food_id) values
  (current_setting('test.hid')::uuid, '22222222-2222-2222-2222-222222222222',
   current_setting('test.avena')::uuid, current_setting('test.queso')::uuid);

create function pg_temp.state(food text) returns jsonb language sql as $$
  select public.mcp_food_state('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.food(food));
$$;
create function pg_temp.sheet(food text, extra jsonb) returns jsonb language sql as $$
  select jsonb_build_object('id', f.id, 'name', f.name, 'category', f.category, 'kcal_100g', f.kcal_100g,
    'protein_100g', f.protein_100g, 'carbs_100g', f.carbs_100g, 'fat_100g', f.fat_100g,
    'default_store', f.default_store, 'default_location', f.default_location) || extra
  from public.foods f where f.id = pg_temp.food(food);
$$;
create function pg_temp.edit(food text, sheet jsonb, version text default null) returns jsonb language sql as $$
  select public.mcp_edit_food('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.food(food),
    coalesce(version, pg_temp.state(food)->>'version'), sheet, '[]'::jsonb);
$$;

-- 1-3. Nadie salvo service_role las ejecuta
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(format($f$select public.mcp_food_state('11111111-1111-1111-1111-111111111111', %L, %L)$f$,
  pg_temp.hid(), pg_temp.food('yogur')), '42501', null, 'un usuario normal no consulta por el MCP');
select throws_ok(format($f$select public.mcp_edit_food('11111111-1111-1111-1111-111111111111', %L, %L, 'x')$f$,
  pg_temp.hid(), pg_temp.food('yogur')), '42501', null, 'ni edita');
select throws_ok(format($f$select public.mcp_delete_food('11111111-1111-1111-1111-111111111111', %L, %L, 'x')$f$,
  pg_temp.hid(), pg_temp.food('yogur')), '42501', null, 'ni borra');

reset role;
select set_config('role', 'service_role', true);

-- 4. Otra casa
select throws_ok(format($f$select public.mcp_delete_food('33333333-3333-3333-3333-333333333333', %L, %L, 'x')$f$,
  pg_temp.hid(), pg_temp.food('yogur')), 'P0001', 'not_member', 'el intruso no borra');

-- 5-7. Editar: cambia lo enviado y deja intacto lo demás; queda auditado
select is(pg_temp.edit('yogur', pg_temp.sheet('yogur', '{"default_location":"pantry","opened_location":"fridge"}'))->>'updated',
  'true', 'edita el sitio y el sitio al abrir');
select is((select default_location::text || ':' || opened_location::text || ':' || kcal_100g::int || ':' || stock_mode::text
  from public.foods where id = pg_temp.food('yogur')), 'pantry:fridge:100:weighed', 'lo no mencionado no cambia');
select is((select count(*)::int from public.mcp_audit where tool = 'editar_alimento'), 1, 'queda auditado');

-- 8-9. La ficha cambió entre leer y escribir: no se pisa
select set_config('test.version', pg_temp.state('yogur')->>'version', true);
reset role;
update public.foods set kcal_100g = 120 where id = pg_temp.food('yogur');
select set_config('role', 'service_role', true);
select is(pg_temp.edit('yogur', pg_temp.sheet('yogur', '{"kcal_100g":90}'), current_setting('test.version'))->>'changed',
  'true', 'con la versión vieja no escribe');
select is((select kcal_100g::int from public.foods where id = pg_temp.food('yogur')), 120, 'queda lo de la otra persona');

-- 10. Renombrar a un nombre que ya existe
select is(pg_temp.edit('yogur', pg_temp.sheet('yogur', '{"name":"queso de PRUEBA"}'))->>'duplicate', 'true',
  'un nombre repetido no entra');

-- 11-12. Pasar a «hay o no hay» con envases deja apuntado que hay
select public.mcp_buy('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.food('yogur'), 500, 'fridge', '2026-12-07');
select is(pg_temp.edit('yogur', pg_temp.sheet('yogur', '{"stock_mode":"presence"}'))->>'updated', 'true', 'cambia el modo');
select is((select in_stock from public.food_presence where food_id = pg_temp.food('yogur')), true, 'consta que hay');

-- 13-14. Equivalentes
select public.mcp_edit_food('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.food('leche'),
  pg_temp.state('leche')->>'version', join_food => pg_temp.food('avena'));
select is((select count(distinct equivalence_group)::int from public.foods
  where id in (pg_temp.food('leche'), pg_temp.food('avena'))), 1, 'unidos en un grupo');
select public.mcp_edit_food('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.food('leche'),
  pg_temp.state('leche')->>'version', leave_group => true);
select is((select count(*)::int from public.foods where id in (pg_temp.food('leche'), pg_temp.food('avena'))
  and equivalence_group is not null), 0, 'al salir no queda un grupo de uno');

-- 15-16. El estado dice lo que se pierde y de la otra persona solo que es de alguien
select is((pg_temp.state('yogur')->'lose'->>'stock_grams')::numeric::int, 500, 'dice el stock');
select ok((pg_temp.state('queso')->'blockers'->>'other_substitute')::boolean
  and pg_temp.state('queso')::text not like '%Avena%' and pg_temp.state('queso')::text not like '%22222222%',
  'de la otra persona no dice qué ni quién');

-- 17-18. Bloqueado: no borra
select is(public.mcp_delete_food('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.food('queso'),
  pg_temp.state('queso')->>'key')->>'blocked', 'true', 'el sustituto de alguien no se borra');
select is((select count(*)::int from public.foods where id = pg_temp.food('queso')), 1, 'sigue ahí');

-- 19-21. Clave caducada: no borra y devuelve el estado nuevo
select set_config('test.key', pg_temp.state('yogur')->>'key', true);
select public.mcp_buy('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.food('yogur'), 0, 'fridge', '2026-12-07');
reset role;
insert into public.shopping_extras (household_id, food_id, list_week, grams)
values (current_setting('test.hid')::uuid, current_setting('test.yogur')::uuid, '2026-12-07', 100);
select set_config('role', 'service_role', true);
select set_config('test.answer', public.mcp_delete_food('11111111-1111-1111-1111-111111111111', pg_temp.hid(),
  pg_temp.food('yogur'), current_setting('test.key'))::text, true);
select is(current_setting('test.answer')::jsonb->>'changed', 'true', 'la clave ya no vale');
select is(current_setting('test.answer')::jsonb->'state'->>'key', pg_temp.state('yogur')->>'key', 'devuelve la nueva');
select is((select count(*)::int from public.foods where id = pg_temp.food('yogur')), 1, 'no ha borrado');

-- 22-25. Con la clave buena borra, con su stock, y queda auditado
select is(public.mcp_delete_food('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.food('yogur'),
  pg_temp.state('yogur')->>'key')->>'deleted', 'true', 'borra');
select is((select count(*)::int from public.stock_items where food_id = pg_temp.food('yogur')), 0, 'y su stock');
select is((select count(*)::int from public.mcp_audit where tool = 'borrar_alimento'), 1, 'queda auditado');
select throws_ok(format($f$select public.mcp_food_state('11111111-1111-1111-1111-111111111111', %L, %L)$f$,
  pg_temp.hid(), pg_temp.food('yogur')), 'P0001', 'not_found', 'ya no existe');

select * from finish();
rollback;
