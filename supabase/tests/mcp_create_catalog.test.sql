-- Issue 285: crear alimentos, platos y opciones propias por el MCP y asignarlas al plan.
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'uno@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'dos@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.id(name text) returns uuid language sql as $$ select (current_setting('test.' || name))::uuid $$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'Europe/Madrid')::date $$;
create function pg_temp.food_json(name text, product text) returns jsonb language sql as $$
  select jsonb_build_object(
    'name', name, 'category', 'protein', 'kcal_100g', 150, 'protein_100g', 12, 'carbs_100g', 8, 'fat_100g', 7,
    'default_store', 'mercadona', 'default_location', 'fridge', 'is_pantry_staple', false,
    'keeping', 'weekly', 'stock_mode', 'weighed', 'open_days', null, 'thaw_needed', true,
    'opened_location', '', 'main_kind', '', 'thaw_yield', '', 'restock_at', '', 'restock_qty', '',
    'portion_unit', 'Hamburguesa', 'purchase_unit', 'Bandeja', 'mercadona_product_id', product);
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Usuario 1')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid()), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Usuario 2');

reset role;
insert into public.mercadona_products (id, display_name, packaging, thumbnail_url, size_format, unit_size,
  total_units, unit_name, pack_size, search_name, published)
values ('12345', 'Hamburguesa de espinacas', 'Bandeja',
  'https://prod-mercadona.imgix.net/images/12345.jpg', 'kg', 0.4, 4, 'ud.', 0.1,
  'hamburguesa de espinacas bandeja', true),
  ('99999', 'Producto retirado', 'Bandeja', null, 'kg', 0.2, null, null, null, 'producto retirado bandeja', false);
insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g,
  default_store, default_location)
values (pg_temp.hid(), 'Pechuga de pollo', 'protein', 110, 23, 0, 2, 'butcher', 'fridge'),
  (pg_temp.hid(), 'Lentejas', 'carb', 340, 24, 49, 2, 'mercadona', 'pantry');
select set_config('test.pollo', (select id::text from public.foods where household_id = pg_temp.hid() and name = 'Pechuga de pollo'), true);
select set_config('test.lentejas', (select id::text from public.foods where household_id = pg_temp.hid() and name = 'Lentejas'), true);
insert into public.diets (id, household_id, name, starts_on) values
  ('aaaaaaaa-0000-0000-0000-0000000000d1', pg_temp.hid(), 'Dieta', pg_temp.today() - 7);
insert into public.diet_slots (id, household_id, diet_id, meal) values
  ('aaaaaaaa-0000-0000-0000-0000000000a1', pg_temp.hid(), 'aaaaaaaa-0000-0000-0000-0000000000d1', 'lunch');
insert into public.diet_options (id, household_id, slot_id, position, name) values
  ('aaaaaaaa-0000-0000-0000-0000000000e1', pg_temp.hid(), 'aaaaaaaa-0000-0000-0000-0000000000a1', 0,
   'Pollo con lentejas');

-- 1. Solo service_role
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(
  $f$select public.mcp_create_food('11111111-1111-1111-1111-111111111111', pg_temp.hid(),
    pg_temp.food_json('Hamburguesa de espinacas', '12345'),
    '[{"name":"Hamburguesa","grams":100},{"name":"Bandeja","grams":400}]'::jsonb, false)$f$,
  '42501', null, 'un usuario normal no crea alimentos por el MCP');
reset role;
select set_config('role', 'service_role', true);

-- 2-4. Crear alimento vinculado; reintentar con el nombre normalizado no duplica
select set_config('test.created_food', public.mcp_create_food(
  '11111111-1111-1111-1111-111111111111', pg_temp.hid(),
  pg_temp.food_json('Hamburguesa de espinacas', '12345'),
  '[{"name":"Hamburguesa","grams":100},{"name":"Bandeja","grams":400}]'::jsonb, false)::text, true);
