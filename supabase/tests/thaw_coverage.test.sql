-- Descongelar por cantidades (20261219120000_thaw_coverage.sql): el aviso de la víspera (2026-11-16 a las 21:00).
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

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

create function pg_temp.fish(n text) returns uuid language sql as $$
  select public.save_food(pg_temp.t('hid'), pg_temp.food(n), '[]')
$$;
select set_config('test.corta', pg_temp.fish('Nevera corta')::text, true);
select set_config('test.cubre', pg_temp.fish('Nevera cubre')::text, true);
select set_config('test.hoy', pg_temp.fish('Gastada hoy')::text, true);
select set_config('test.sin', pg_temp.fish('Sin gramos')::text, true);
select set_config('test.resto', pg_temp.fish('Solo un resto')::text, true);
select set_config('test.decima', pg_temp.fish('Una decima')::text, true);
select pg_temp.add(pg_temp.t('hid'), pg_temp.t(k), q, loc)
from (values ('corta', 50, 'fridge'), ('corta', 500, 'freezer'), ('cubre', 300, 'fridge'), ('cubre', 500, 'freezer'),
  ('hoy', 150, 'fridge'), ('hoy', 500, 'freezer'), ('sin', 10, 'fridge'), ('sin', 500, 'freezer'),
  ('resto', 2, 'freezer'), ('decima', 20, 'freezer')) as v(k, q, loc);
reset role;
insert into public.dishes (id, household_id, name)
values ('dddddddd-0000-0000-0000-000000000001', pg_temp.t('hid'), 'Lentejas');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select public.add_stock(pg_temp.t('hid'), jsonb_build_object('dish_id', 'dddddddd-0000-0000-0000-000000000001',
  'quantity', q, 'location', loc, 'kind', 'cooked'))
from (values (1, 'fridge'), (4, 'freezer')) as v(q, loc);
reset role;
insert into public.push_subscriptions (household_id, user_id, endpoint, p256dh, auth)
values (pg_temp.t('hid'), '11111111-1111-1111-1111-111111111111', 'https://push.test/admin', repeat('p', 40), repeat('a', 20));
delete from public.meal_needs where household_id = pg_temp.t('hid');
insert into public.meal_needs (household_id, need_date, meal, food_ids, dish_ids, diner_ids, food_grams)
values
  -- Hoy sin apuntar: gasta de la nevera antes que lo de mañana.
  (pg_temp.t('hid'), '2026-11-16', 'dinner', array[pg_temp.t('hoy')], '{}',
    array['11111111-1111-1111-1111-111111111111'::uuid], jsonb_build_object(pg_temp.t('hoy')::text, 100)),
  (pg_temp.t('hid'), '2026-11-17', 'lunch',
    array[pg_temp.t('corta'), pg_temp.t('cubre'), pg_temp.t('hoy'), pg_temp.t('sin'), pg_temp.t('resto'), pg_temp.t('decima')],
    array['dddddddd-0000-0000-0000-000000000001'::uuid],
    array['11111111-1111-1111-1111-111111111111'::uuid, '22222222-2222-2222-2222-222222222222'::uuid],
    jsonb_build_object(pg_temp.t('corta')::text, 200, pg_temp.t('cubre')::text, 300, pg_temp.t('hoy')::text, 100,
      pg_temp.t('resto')::text, 200, pg_temp.t('decima')::text, 200)),
  (pg_temp.t('hid'), '2026-11-17', 'dinner', array[pg_temp.t('corta')], '{}',
    array['11111111-1111-1111-1111-111111111111'::uuid], jsonb_build_object(pg_temp.t('corta')::text, 100));
select pg_temp.as_service();
select set_config('test.res', public.claim_due_notifications(('2026-11-16 21:00'::timestamp) at time zone 'Europe/Madrid')::text, true);
reset role;

create function pg_temp.thawed() returns setof jsonb language sql as $$
  select i from jsonb_array_elements(current_setting('test.res')::jsonb) n, jsonb_array_elements(n->'items') i
  where n->>'kind' = 'thaw'
$$;

select is((select array_agg(i->>'name' order by i->>'name') from pg_temp.thawed() i),
  array['Gastada hoy', 'Lentejas', 'Nevera corta', 'Una decima'],
  'avisa de lo que la nevera no cubre; no de lo cubierto ni de lo sin gramos con algo fuera ni de un resto de menos del 10 %');
select is((select (i->>'grams')::numeric from pg_temp.thawed() i where i->>'name' = 'Nevera corta'), 250::numeric,
  'suma las dos comidas del día y pide solo lo que falta');
select is((select i->>'meal' from pg_temp.thawed() i where i->>'name' = 'Nevera corta'), 'lunch',
  'un solo aviso, en la primera comida');
select is((select (i->>'grams')::numeric from pg_temp.thawed() i where i->>'name' = 'Gastada hoy'), 50::numeric,
  'descuenta lo de hoy sin apuntar');
select is((select (i->>'quantity')::numeric from pg_temp.thawed() i where i->>'name' = 'Lentejas'), 4::numeric,
  'un plato con menos raciones fuera que comensales avisa');
select ok(not has_function_privilege('authenticated', 'private.covered_outside_freezer(numeric, numeric, numeric)', 'execute'),
  'private.covered_outside_freezer: authenticated no');

select * from finish();
rollback;
