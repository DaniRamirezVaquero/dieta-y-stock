begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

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
create function pg_temp.add(hid uuid, food uuid, q numeric, loc text) returns uuid language sql as $$
  select public.add_stock(hid, format('{"food_id":"%s","quantity":%s,"location":"%s","kind":"entry"}', food, q, loc)::jsonb)
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select set_config('test.food_c', public.save_food(pg_temp.t('hid_c'), pg_temp.food('Pollo C'), '[]')::text, true);
select pg_temp.login('11111111-1111-1111-1111-111111111111');

-- Lo suelto que no caduca no tiene envase: nunca queda abierto.
select set_config('test.patata', public.save_food(pg_temp.t('hid'), pg_temp.food('Patata', '{"purchase_step_g":"500"}'), '[]')::text, true);
select set_config('test.boniato', public.save_food(pg_temp.t('hid'), pg_temp.food('Boniato', '{"purchase_unit":"Ud"}'),
  '[{"name":"Ud","grams":250}]')::text, true);
select set_config('test.carne', public.save_food(pg_temp.t('hid'), pg_temp.food('Carne', '{"purchase_step_g":"100","open_days":2}'), '[]')::text, true);
select set_config('test.patata_item', pg_temp.add(pg_temp.t('hid'), pg_temp.t('patata'), 1500, 'pantry')::text, true);
select set_config('test.boniato_item', pg_temp.add(pg_temp.t('hid'), pg_temp.t('boniato'), 1000, 'pantry')::text, true);
select set_config('test.carne_item', pg_temp.add(pg_temp.t('hid'), pg_temp.t('carne'), 500, 'fridge')::text, true);

select public.use_food_stock(pg_temp.t('hid'), pg_temp.t('patata'), 300);
select is((select opened_on from public.stock_items where id = pg_temp.t('patata_item')), null, 'gastar al peso no deja abierto');
select is(pg_temp.qty(pg_temp.t('patata_item')), 1200.00::numeric, 'sale del mismo lote');
select public.use_food_stock(pg_temp.t('hid'), pg_temp.t('boniato'), 100);
select is((select count(*)::int from public.stock_items where food_id = pg_temp.t('boniato')), 1, 'por piezas no se separa ninguna');
select is(public.open_stock(pg_temp.t('hid'), pg_temp.t('boniato_item')), pg_temp.t('boniato_item'), 'abrirlo devuelve el mismo lote');
select is((select opened_on from public.stock_items where id = pg_temp.t('boniato_item')), null, 'y sigue sin abrir');
select public.use_food_stock(pg_temp.t('hid'), pg_temp.t('carne'), 200);
select is((select opened_on from public.stock_items where id = pg_temp.t('carne_item')), current_date, 'lo que caduca sí queda abierto');
select is((select count(*)::int from public.stock_items where household_id = pg_temp.t('hid') and opened_on is not null), 1,
  'solo la carne está abierta');

select * from finish();
rollback;
