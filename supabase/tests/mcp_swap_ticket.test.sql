-- Issue 475 (D y E): sustituir solo en la dieta vigente e importar un ticket por el MCP.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.id(n int) returns uuid language sql immutable as $$
  select ('00000002-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.mcp_swap(diet uuid, a int, b int, who uuid default '11111111-1111-1111-1111-111111111111') returns text
language sql as $$
  select format('select public.mcp_replace_in_diet(%L, %L, %L, %L, %L)', who, pg_temp.hid(), diet, pg_temp.id(a), pg_temp.id(b))
$$;

-- Alimentos: 1 yogur natural (unidad «Yogur» 125 g y «Tarro» 200 g), 2 yogur griego (unidad «yogur» 150 g), 3 pan, 4 leche.
-- Plato 20: yogur de principal (rango 100-200 g) y pan; plato 22: 2 tarros; plato 21: yogur y yogur griego a la vez.
create function pg_temp.payload() returns jsonb language sql as $$
  select jsonb_build_object(
    'foods', (select jsonb_agg(jsonb_build_object('id', pg_temp.id(n), 'name', 'Alimento ' || n,
        'category', 'other', 'kcal_100g', 100, 'protein_100g', 1, 'carbs_100g', 1, 'fat_100g', 1,
        'default_store', 'other', 'default_location', 'pantry', 'is_pantry_staple', false))
      from generate_series(1, 4) n),
    'units', jsonb_build_array(
      jsonb_build_object('id', pg_temp.id(51), 'food_id', pg_temp.id(1), 'name', 'Yogur', 'grams', 125),
      jsonb_build_object('id', pg_temp.id(52), 'food_id', pg_temp.id(1), 'name', 'Tarro', 'grams', 200),
      jsonb_build_object('id', pg_temp.id(53), 'food_id', pg_temp.id(2), 'name', 'yogur', 'grams', 150)),
    'dishes', jsonb_build_array(
      jsonb_build_object('id', pg_temp.id(20), 'name', 'Bol', 'fridge_days', 3, 'ingredients', jsonb_build_array(
        jsonb_build_object('food_id', pg_temp.id(1), 'role', 'main_protein', 'min_amount', 100, 'max_amount', 200),
        jsonb_build_object('food_id', pg_temp.id(3), 'role', 'peripheral', 'amount', 30, 'basis', 'serving'))),
      jsonb_build_object('id', pg_temp.id(22), 'name', 'Tarro', 'fridge_days', 3, 'ingredients', jsonb_build_array(
        jsonb_build_object('food_id', pg_temp.id(1), 'role', 'peripheral', 'amount', 2, 'unit_id', pg_temp.id(52), 'basis', 'serving'))),
      jsonb_build_object('id', pg_temp.id(21), 'name', 'Postre', 'fridge_days', 3, 'ingredients', jsonb_build_array(
        jsonb_build_object('food_id', pg_temp.id(1), 'role', 'staple', 'amount', 100),
        jsonb_build_object('food_id', pg_temp.id(2), 'role', 'staple', 'amount', 50)))),
    'diet', jsonb_build_object('name', 'Dieta', 'starts_on', '2026-11-02', 'first_meal', 'breakfast',
      'rotation_weeks', 1, 'breakfast_milk_food_id', pg_temp.id(1), 'breakfast_coffee_food_id', pg_temp.id(4),
      'slots', jsonb_build_array(
        jsonb_build_object('id', pg_temp.id(10), 'meal', 'breakfast', 'week', null, 'weekday', null,
          'is_free', false, 'options', jsonb_build_array(
            jsonb_build_object('id', pg_temp.id(11), 'name', 'Yogur', 'items', jsonb_build_array(
              jsonb_build_object('food_id', pg_temp.id(1), 'amount', 2, 'unit_id', pg_temp.id(52)),
              jsonb_build_object('food_id', pg_temp.id(1), 'amount', 3, 'unit_id', pg_temp.id(51)),
              jsonb_build_object('food_id', pg_temp.id(1), 'amount', 80),
              jsonb_build_object('food_id', pg_temp.id(3), 'amount', 30))))))));
$$;


select pg_temp.login('33333333-3333-3333-3333-333333333333');
select public.create_household('Casa C', 'Intruso');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select public.import_diet(pg_temp.hid(), pg_temp.payload());

reset role;
select set_config('test.diet', (select id::text from public.diets where household_id = pg_temp.hid()), true);
-- La vigente usa además el plato 22 (2 tarros), no el 20 ni el 21.
insert into public.diet_option_items (household_id, option_id, position, dish_id)
values (pg_temp.hid(), (select o.id from public.diet_options o where o.household_id = pg_temp.hid() limit 1), 9, pg_temp.id(22));
-- Una dieta antigua con el mismo alimento.
insert into public.diets (household_id, name, starts_on, first_meal, rotation_weeks)
values (pg_temp.hid(), 'Antigua', '2026-01-05', 'breakfast', 1);
insert into public.diet_slots (household_id, diet_id, meal, is_free)
select pg_temp.hid(), id, 'breakfast', false from public.diets where name = 'Antigua';
insert into public.diet_options (household_id, slot_id, position, name, selected)
select pg_temp.hid(), s.id, 0, 'Vieja', true from public.diet_slots s join public.diets d on d.id = s.diet_id where d.name = 'Antigua';
insert into public.diet_option_items (household_id, option_id, position, food_id, amount)
select pg_temp.hid(), o.id, 0, pg_temp.id(1), 80 from public.diet_options o where o.name = 'Vieja';

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(pg_temp.mcp_swap(current_setting('test.diet')::uuid, 1, 2), '42501', null, 'un usuario normal no usa la RPC');
reset role;
select set_config('role', 'service_role', true);
select throws_ok(pg_temp.mcp_swap(gen_random_uuid(), 1, 2), 'P0001', 'diet_changed', 'solo la dieta que se enseñó');
select throws_ok(pg_temp.mcp_swap(current_setting('test.diet')::uuid, 1, 2, '33333333-3333-3333-3333-333333333333'),
  'P0001', 'not_member', 'el intruso no cambia nada');
select is(public.mcp_replace_in_diet('11111111-1111-1111-1111-111111111111', pg_temp.hid(),
  current_setting('test.diet')::uuid, pg_temp.id(1), pg_temp.id(2)), 5, '3 elementos, 1 ingrediente y la leche');
select is((select count(*)::int from public.diet_option_items i join public.diet_options o on o.id = i.option_id
  where o.name = 'Vieja' and i.food_id = pg_temp.id(1)), 1, 'la dieta antigua no cambia');
select is((select count(*)::int from public.dish_ingredients where dish_id = pg_temp.id(20) and food_id = pg_temp.id(1)), 1,
  'un plato que la vigente no usa no cambia');
select is((select food_id::text || ':' || amount::int || ':' || (unit_id is null)::text from public.dish_ingredients
  where dish_id = pg_temp.id(22)), pg_temp.id(2)::text || ':400:true', 'sin esa unidad en el nuevo pasa a gramos');
select throws_ok(pg_temp.mcp_swap(current_setting('test.diet')::uuid, 1, 2), 'P0001', 'nothing_to_change',
  'sin nada que cambiar no escribe');

reset role;
update public.foods set stock_mode = 'presence' where id = pg_temp.id(4);
select set_config('role', 'service_role', true);
create function pg_temp.receipt() returns jsonb language sql as $$
  select jsonb_build_object('code', '0000-000-000001', 'purchased_on', '2026-11-03', 'list_week', '2026-11-02',
    'lines', jsonb_build_array(
      jsonb_build_object('alias', 'pan', 'action', 'stock', 'food_id', pg_temp.id(3), 'quantity', 500, 'unit_grams', 500),
      jsonb_build_object('alias', 'cafe', 'action', 'stock', 'food_id', pg_temp.id(4), 'quantity', 1, 'unit_grams', 1),
      jsonb_build_object('alias', 'bolsa', 'action', 'ignore')));
$$;
select is(public.mcp_import_receipt('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.receipt()), 3, 'importa');
select is((select coalesce(sum(quantity), 0)::int from public.stock_levels where food_id = pg_temp.id(3)), 500, 'entra al stock');
select is((select in_stock from public.food_presence where food_id = pg_temp.id(4)), true, 'lo de «hay / no hay» queda como que hay');
select throws_ok($f$select public.mcp_import_receipt('11111111-1111-1111-1111-111111111111', pg_temp.hid(), pg_temp.receipt())$f$,
  'P0001', 'receipt_already_imported', 'dos veces no cambia nada');
select is((select count(*)::int from public.mcp_audit where household_id = pg_temp.hid()), 2, 'quedan auditadas');
select is((select detail from public.mcp_audit where tool = 'importar_ticket'), '{"lines": 3}'::jsonb,
  'sin código ni descripciones en la auditoría');

select * from finish();
rollback;
