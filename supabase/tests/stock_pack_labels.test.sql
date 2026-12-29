begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.pack(g numeric, d text, m text, c text default null) returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('grams', g, 'meal_date', d, 'meal', m, 'cut', c))
$$;
create function pg_temp.add(food uuid, q numeric, packs jsonb, week text default null) returns uuid language sql as $$
  select public.add_stock(pg_temp.t('hid'), jsonb_strip_nulls(jsonb_build_object('food_id', food, 'quantity', q,
    'location', 'freezer', 'kind', 'purchase', 'list_week', week, 'packs', packs)))
$$;
create function pg_temp.nos(food uuid) returns int[] language sql as $$
  select coalesce(array_agg(pack_no order by pack_no), '{}') from public.stock_levels where food_id = food and pack_no is not null
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.pollo', public.save_food(pg_temp.t('hid'), jsonb_build_object('name', 'Pollo', 'category', 'protein',
  'kcal_100g', 110, 'protein_100g', 23, 'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'butcher',
  'default_location', 'freezer', 'is_pantry_staple', false), '[]')::text, true);
select set_config('test.cerdo', public.save_food(pg_temp.t('hid'), jsonb_build_object('name', 'Cerdo', 'category', 'protein',
  'kcal_100g', 200, 'protein_100g', 20, 'carbs_100g', 0, 'fat_100g', 10, 'default_store', 'butcher',
  'default_location', 'freezer', 'is_pantry_staple', false), '[]')::text, true);

-- 1-3. Paquetes con etiqueta: un envase por elemento, numerados desde 1, con el resto sin etiqueta
select set_config('test.first', pg_temp.add(pg_temp.t('pollo'), 1000, jsonb_build_array(
  pg_temp.pack(300, '2026-12-22', 'lunch', 'en filetes'), pg_temp.pack(350.5, '2026-12-23', 'dinner'),
  pg_temp.pack(250, '2026-12-24', 'lunch', 'troceado')), '2026-12-21')::text, true);
select is(pg_temp.nos(pg_temp.t('pollo')), array[1, 2, 3], 'tres paquetes: números 1, 2 y 3');
select ok((select quantity = 300 and pack_meal_date = '2026-12-22' and pack_meal = 'lunch' and pack_cut = 'en filetes'
  and id = pg_temp.t('first') from public.stock_levels where pack_no = 1 and food_id = pg_temp.t('pollo')),
  'el primero lleva su peso, comida y corte y es el devuelto');
select ok((select count(*) = 1 and min(quantity) = 99.5 and bool_and(list_week = '2026-12-21')
  from public.stock_levels where food_id = pg_temp.t('pollo') and pack_no is null),
  'lo que no cubren los paquetes va en un envase más sin número (1000 − 900,5)');
select ok((select bool_and(pack_leftover) from public.stock_levels
  where food_id = pg_temp.t('pollo') and pack_no is null),
  'ese resto va marcado como resto de un reparto ya guardado (issue 304): no se vuelve a proponer');
select ok((select bool_and(not pack_leftover) from public.stock_levels
  where food_id = pg_temp.t('pollo') and pack_no is not null),
  'los paquetes numerados no llevan la marca de resto');

-- 4-5. Numeración con huecos que se reutilizan (y otro alimento comparte la serie del hogar)
select public.undo_purchase(pg_temp.t('hid'), (select id from public.stock_levels where pack_no = 2));
select set_config('test.cerdo1', pg_temp.add(pg_temp.t('cerdo'), 400, jsonb_build_array(
  pg_temp.pack(200, '2026-12-25', 'lunch'), pg_temp.pack(200, '2026-12-26', 'lunch'))::jsonb)::text, true);
select is(pg_temp.nos(pg_temp.t('cerdo')), array[2, 4], 'el hueco 2 se reutiliza y sigue el 4 (1 y 3 ocupados por el pollo)');
select ok((select pack_cut is null from public.stock_levels where pack_no = 4), 'sin corte: pack_cut nulo');

-- 6. Un envase vaciado libera su número
select public.undo_purchase(pg_temp.t('hid'), (select id from public.stock_levels where pack_no = 1));
select pg_temp.add(pg_temp.t('cerdo'), 100, jsonb_build_array(pg_temp.pack(100, '2026-12-27', 'dinner')));
select is(pg_temp.nos(pg_temp.t('cerdo')), array[1, 2, 4], 'el número 1 vuelve a estar libre al salir del stock y se reutiliza');

-- 7-13. Validaciones
select throws_ok(format($$ select pg_temp.add(%L, 100, '[]'::jsonb) $$, pg_temp.t('pollo')), 'P0001', 'invalid_stock', 'packs vacío');
select throws_ok(format($$ select pg_temp.add(%L, 100, jsonb_build_array(pg_temp.pack(0, '2026-12-22', 'lunch'))) $$, pg_temp.t('pollo')),
  'P0001', 'invalid_stock', 'grams 0');
