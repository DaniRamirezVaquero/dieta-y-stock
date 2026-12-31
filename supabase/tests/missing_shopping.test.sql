begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.food(n text) returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110, 'protein_100g', 23,
    'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'butcher', 'default_location', 'fridge',
    'is_pantry_staple', false);
$$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.names(items jsonb) returns text[] language sql as $$
  select coalesce(array_agg(i->>'name' order by i->>'name'), '{}') from jsonb_array_elements(items) i;
$$;
-- Lo que falta el 16 para quien mira (admin por defecto; null = la casa).
create function pg_temp.missing(person uuid default '11111111-1111-1111-1111-111111111111') returns jsonb language sql as $$
  select public.missing_shopping(pg_temp.t('hid'), '2026-11-16', person);
$$;
create function pg_temp.need(d date, m public.meal_type, grams jsonb,
  diners uuid[] default array['11111111-1111-1111-1111-111111111111'::uuid]) returns void language sql as $$
  insert into public.meal_needs (household_id, need_date, meal, food_ids, dish_ids, diner_ids, food_grams)
  values (pg_temp.t('hid'), d, m, (select coalesce(array_agg(k::uuid), '{}') from jsonb_object_keys(grams) k),
    '{}', diners, grams);
$$;
create function pg_temp.g(k text, q numeric) returns jsonb language sql as $$
  select jsonb_build_object(pg_temp.t(k)::text, q)
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Usuario 1')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.t('hid')), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Usuario 2');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select public.create_household('Casa C', 'Intruso');

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.pechuga', public.save_food(pg_temp.t('hid'), pg_temp.food('Pechuga'), '[]')::text, true);
select set_config('test.salmon', public.save_food(pg_temp.t('hid'), pg_temp.food('Salmón'), '[]')::text, true);
select set_config('test.pechuga_item', public.add_stock(pg_temp.t('hid'),
  jsonb_build_object('food_id', pg_temp.t('pechuga'), 'quantity', 300, 'location', 'fridge', 'kind', 'entry'))::text, true);

-- Hoy almuerzo (500 g de pechuga, hay 300) y mañana cena (salmón sin stock): el mismo alcance que la notificación.
reset role;
delete from public.meal_needs;
select pg_temp.need('2026-11-16', 'lunch', pg_temp.g('pechuga', 500));
select pg_temp.need('2026-11-17', 'dinner', pg_temp.g('salmon', 400));
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is(pg_temp.names(pg_temp.missing()->'today'), array['Pechuga'], 'hoy: falta la pechuga del almuerzo');
select is(pg_temp.names(pg_temp.missing()->'tomorrow'), array['Salmón'], 'mañana: falta el salmón de la cena');
select ok((select (i->>'have_grams')::numeric = 300 and (i->>'need_grams')::numeric = 500
    from jsonb_array_elements(pg_temp.missing()->'today') i where i->>'name' = 'Pechuga'),
  'el detalle lleva lo que hay y lo que hace falta');

-- Al comprarlo (entra en stock) deja de faltar.
select public.set_stock_quantity(pg_temp.t('hid'), pg_temp.t('pechuga_item'), 500, 'adjust');
select is(pg_temp.names(pg_temp.missing()->'today'), '{}'::text[], 'con 500 g ya no falta para hoy');

-- Quien no come esas comidas no ve nada en «Mi día»; en «Casa» (person null) sí.
select is(pg_temp.names(pg_temp.missing('22222222-2222-2222-2222-222222222222')->'tomorrow'), '{}'::text[],
  'usuario 2 no come mañana: nada en su vista');
select is(pg_temp.names(pg_temp.missing(null)->'tomorrow'), array['Salmón'], 'la casa sí ve lo de mañana');

-- En la app, lo de hoy incluye desayuno, media mañana y merienda (#325); la notificación sigue solo en almuerzo y cena.
reset role;
delete from public.meal_needs;
select pg_temp.need('2026-11-16', 'breakfast', pg_temp.g('salmon', 400));
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is(pg_temp.names(pg_temp.missing()->'today'), array['Salmón'], 'lo del desayuno de hoy también sale en la app');

-- Aislamiento: quien no es de la casa no puede consultar, ni pedir por alguien de fuera.
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok(format('select public.missing_shopping(%L, %L, null)', pg_temp.t('hid'), '2026-11-16'),
  'P0001', 'not_member', 'un intruso no consulta lo que falta en otra casa');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(format('select public.missing_shopping(%L, %L, %L)', pg_temp.t('hid'), '2026-11-16',
    '33333333-3333-3333-3333-333333333333'),
  'P0001', 'not_member', 'ni se pide por alguien que no es de la casa');

select * from finish();
rollback;
