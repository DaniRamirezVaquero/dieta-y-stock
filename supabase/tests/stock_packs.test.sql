begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.as_service() returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true),
         set_config('role', 'service_role', true);
$$;
create function pg_temp.food(n text, extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110, 'protein_100g', 23,
    'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'butcher', 'default_location', 'fridge',
    'is_pantry_staple', false) || extra;
$$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.qty(item uuid) returns numeric language sql as $$
  select coalesce((select quantity from public.stock_levels where id = item), 0)
$$;
create function pg_temp.add(hid uuid, food uuid, q numeric, loc text, kind text default 'entry', week text default null)
returns uuid language sql as $$
  select public.add_stock(hid, jsonb_strip_nulls(jsonb_build_object('food_id', food, 'quantity', q, 'location', loc,
    'kind', kind, 'list_week', week)))
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);

create function pg_temp.n(food uuid) returns bigint language sql as $$
  select count(*) from public.stock_items where food_id = food
$$;
create function pg_temp.qtys(food uuid) returns numeric[] language sql as $$
  select coalesce(array_agg(l.quantity order by l.quantity desc), '{}') from public.stock_levels l where l.food_id = food
$$;
create function pg_temp.congelado(n text, extra jsonb default '{}') returns uuid language sql as $$
  select public.save_food(pg_temp.t('hid'), pg_temp.food(n, '{"default_location": "freezer", "purchase_unit": "Paquete"}'::jsonb || extra),
    '[{"name": "Paquete", "grams": 360}]')
$$;

-- 1-3. add_stock reparte en paquetes al entrar cerrado al congelador
select set_config('test.g1', pg_temp.congelado('Gambas 1')::text, true);
select set_config('test.first', pg_temp.add(pg_temp.t('hid'), pg_temp.t('g1'), 1080, 'freezer', 'purchase', '2026-11-16')::text, true);
select is(pg_temp.qtys(pg_temp.t('g1')), array[360, 360, 360]::numeric[], '1080 g con paquete de 360: tres envases');
select ok((select count(*) = 3 and bool_and(list_week = '2026-11-16') from public.stock_items where food_id = pg_temp.t('g1'))
  and exists (select 1 from public.stock_items where id = pg_temp.t('first')), 'todos con la list_week y devuelve el primero');
select set_config('test.g2', pg_temp.congelado('Gambas 2')::text, true);
select pg_temp.add(pg_temp.t('hid'), pg_temp.t('g2'), 1000, 'freezer');
select is(pg_temp.qtys(pg_temp.t('g2')), array[360, 360, 280]::numeric[], '1000 g: 2 × 360 + 280');

-- 4-5. Redondeo, otro sitio y abierto
select set_config('test.g3', pg_temp.congelado('Gambas 3')::text, true);
select pg_temp.add(pg_temp.t('hid'), pg_temp.t('g3'), 1079.8, 'freezer');
select is(pg_temp.qtys(pg_temp.t('g3')), array[360, 360, 359.8]::numeric[], '1079,8 g: tres envases, el último con lo que sobra');
select set_config('test.g4', pg_temp.congelado('Gambas 4')::text, true);
select pg_temp.add(pg_temp.t('hid'), pg_temp.t('g4'), 1080, 'fridge');
select is(pg_temp.n(pg_temp.t('g4')), 1::bigint, 'a la nevera: un envase');
select set_config('test.g5', pg_temp.congelado('Gambas 5')::text, true);
select public.add_stock(pg_temp.t('hid'), jsonb_build_object('food_id', pg_temp.t('g5'), 'quantity', 1080,
  'location', 'freezer', 'kind', 'entry', 'opened', true));
select is(pg_temp.n(pg_temp.t('g5')), 1::bigint, 'abierto al congelador: un envase');

-- 6-7. pack_grams
select set_config('test.g6', pg_temp.congelado('Gambas 6')::text, true);
select public.add_stock(pg_temp.t('hid'), jsonb_build_object('food_id', pg_temp.t('g6'), 'quantity', 1080,
  'location', 'freezer', 'kind', 'entry', 'pack_grams', null));
select is(pg_temp.n(pg_temp.t('g6')), 1::bigint, 'pack_grams null: no se parte');
select set_config('test.g7', pg_temp.congelado('Gambas 7')::text, true);
select public.add_stock(pg_temp.t('hid'), jsonb_build_object('food_id', pg_temp.t('g7'), 'quantity', 1000,
  'location', 'freezer', 'kind', 'entry', 'pack_grams', 500));
select is(pg_temp.qtys(pg_temp.t('g7')), array[500, 500]::numeric[], 'pack_grams 500 con 1000 g: dos envases');

-- 8. Un solo paquete
select set_config('test.g8', pg_temp.congelado('Gambas 8')::text, true);
select pg_temp.add(pg_temp.t('hid'), pg_temp.t('g8'), 360, 'freezer');
select is(pg_temp.n(pg_temp.t('g8')), 1::bigint, 'un solo paquete: un envase');

