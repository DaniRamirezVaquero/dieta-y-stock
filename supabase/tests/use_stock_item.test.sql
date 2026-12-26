-- «He usado» de un envase concreto (use_stock_item).
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.food(n text, extra jsonb default '{}') returns uuid language sql as $$
  select public.save_food(pg_temp.hid(), jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110,
    'protein_100g', 23, 'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'mercadona', 'default_location', 'pantry',
    'is_pantry_staple', false, 'stock_mode', 'weighed') || extra,
    '[{"name":"Pack","grams":1080},{"name":"Lata","grams":180},{"name":"Ud","grams":150}]');
$$;
create function pg_temp.stock(food uuid, grams numeric) returns uuid language sql as $$
  select public.add_stock(pg_temp.hid(), jsonb_build_object('food_id', food, 'quantity', grams,
    'location', 'pantry', 'kind', 'entry', 'opened', false));
$$;
create function pg_temp.qty(item uuid) returns numeric language sql as $$
  select coalesce(sum(m.delta), 0) from public.stock_movements m where m.item_id = item;
$$;
create function pg_temp.total(food uuid) returns numeric language sql as $$
  select coalesce(sum(pg_temp.qty(s.id)), 0) from public.stock_items s where s.food_id = food;
$$;
create function pg_temp.opened(food uuid) returns numeric language sql as $$
  select coalesce(sum(pg_temp.qty(s.id)), 0) from public.stock_items s where s.food_id = food and s.opened_on is not null;
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Demo A')::text, true);

-- Dos envases cerrados del mismo alimento: solo baja el elegido, y queda abierto.
select set_config('test.pollo', pg_temp.food('Pollo')::text, true);
select set_config('test.uno', pg_temp.stock(pg_temp.t('pollo'), 400)::text, true);
select set_config('test.dos', pg_temp.stock(pg_temp.t('pollo'), 500)::text, true);
select is(public.use_stock_item(pg_temp.hid(), pg_temp.t('dos'), 100), 100::numeric, 'devuelve lo usado');
select is(pg_temp.qty(pg_temp.t('dos')), 400::numeric, 'baja el envase elegido');
select is(pg_temp.qty(pg_temp.t('uno')), 400::numeric, 'el otro no se toca');
select ok((select opened_on is not null from public.stock_items where id = pg_temp.t('dos')), 'el cerrado usado a medias queda abierto');

-- Pedir más de lo que hay saca solo lo del envase.
select is(public.use_stock_item(pg_temp.hid(), pg_temp.t('uno'), 1000), 400::numeric, 'no pasa de lo que hay en ese envase');
select is(pg_temp.total(pg_temp.t('pollo')), 400::numeric, 'no sale de otro envase');
select is(public.use_stock_item(pg_temp.hid(), pg_temp.t('uno'), 10), 0::numeric, 'un envase vacío no da nada');

-- Lote con unidad suelta: las enteras salen sin abrir y del resto se abre una.
select set_config('test.atun', pg_temp.food('Atún', '{"purchase_unit":"Pack","open_unit":"Lata"}')::text, true);
select set_config('test.lote', pg_temp.stock(pg_temp.t('atun'), 1080)::text, true);
select is(public.use_stock_item(pg_temp.hid(), pg_temp.t('lote'), 280), 280::numeric, 'una lata entera y parte de otra');
select is(pg_temp.total(pg_temp.t('atun')), 800::numeric, 'el total baja lo usado');
select is(pg_temp.opened(pg_temp.t('atun')), 80::numeric, 'lo abierto es el resto de una lata');
select is(pg_temp.qty(pg_temp.t('lote')), 720::numeric, 'el lote sigue cerrado con sus latas');

-- Lo suelto no queda abierto.
select set_config('test.patata', pg_temp.food('Patata', '{"purchase_unit":"Ud"}')::text, true);
select set_config('test.saco', pg_temp.stock(pg_temp.t('patata'), 600)::text, true);
select public.use_stock_item(pg_temp.hid(), pg_temp.t('saco'), 100);
select is(pg_temp.opened(pg_temp.t('patata')), 0::numeric, 'lo suelto no queda abierto');
select is(pg_temp.total(pg_temp.t('patata')), 500::numeric, 'y baja lo usado');

-- Solo lo que va pesado.
select set_config('test.leche', pg_temp.food('Leche', '{"stock_mode":"by_pack"}')::text, true);
select set_config('test.brick', pg_temp.stock(pg_temp.t('leche'), 1000)::text, true);
select throws_ok(
  format('select public.use_stock_item(%L, %L, 10)', pg_temp.hid(), pg_temp.t('brick')),
  'P0001', 'invalid_stock', 'por envases no se usa al gramo');
select throws_ok(
  format('select public.use_stock_item(%L, %L, 0)', pg_temp.hid(), pg_temp.t('dos')),
  'P0001', 'invalid_stock', 'cero no vale');

-- Otra casa.
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select throws_ok(
  format('select public.use_stock_item(%L, %L, 10)', pg_temp.hid(), pg_temp.t('dos')),
  'P0001', 'not_member', 'quien no es de la casa no puede');
select set_config('test.hid_b', public.create_household('Casa B', 'Demo B')::text, true);
select throws_ok(
  format('select public.use_stock_item(%L, %L, 10)', current_setting('test.hid_b'), pg_temp.t('dos')),
  'P0001', 'not_found', 'un envase de otra casa no existe para la mía');

select * from finish();
rollback;
