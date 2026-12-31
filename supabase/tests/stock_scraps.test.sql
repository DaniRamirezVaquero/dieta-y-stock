-- Issue 420: restos por revisar.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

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
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.food(n text, extra jsonb default '{}') returns uuid language sql as $$
  select public.save_food(pg_temp.t('hid'), jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110, 'protein_100g', 23,
    'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'butcher', 'default_location', 'fridge',
    'is_pantry_staple', false) || extra, '[]');
$$;
-- Todo el test corre en una transacción (un solo now()): los movimientos se escriben a mano con su fecha, y la salida de
-- una comida lleva su día.
create function pg_temp.item(food uuid, loc public.storage_location, q numeric) returns uuid language sql as $$
  with i as (insert into public.stock_items (household_id, food_id, location) values (pg_temp.t('hid'), food, loc) returning id),
       m as (insert into public.stock_movements (household_id, item_id, kind, delta, created_at)
             select pg_temp.t('hid'), id, 'entry', q, now() - interval '5 days' from i)
  select id from i;
$$;
create function pg_temp.mov(item uuid, k public.stock_movement_kind, d numeric, days int, m public.meal_type default null)
returns void language sql as $$
  insert into public.meal_confirmations (household_id, plan_date, meal)
  select pg_temp.t('hid'), current_date - days, m where m is not null
  on conflict do nothing;
  insert into public.stock_movements (household_id, item_id, kind, delta, created_at, plan_date, meal, from_location, to_location)
  values (pg_temp.t('hid'), item, k, d, now() - make_interval(days => days), case when m is null then null else current_date - days end, m,
    case when k = 'move' then 'freezer'::public.storage_location end, case when k = 'move' then 'fridge'::public.storage_location end);
$$;
create function pg_temp.scraps() returns uuid[] language sql as $$
  select coalesce(array_agg(item_id order by item_id), '{}') from public.stock_scraps(pg_temp.t('hid'))
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Demo')::text, true);
select set_config('test.pollo', pg_temp.food('Pollo')::text, true);
select set_config('test.calamar', pg_temp.food('Calamar')::text, true);
select set_config('test.leche', pg_temp.food('Leche', '{"stock_mode": "by_pack"}')::text, true);

select pg_temp.as_service();
select set_config('test.a', pg_temp.item(pg_temp.t('pollo'), 'fridge', 420)::text, true);
select pg_temp.mov(pg_temp.t('a'), 'consume', -220, 3, 'lunch');
select pg_temp.mov(pg_temp.t('a'), 'consume', -180, 3, 'lunch');
select set_config('test.b', pg_temp.item(pg_temp.t('calamar'), 'freezer', 300)::text, true);
select pg_temp.mov(pg_temp.t('b'), 'move', -240, 2);
select set_config('test.c', pg_temp.item(pg_temp.t('leche'), 'fridge', 1000)::text, true);
select pg_temp.mov(pg_temp.t('c'), 'consume', -990, 2);

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is(pg_temp.scraps(), (select array_agg(x order by x) from unnest(array[pg_temp.t('a'), pg_temp.t('b')]) x),
  'salen el resto de una comida y el de sacar una parte; lo que va por envases no');
select is((select taken from public.stock_scraps(pg_temp.t('hid')) where item_id = pg_temp.t('a')), 400::numeric,
  'cuenta la comida entera, no la parte de una persona');
select is((select taken from public.stock_scraps(pg_temp.t('hid')) where item_id = pg_temp.t('b')), 240::numeric, 'lo que se sacó');

select lives_ok($$ select public.keep_stock_scraps(pg_temp.t('hid'), array[pg_temp.t('a')]) $$, '«Sigue ahí»');
select is(pg_temp.scraps(), array[pg_temp.t('b')], 'deja de preguntarse');

select pg_temp.as_service();
select pg_temp.mov(pg_temp.t('a'), 'consume', -5, 1, 'dinner');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is(pg_temp.scraps(), array[pg_temp.t('b')], 'quedan 15 g tras gastar 5: no es un resto de esa comida');
select pg_temp.as_service();
select pg_temp.mov(pg_temp.t('a'), 'consume', -13, 0, 'lunch');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select ok(pg_temp.t('a') = any (pg_temp.scraps()), 'si cambia la cantidad se vuelve a preguntar');

select pg_temp.as_service();
select pg_temp.mov(pg_temp.t('b'), 'adjust', -10, 1);
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select ok(pg_temp.t('b') <> all (pg_temp.scraps()), 'ajustado a mano: alguien lo ha mirado');

select throws_ok($$ select public.keep_stock_scraps(pg_temp.t('hid'), '{}') $$, 'invalid_stock');

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is(pg_temp.scraps(), '{}'::uuid[], 'otra casa no ve nada');
select throws_ok($$ select public.keep_stock_scraps(pg_temp.t('hid'), array[pg_temp.t('b')]) $$, 'not_member');

select pg_temp.as_service();
select is((select scrap_kept from public.stock_items where id = pg_temp.t('a')), 20::numeric, 'guarda la cantidad de entonces');
select is((select scrap_kept from public.stock_items where id = pg_temp.t('b')), null, 'el intruso no ha marcado nada');

select * from finish();
rollback;