select is((current_setting('test.created_food')::jsonb->>'created'), 'true', 'crea el alimento');
select set_config('test.hamburguesa', (current_setting('test.created_food')::jsonb->>'id'), true);
select is((select mercadona_product_id from public.foods where id = pg_temp.id('hamburguesa')),
  '12345', 'el vínculo queda en el producto preferido');
select is((public.mcp_create_food('11111111-1111-1111-1111-111111111111', pg_temp.hid(),
    pg_temp.food_json('hamburguesa de espinacas', '12345'), '[]'::jsonb, false)->>'duplicate'),
  'true', 'reintentar devuelve el existente');
select is((select count(*)::int from public.foods
  where household_id = pg_temp.hid() and name ilike 'hamburguesa de espinacas'),
  1, 'sin duplicar el alimento');

-- 5-7. Producto ya vinculado: avisa sin escribir; con el sí expreso vincula también; retirado, error
select is((public.mcp_create_food('11111111-1111-1111-1111-111111111111', pg_temp.hid(),
    pg_temp.food_json('Otra hamburguesa', '12345'),
    '[{"name":"Hamburguesa","grams":100},{"name":"Bandeja","grams":400}]'::jsonb, false)->>'product_linked'),
  'true', 'producto ya vinculado avisa');
select is((select count(*)::int from public.foods where household_id = pg_temp.hid() and name = 'Otra hamburguesa'),
  0, 'y no crea nada');
select is((public.mcp_create_food('11111111-1111-1111-1111-111111111111', pg_temp.hid(),
    pg_temp.food_json('Otra hamburguesa', '12345'),
    '[{"name":"Hamburguesa","grams":100},{"name":"Bandeja","grams":400}]'::jsonb, true)->>'created'),
  'true', 'con el sí expreso vincula también');
select throws_ok(
  $f$select public.mcp_create_food('11111111-1111-1111-1111-111111111111', pg_temp.hid(),
    pg_temp.food_json('Producto retirado', '99999'),
    '[{"name":"Hamburguesa","grams":100},{"name":"Bandeja","grams":400}]'::jsonb, false)$f$,
  'P0001', 'product_not_found', 'producto no publicado no crea a medias');

-- 8-11. Crear plato variante; reintentar no duplica; ingrediente ajeno se rechaza
select set_config('test.created_dish', public.mcp_create_dish(
  '11111111-1111-1111-1111-111111111111', pg_temp.hid(),
  '{"name":"Hamburguesa con lentejas","batch_friendly":false,"fridge_days":3,"steps":[],"fixed_proportion":false}'::jsonb,
  jsonb_build_array(
    jsonb_build_object('food_id', pg_temp.id('hamburguesa'), 'role', 'main_protein', 'amount', null,
      'unit_id', null, 'basis', null, 'counts_kcal', false, 'share_pct', 100),
    jsonb_build_object('food_id', pg_temp.id('lentejas'), 'role', 'main_carb', 'amount', null,
      'unit_id', null, 'basis', null, 'counts_kcal', false, 'share_pct', 100)))::text, true);
select is((current_setting('test.created_dish')::jsonb->>'created'), 'true', 'crea el plato');
select set_config('test.plato', (current_setting('test.created_dish')::jsonb->>'id'), true);
select is((public.mcp_create_dish('11111111-1111-1111-1111-111111111111', pg_temp.hid(),
    '{"name":"hamburguesa con lentejas","batch_friendly":false,"fridge_days":3,"steps":[],"fixed_proportion":false}'::jsonb,
    jsonb_build_array(jsonb_build_object('food_id', pg_temp.id('hamburguesa'), 'role', 'main_protein',
      'amount', null, 'unit_id', null, 'basis', null, 'counts_kcal', false, 'share_pct', 100)))->>'duplicate'),
  'true', 'reintentar el plato devuelve el existente');
