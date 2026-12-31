-- #313: lo que sale del congelador queda marcado como descongelado.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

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
  -- pack_grams null: un solo envase (la fase 35b parte B reparte en paquetes lo que entra cerrado al congelador).
  select public.add_stock(hid, jsonb_strip_nulls(jsonb_build_object('food_id', food, 'quantity', q, 'location', loc,
    'kind', kind, 'list_week', week)) || '{"pack_grams": null}'::jsonb)
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select pg_temp.login('11111111-1111-1111-1111-111111111111');
create function pg_temp.thawed(item uuid) returns date language sql as $$
  select thawed_on from public.stock_levels where id = item
$$;
select set_config('test.pollo', public.save_food(pg_temp.t('hid'), pg_temp.food('Pollo'), '[]')::text, true);
select set_config('test.pan', public.save_food(pg_temp.t('hid'), pg_temp.food('Pan', '{"thaw_needed": false}'), '[]')::text, true);
select set_config('test.a', pg_temp.add(pg_temp.t('hid'), pg_temp.t('pollo'), 500, 'freezer')::text, true);
select set_config('test.b', pg_temp.add(pg_temp.t('hid'), pg_temp.t('pan'), 200, 'freezer')::text, true);

select set_config('test.part', public.move_stock_part(pg_temp.t('hid'), pg_temp.t('a'), 200, 'fridge')::text, true);
select is(pg_temp.thawed(pg_temp.t('part')), current_date, 'la parte que sale queda descongelada');
select is(pg_temp.thawed(pg_temp.t('a')), null, 'lo que sigue en el congelador no');

select set_config('test.rest', public.move_stock_part(pg_temp.t('hid'), pg_temp.t('part'), 50, 'pantry')::text, true);
select is(pg_temp.thawed(pg_temp.t('rest')), current_date, 'partir lo descongelado conserva la marca');

select public.move_stock(pg_temp.t('hid'), pg_temp.t('part'), 'freezer');
select is(pg_temp.thawed(pg_temp.t('part')), null, 'volver al congelador la quita');

select public.move_stock(pg_temp.t('hid'), pg_temp.t('b'), 'fridge');
select is(pg_temp.thawed(pg_temp.t('b')), null, 'lo que se usa sin descongelar no se marca');

select public.clear_stock_thawed(pg_temp.t('hid'), pg_temp.t('rest'));
select is(pg_temp.thawed(pg_temp.t('rest')), null, 'clear_stock_thawed quita la marca');

select set_config('test.c', pg_temp.add(pg_temp.t('hid'), pg_temp.t('pollo'), 100, 'fridge')::text, true);
select is(pg_temp.thawed(pg_temp.t('c')), null, 'lo que entra a la nevera no está descongelado');

select throws_ok(format('select public.clear_stock_thawed(%L, %L)', pg_temp.t('hid_c'), pg_temp.t('c')),
  'P0001', 'not_member', 'otra casa no');
select throws_ok(format('select public.clear_stock_thawed(%L, %L)', pg_temp.t('hid'), gen_random_uuid()),
  'P0001', 'not_found', 'envase inexistente');

select * from finish();
rollback;