select throws_ok(format($$ select pg_temp.add(%L, 100, jsonb_build_array(pg_temp.pack(60, '2026-12-22', 'lunch'), pg_temp.pack(60, '2026-12-23', 'lunch'))) $$,
  pg_temp.t('pollo')), 'P0001', 'invalid_stock', 'la suma supera la cantidad');
select throws_ok(format($$ select pg_temp.add(%L, 100, jsonb_build_array(pg_temp.pack(60, '2026-12-22', 'brunch'))) $$, pg_temp.t('pollo')),
  'P0001', 'invalid_stock', 'comida inválida');
select throws_ok(format($$ select pg_temp.add(%L, 100, jsonb_build_array(pg_temp.pack(60, '2026-12-22', 'lunch', repeat('x', 41)))) $$,
  pg_temp.t('pollo')), 'P0001', 'invalid_stock', 'corte de más de 40 caracteres');
select throws_ok(format($$ select pg_temp.add(%L, 3000, (select jsonb_agg(pg_temp.pack(10, '2026-12-22', 'lunch')) from generate_series(1, 51))) $$,
  pg_temp.t('pollo')), 'P0001', 'invalid_stock', 'más de 50 paquetes');
select throws_ok(format($$ select public.add_stock(%L, jsonb_build_object('food_id', %L, 'quantity', 100, 'location', 'freezer',
  'kind', 'entry', 'opened', true, 'packs', jsonb_build_array(pg_temp.pack(50, '2026-12-22', 'lunch')))) $$,
  pg_temp.t('hid'), pg_temp.t('pollo')), 'P0001', 'invalid_stock', 'un abierto no se reparte en paquetes');

-- 14-15. Sin packs: igual que antes (un envase, sin número)
select set_config('test.suelto', public.add_stock(pg_temp.t('hid'), jsonb_build_object('food_id', pg_temp.t('cerdo'),
  'quantity', 500, 'location', 'freezer', 'kind', 'entry'))::text, true);
select ok((select quantity = 500 and pack_no is null and pack_meal is null from public.stock_levels where id = pg_temp.t('suelto')),
  'sin packs: un envase sin etiqueta');
select is(pg_temp.nos(pg_temp.t('cerdo')), array[1, 2, 4], 'sin packs no cambia la numeración');

-- 17-23. Paquetes sin comida (v4): meal_date y meal nulos a la vez, con etiqueta de hasta 24 caracteres
select pg_temp.add(pg_temp.t('pollo'), 300, jsonb_build_array(pg_temp.pack(120, null, null, 'Para el niño'), pg_temp.pack(100, '2026-12-28', 'lunch')));
select ok((select pack_meal_date is null and pack_meal is null and pack_cut = 'Para el niño' and quantity = 120 and pack_no is not null
  from public.stock_levels where pack_cut = 'Para el niño'), 'sin comida: peso, etiqueta y número, sin fecha ni comida');
select ok((select pack_meal = 'lunch' from public.stock_levels where pack_meal_date = '2026-12-28'), 'en la misma tanda, el de comida sigue igual');
select throws_ok(format($$ select pg_temp.add(%L, 100, jsonb_build_array(pg_temp.pack(50, null, null))) $$, pg_temp.t('pollo')),
  'P0001', 'invalid_stock', 'sin comida y sin etiqueta');
select throws_ok(format($$ select pg_temp.add(%L, 100, jsonb_build_array(pg_temp.pack(50, null, null, repeat('x', 25)))) $$, pg_temp.t('pollo')),
  'P0001', 'invalid_stock', 'sin comida: etiqueta de más de 24 caracteres');
select throws_ok(format($$ select pg_temp.add(%L, 100, jsonb_build_array(pg_temp.pack(50, '2026-12-22', null, 'x'))) $$, pg_temp.t('pollo')),
  'P0001', 'invalid_stock', 'fecha sin comida');
select throws_ok(format($$ select pg_temp.add(%L, 100, jsonb_build_array(pg_temp.pack(50, null, 'lunch', 'x'))) $$, pg_temp.t('pollo')),
  'P0001', 'invalid_stock', 'comida sin fecha');
select throws_ok(format($$ select pg_temp.add(%L, 100, jsonb_build_array(pg_temp.pack(0, null, null, 'x'))) $$, pg_temp.t('pollo')),
  'P0001', 'invalid_stock', 'sin comida: sigue exigiendo gramos > 0');

-- 24. Casa ajena
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok(format($$ select pg_temp.add(%L, 100, jsonb_build_array(pg_temp.pack(50, '2026-12-22', 'lunch'))) $$, pg_temp.t('pollo')),
  'P0001', 'not_member', 'un no miembro: not_member');

select * from finish();
rollback;
