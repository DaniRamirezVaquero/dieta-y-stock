-- Bug 49 B: la unidad suelta dentro del envase (lata de un pack de 6) es lo que se abre, no el pack.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'admin@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.a() returns uuid language sql as $$ select '11111111-1111-1111-1111-111111111111'::uuid $$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.food(n text, extra jsonb default '{}') returns uuid language sql as $$
  select public.save_food(pg_temp.hid(), jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110,
    'protein_100g', 23, 'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'mercadona', 'default_location', 'pantry',
    'is_pantry_staple', false, 'stock_mode', 'weighed') || extra,
    '[{"name":"Pack","grams":1080},{"name":"Lata","grams":180}]');
$$;
create function pg_temp.stock(food uuid, grams numeric) returns uuid language sql as $$
  select public.add_stock(pg_temp.hid(), jsonb_build_object('food_id', food, 'quantity', grams,
    'location', 'pantry', 'kind', 'entry', 'opened', false));
$$;
create function pg_temp.qty(item uuid) returns numeric language sql as $$
  select coalesce(sum(m.delta), 0) from public.stock_movements m where m.item_id = item;
$$;
create function pg_temp.opened(food uuid) returns numeric language sql as $$
  select coalesce(sum(pg_temp.qty(s.id)), 0) from public.stock_items s where s.food_id = food and s.opened_on is not null;
$$;

select pg_temp.login(pg_temp.a());
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);

-- 1. Con unidad suelta: el alimento la guarda.
select set_config('test.atun', pg_temp.food('Atún', '{"purchase_unit":"Pack","open_unit":"Lata"}')::text, true);
select is((select fu.name from public.foods f join public.food_units fu on fu.id = f.open_unit_id where f.id = pg_temp.t('atun')),
  'Lata', 'la unidad suelta se guarda por nombre');

-- 2. Gastar una lata entera no deja nada abierto.
select set_config('test.atun_stock', pg_temp.stock(pg_temp.t('atun'), 1080)::text, true);
select public.use_food_stock(pg_temp.hid(), pg_temp.t('atun'), 180);
select is(pg_temp.opened(pg_temp.t('atun')), 0::numeric, 'una lata entera no abre el pack');
select is((select sum(pg_temp.qty(s.id)) from public.stock_items s where s.food_id = pg_temp.t('atun')), 900::numeric, 'quedan 5 latas');

-- 3. Media lata: queda abierta solo lo que sobra de esa lata.
select public.use_food_stock(pg_temp.hid(), pg_temp.t('atun'), 100);
select is(pg_temp.opened(pg_temp.t('atun')), 80::numeric, 'lo abierto es el resto de una lata, no el pack');
select is((select sum(pg_temp.qty(s.id)) from public.stock_items s where s.food_id = pg_temp.t('atun')), 800::numeric, 'el total baja 100 g');

-- 4. Sin unidad suelta se comporta como antes: el pack entero se abre.
select set_config('test.sin', pg_temp.food('Pechuga', '{"purchase_unit":"Pack"}')::text, true);
select pg_temp.stock(pg_temp.t('sin'), 1080);
select public.use_food_stock(pg_temp.hid(), pg_temp.t('sin'), 100);
select is(pg_temp.opened(pg_temp.t('sin')), 980::numeric, 'sin unidad suelta se abre el envase de compra');

-- 5. Una unidad suelta que no existe se rechaza.
select throws_ok(
  $$select pg_temp.food('Raro', '{"purchase_unit":"Pack","open_unit":"Nada"}')$$,
  null, null, 'la unidad suelta tiene que estar entre las unidades');

select * from finish();
rollback;
