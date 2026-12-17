begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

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
create function pg_temp.swap(a int, b int, house uuid default null) returns text language sql as $$
  select format('select public.replace_diet_food(%L, %L, %L)', coalesce(house, pg_temp.hid()), pg_temp.id(a), pg_temp.id(b))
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

insert into public.mercadona_products (id, display_name, size_format, unit_size, search_name)
  values ('9301', 'Papel higiénico', 'ud', 12, 'papel higienico') on conflict do nothing;

-- Casa C (intruso) y casa A (admin + pareja)
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid()), true);
select public.import_diet(pg_temp.hid(), pg_temp.payload());
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');

-- 1. Un miembro cambia el alimento: elementos de la dieta (3), ingredientes del plato 20 (2), plato 21 con ambos (error aparte) y bebida (1)
select throws_ok(pg_temp.swap(1, 2), 'P0001', 'food_in_dish', 'un plato que ya lleva el alimento nuevo no se junta');
select is((select count(*)::int from public.diet_option_items where food_id = pg_temp.id(1)), 3,
  'si falla, no se cambia nada (todo o nada)');

-- Se quita el plato que choca y se repite
delete from public.dish_ingredients where food_id = pg_temp.id(2) and dish_id = pg_temp.id(21);
select is(public.replace_diet_food(pg_temp.hid(), pg_temp.id(1), pg_temp.id(2)), 7, 'cambia 3 elementos, 3 ingredientes y 1 dieta');

select is((select count(*)::int from public.diet_option_items where food_id = pg_temp.id(1)), 0, 'ningún elemento queda con el viejo');
select is((select count(*)::int from public.dish_ingredients where food_id = pg_temp.id(1)), 0, 'ningún ingrediente queda con el viejo');
select results_eq(
  $$ select breakfast_milk_food_id, breakfast_coffee_food_id from public.diets where household_id = pg_temp.hid() $$,
  format($$ values (%L::uuid, %L::uuid) $$, pg_temp.id(2), pg_temp.id(4)),
  'la leche cambia y el café no'
);

-- 2-4. Unidades: «Yogur» (mismo nombre, otra capitalización) se queda en unidades; «Tarro» no existe en el nuevo → gramos; sin unidad no cambia
select results_eq(
  $$ select amount, unit_id from public.diet_option_items where food_id = pg_temp.id(2) order by position $$,
  format($$ values (400.00::numeric, null::uuid), (3.00::numeric, %L::uuid), (80.00::numeric, null::uuid) $$, pg_temp.id(53)),
  'dos tarros pasan a 400 g, 3 yogures siguen en yogures y los gramos no cambian'
);
select results_eq(
  $$ select amount, unit_id from public.dish_ingredients where dish_id = pg_temp.id(22) $$,
  $$ values (400.00::numeric, null::uuid) $$,
  'el ingrediente de un plato también pasa de 2 tarros a 400 g'
);
select results_eq(
  $$ select min_amount, max_amount, share_pct from public.dish_ingredients where dish_id = pg_temp.id(20) and role = 'main_protein' $$,
  $$ values (100.00::numeric, 200.00::numeric, 100.00::numeric) $$,
  'el rango y el reparto de una principal no se tocan'
);
select is((select food_id from public.diet_option_items where food_id <> pg_temp.id(2) and amount = 30), pg_temp.id(3),
  'lo demás de la dieta no cambia');

-- 5-8. Lo que no vale
select throws_ok(pg_temp.swap(2, 2), 'P0001', 'not_found', 'no se cambia un alimento por sí mismo');
select throws_ok(pg_temp.swap(2, 99), 'P0001', 'not_found', 'el nuevo tiene que existir');
select throws_ok(pg_temp.swap(99, 2), 'P0001', 'not_found', 'el viejo tiene que existir');
select throws_ok(pg_temp.swap(2, 3, current_setting('test.hid_c')::uuid), 'P0001', 'not_member', 'no se cambia en una casa ajena');

-- 9. No se cambia por un producto de la casa
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.papel', public.add_household_item(pg_temp.hid(), '9301')::text, true);
select throws_ok(format($$ select public.replace_diet_food(%L, %L, %L) $$, pg_temp.hid(), pg_temp.id(3), current_setting('test.papel')),
  'P0001', 'not_found', 'un producto de la casa no sustituye a un alimento');

-- 10. Un usuario de otra casa no puede
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok(pg_temp.swap(2, 3), 'P0001', 'not_member', 'el intruso no cambia nada en la casa A');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is((select count(*)::int from public.diet_option_items where food_id = pg_temp.id(2)), 3, 'y la dieta sigue igual');

select * from finish();
rollback;