select throws_ok(
  $f$select public.mcp_create_dish('11111111-1111-1111-1111-111111111111', pg_temp.hid(),
    '{"name":"Plato ajeno","batch_friendly":false,"fridge_days":3,"steps":[],"fixed_proportion":false}'::jsonb,
    jsonb_build_array(jsonb_build_object('food_id', gen_random_uuid(), 'role', 'main_protein',
      'amount', null, 'unit_id', null, 'basis', null, 'counts_kcal', false, 'share_pct', 100)))$f$,
  'P0001', 'invalid_ingredient', 'ingrediente que no existe se rechaza');

-- 12-16. Opción propia de almuerzo: con su plato vale; suelta o sin hidrato, no; duplicada devuelve la existente
select set_config('test.created_own', public.mcp_create_own_option(
  '11111111-1111-1111-1111-111111111111', pg_temp.hid(), 'lunch', 'Hamburguesa del domingo', '',
  jsonb_build_array(jsonb_build_object('dish_id', pg_temp.id('plato'))), false)::text, true);
select is((current_setting('test.created_own')::jsonb->>'created'), 'true', 'crea la opción propia');
select set_config('test.propia', (current_setting('test.created_own')::jsonb->>'id'), true);
select ok(exists (select 1 from public.diet_options o
  where o.household_id = pg_temp.hid() and o.own_option_id = pg_temp.id('propia')),
  'queda materializada en la dieta vigente');
select throws_ok(
  $f$select public.mcp_create_own_option('11111111-1111-1111-1111-111111111111', pg_temp.hid(), 'lunch',
    'Con suelto', '', jsonb_build_array(
      jsonb_build_object('dish_id', pg_temp.id('plato')),
      jsonb_build_object('food_id', pg_temp.id('pollo'), 'amount', 100, 'unit_id', null)), false)$f$,
  'P0001', 'invalid_option', 'en almuerzo no entran alimentos sueltos');
select is((public.mcp_create_own_option('11111111-1111-1111-1111-111111111111', pg_temp.hid(), 'lunch',
    'hamburguesa del domingo', '',
    jsonb_build_array(jsonb_build_object('dish_id', pg_temp.id('plato'))), false)->>'duplicate'),
  'true', 'reintentar la opción devuelve la existente');

-- 17-21. Asignar a la casa; una opción que no es propia no se asigna por esta vía
select set_config('test.fila_propia', (select id::text from public.diet_options
  where household_id = pg_temp.hid() and own_option_id = pg_temp.id('propia')), true);
select is((select detail->>'option_id' from public.mcp_audit
  where household_id = pg_temp.hid() and tool = 'crear_opcion_propia'),
  current_setting('test.fila_propia'), 'la auditoría de crear la propia lleva la fila materializada, no nulo');
select lives_ok(
  $f$select public.mcp_assign_own_option('11111111-1111-1111-1111-111111111111', pg_temp.hid(),
    pg_temp.today(), 'lunch', pg_temp.id('fila_propia'), true, false)$f$,
  'asigna la propia al almuerzo de hoy para la casa');
select is((select option_id from public.plan_choices
  where household_id = pg_temp.hid() and plan_date = pg_temp.today() and meal = 'lunch'),
  pg_temp.id('fila_propia'), 'queda elegida en el plan');
select throws_ok(
  $f$select public.mcp_assign_own_option('11111111-1111-1111-1111-111111111111', pg_temp.hid(),
    pg_temp.today(), 'lunch', 'aaaaaaaa-0000-0000-0000-0000000000e1', true, false)$f$,
  'P0001', 'invalid_choice', 'la opción de la dieta no se asigna como propia');

-- 22-23. Búsqueda con foto como service_role y auditoría de las cuatro escrituras
select is((select thumbnail_url from public.search_mercadona_products('hamburguesa', 5) limit 1),
  'https://prod-mercadona.imgix.net/images/12345.jpg', 'la búsqueda devuelve la foto');
select is((select count(distinct tool)::int from public.mcp_audit where household_id = pg_temp.hid()
  and tool in ('crear_alimento', 'crear_plato', 'crear_opcion_propia', 'asignar_opcion_propia')),
  4, 'las cuatro escrituras quedan auditadas');

select * from finish();
rollback;