-- 9. Sin paquete conocido
select set_config('test.sinpaq', public.save_food(pg_temp.t('hid'), pg_temp.food('Merluza', '{"default_location": "freezer"}'), '[]')::text, true);
select pg_temp.add(pg_temp.t('hid'), pg_temp.t('sinpaq'), 1080, 'freezer');
select is(pg_temp.n(pg_temp.t('sinpaq')), 1::bigint, 'sin paquete conocido: un envase');

-- 10. undo_purchase de cada envase
select set_config('test.g9', pg_temp.congelado('Gambas 9')::text, true);
select pg_temp.add(pg_temp.t('hid'), pg_temp.t('g9'), 1080, 'freezer', 'purchase', '2026-11-16');
select lives_ok(format($$ select public.undo_purchase(%L, id) from public.stock_items where food_id = %L $$,
  pg_temp.t('hid'), pg_temp.t('g9')), 'deshacer la compra envase a envase');
select is(pg_temp.n(pg_temp.t('g9')), 0::bigint, 'se borran los tres');

-- 12-13. import_receipt
select set_config('test.g10', pg_temp.congelado('Gambas 10')::text, true);
select public.import_receipt(pg_temp.t('hid'), jsonb_build_object('code', 'T1', 'purchased_on', '2026-11-16',
  'list_week', '2026-11-16', 'lines', jsonb_build_array(
    jsonb_build_object('alias', 'GAMBAS', 'action', 'stock', 'food_id', pg_temp.t('g10'), 'quantity', 1080, 'unit_grams', 360))));
select is(pg_temp.qtys(pg_temp.t('g10')), array[360, 360, 360]::numeric[], 'ticket con línea de 360 g: tres envases');
select set_config('test.g11', pg_temp.congelado('Gambas 11')::text, true);
select public.import_receipt(pg_temp.t('hid'), jsonb_build_object('code', 'T2', 'purchased_on', '2026-11-16',
  'list_week', '2026-11-16', 'lines', jsonb_build_array(
    jsonb_build_object('alias', 'GAMBAS AL PESO', 'action', 'stock', 'food_id', pg_temp.t('g11'), 'quantity', 1080))));
select is(pg_temp.n(pg_temp.t('g11')), 1::bigint, 'línea al peso (sin unit_grams): un envase');

-- 14. pack_grams inválido
select throws_ok(format($$ select public.add_stock(%L, jsonb_build_object('food_id', %L, 'quantity', 100,
  'location', 'freezer', 'kind', 'entry', 'pack_grams', 0)) $$, pg_temp.t('hid'), pg_temp.t('g1')),
  'P0001', 'invalid_stock', 'pack_grams 0: invalid_stock');

-- 15-18. open_stock con opened_location: leche en brik de 1 L
reset role;
insert into public.mercadona_products (id, display_name, packaging, size_format, unit_size, search_name)
values ('90001', 'Leche entera', 'Brik', 'l', 1, 'leche entera brik');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.leche', public.save_food(pg_temp.t('hid'), pg_temp.food('Leche', jsonb_build_object(
  'category', 'other', 'default_location', 'pantry', 'mercadona_product_id', '90001', 'opened_location', 'fridge',
  'stock_mode', 'by_pack')), '[]')::text, true);
select set_config('test.leche_item', pg_temp.add(pg_temp.t('hid'), pg_temp.t('leche'), 7000, 'pantry')::text, true);
select set_config('test.abierta', public.open_stock(pg_temp.t('hid'), pg_temp.t('leche_item'))::text, true);
select ok((select s.location = 'fridge' and s.opened_on is not null and pg_temp.qty(s.id) = 1000
  from public.stock_items s where s.id = pg_temp.t('abierta')), 'abrir un brik: envase nuevo abierto de 1000 en la nevera');
select ok((select location = 'pantry' and opened_on is null and quantity = 6000 from public.stock_levels where id = pg_temp.t('leche_item')),
  'quedan 6000 cerrados en la despensa');
select set_config('test.brik', pg_temp.add(pg_temp.t('hid'), pg_temp.t('leche'), 1000, 'pantry')::text, true);
select public.open_stock(pg_temp.t('hid'), pg_temp.t('brik'));
select ok((select location = 'fridge' and opened_on is not null from public.stock_items where id = pg_temp.t('brik'))
  and (select count(*) = 1 and min(delta) = 0 from public.stock_movements where item_id = pg_temp.t('brik') and kind = 'move'),
  'un brik suelto: el mismo envase abierto en la nevera, con un move de 0');

-- 19-20. Sin opened_location, o igual a donde está
select set_config('test.zumo', public.save_food(pg_temp.t('hid'), pg_temp.food('Zumo', '{"default_location": "pantry"}'), '[]')::text, true);
select set_config('test.zumo_item', pg_temp.add(pg_temp.t('hid'), pg_temp.t('zumo'), 1000, 'pantry')::text, true);
select public.open_stock(pg_temp.t('hid'), pg_temp.t('zumo_item'));
select ok((select location = 'pantry' and opened_on is not null from public.stock_items where id = pg_temp.t('zumo_item')),
  'opened_location null: se queda donde estaba');
