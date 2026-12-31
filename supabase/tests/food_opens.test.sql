begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'admin@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.food(n text, extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'carb', 'kcal_100g', 80, 'protein_100g', 2,
    'carbs_100g', 17, 'fat_100g', 0, 'default_store', 'mercadona', 'default_location', 'pantry',
    'is_pantry_staple', false) || extra;
$$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.opened(item uuid) returns date language sql as $$
  select opened_on from public.stock_items where id = item
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'usuario 1')::text, true);

-- Una malla sin marca cuenta como envase (como antes); marcada, no.
select set_config('test.patata', public.save_food(pg_temp.t('hid'), pg_temp.food('Patata baby', '{"purchase_unit":"Malla"}'),
  '[{"name":"Malla","grams":1000}]')::text, true);
select set_config('test.item', public.add_stock(pg_temp.t('hid'),
  format('{"food_id":"%s","quantity":1000,"location":"pantry","kind":"entry"}', pg_temp.t('patata'))::jsonb)::text, true);
select public.use_food_stock(pg_temp.t('hid'), pg_temp.t('patata'), 200);
select is(pg_temp.opened(pg_temp.t('item')), current_date, 'sin marca, la malla queda abierta');

select public.save_food(pg_temp.t('hid'),
  pg_temp.food('Patata baby', '{"purchase_unit":"Malla","opens":false,"open_days":3}')
    || jsonb_build_object('id', pg_temp.t('patata')),
  (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'grams', grams))
   from public.food_units where food_id = pg_temp.t('patata')));
select is((select opens from public.foods where id = pg_temp.t('patata')), false, 'save_food guarda la marca');
select is((select open_days from public.foods where id = pg_temp.t('patata')), null, 'lo que no se abre no tiene días de abierto');
select is(pg_temp.opened(pg_temp.t('item')), null, 'al marcarlo se cierra lo que estaba abierto');
select public.use_food_stock(pg_temp.t('hid'), pg_temp.t('patata'), 200);
select is(pg_temp.opened(pg_temp.t('item')), null, 'gastar ya no lo marca abierto');
select public.open_stock(pg_temp.t('hid'), pg_temp.t('item'));
select is(pg_temp.opened(pg_temp.t('item')), null, 'ni abrirlo');

-- Sin la clave no se toca; vacía vuelve a deducirse.
select public.save_food(pg_temp.t('hid'),
  pg_temp.food('Patata baby') || jsonb_build_object('id', pg_temp.t('patata')), '[]');
select is((select opens from public.foods where id = pg_temp.t('patata')), false, 'sin la clave se conserva');

-- El caso contrario: por piezas pero envase.
select set_config('test.pieza', public.save_food(pg_temp.t('hid'), pg_temp.food('Bote', '{"purchase_unit":"Ud","opens":true}'),
  '[{"name":"Ud","grams":500}]')::text, true);
select set_config('test.bote', public.add_stock(pg_temp.t('hid'),
  format('{"food_id":"%s","quantity":500,"location":"pantry","kind":"entry"}', pg_temp.t('pieza'))::jsonb)::text, true);
select public.use_food_stock(pg_temp.t('hid'), pg_temp.t('pieza'), 100);
select is(pg_temp.opened(pg_temp.t('bote')), current_date, 'marcado como envase, sí queda abierto');
select is((select opens from public.foods where id = pg_temp.t('pieza')), true, 'al crear se guarda la marca');

select * from finish();
rollback;