select set_config('test.zumo2', public.save_food(pg_temp.t('hid'), pg_temp.food('Zumo 2',
  '{"default_location": "pantry", "opened_location": "pantry"}'), '[]')::text, true);
select set_config('test.zumo2_item', pg_temp.add(pg_temp.t('hid'), pg_temp.t('zumo2'), 1000, 'pantry')::text, true);
select public.open_stock(pg_temp.t('hid'), pg_temp.t('zumo2_item'));
select is((select count(*) from public.stock_movements where item_id = pg_temp.t('zumo2_item') and kind = 'move'), 0::bigint,
  'opened_location igual a donde está: sin move');

-- 21. Casa ajena
select throws_ok(format($$ select public.add_stock(%L, jsonb_build_object('food_id', %L, 'quantity', 100,
  'location', 'freezer', 'kind', 'entry')) $$, '00000000-0000-0000-0000-000000000000', pg_temp.t('g1')),
  'P0001', 'not_member', 'add_stock de una casa ajena: not_member');

-- 22-28. #266: el tamaño de envase solo viene del producto de Mercadona vinculado (el brik de 1 L de arriba):
-- sin unidad de compra ni unidad suelta, private.consume_food no conoce el envase (pack nulo) y no descuenta
-- unidades enteras del lote, pero private.open_stock_item sí lo conoce por private.food_pack y separa un solo
-- envase de 1000. Al consumir 1500 de un lote cerrado de 2000, todo el consumo cae sobre ese envase abierto y lo
-- deja en negativo; el total de movimientos cuadra, pero stock_levels (quantity > 0) esconde el envase negativo
-- y enseña 1000. Estas aserciones fijan el comportamiento real de hoy, no el deseado: el arreglo (unificar el
-- cálculo como en use_stock_item) es la #295, y allí se voltean. Por eso se suma de stock_movements y no de
-- stock_levels, que no deja ver el negativo.
create function pg_temp.real_qtys(food uuid) returns numeric[] language sql as $$
  select coalesce(array_agg(q order by q desc), '{}') from (
    select sum(m.delta) as q from public.stock_items s
    join public.stock_movements m on m.household_id = s.household_id and m.item_id = s.id
    where s.food_id = food group by s.id
  ) t
$$;
select set_config('test.leche_pesada', public.save_food(pg_temp.t('hid'), pg_temp.food('Leche pesada', jsonb_build_object(
  'category', 'other', 'default_location', 'pantry', 'mercadona_product_id', '90001',
  'stock_mode', 'weighed')), '[]')::text, true);
select pg_temp.add(pg_temp.t('hid'), pg_temp.t('leche_pesada'), 2000, 'pantry');
select is(public.use_food_stock(pg_temp.t('hid'), pg_temp.t('leche_pesada'), 1500), 1500::numeric,
  'consumir 1500 del lote de 2000: sale todo lo pedido');
select is(pg_temp.real_qtys(pg_temp.t('leche_pesada')), array[1000, -500]::numeric[],
  'hoy (#295): quedan 1000 cerrados y el envase abierto en -500');
select is((select sum(m.delta) from public.stock_items s
  join public.stock_movements m on m.household_id = s.household_id and m.item_id = s.id
  where s.food_id = pg_temp.t('leche_pesada') and s.opened_on is not null), -500::numeric,
  'hoy (#295): el envase abierto queda en negativo');
select is((select sum(m.delta) from public.stock_items s
  join public.stock_movements m on m.household_id = s.household_id and m.item_id = s.id
  where s.food_id = pg_temp.t('leche_pesada')), 500::numeric,
  'el total de movimientos sí cuadra: quedan 500');
select is(pg_temp.qtys(pg_temp.t('leche_pesada')), array[1000]::numeric[],
  'hoy (#295): stock_levels esconde el negativo y enseña 1000');

-- El mismo caso por use_stock_item, que ya calcula la unidad como open_stock_item: no hay negativo.
select set_config('test.leche_pesada_2', public.save_food(pg_temp.t('hid'), pg_temp.food('Leche pesada 2', jsonb_build_object(
  'category', 'other', 'default_location', 'pantry', 'mercadona_product_id', '90001',
  'stock_mode', 'weighed')), '[]')::text, true);
select set_config('test.lote_2', pg_temp.add(pg_temp.t('hid'), pg_temp.t('leche_pesada_2'), 2000, 'pantry')::text, true);
select is(public.use_stock_item(pg_temp.t('hid'), pg_temp.t('lote_2'), 1500), 1500::numeric,
  'use_stock_item: sale todo lo pedido');
select is(pg_temp.real_qtys(pg_temp.t('leche_pesada_2')), array[500]::numeric[],
  'use_stock_item: un envase entero sin abrir y el otro abierto con 500');

select * from finish();
rollback;
