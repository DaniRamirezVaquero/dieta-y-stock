begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.food(n text, extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110, 'protein_100g', 23,
    'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'butcher', 'default_location', 'fridge',
    'is_pantry_staple', false) || extra;
$$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.kind(id uuid) returns text language sql as $$
  select main_kind::text from public.foods where foods.id = $1
$$;

-- Dieta mínima (una comida libre) con dos alimentos nuevos: uno con tipo y otro sin él.
create function pg_temp.payload() returns jsonb language sql as $$
  select jsonb_build_object(
    'foods', jsonb_build_array(
      pg_temp.food('Atún en lata', jsonb_build_object('id', '00000000-0000-0000-0000-0000000000a1', 'main_kind', 'canned')),
      pg_temp.food('Pavo', jsonb_build_object('id', '00000000-0000-0000-0000-0000000000a2'))),
    'diet', jsonb_build_object('name', 'Dieta', 'starts_on', '2026-11-02', 'first_meal', 'breakfast',
      'rotation_weeks', 1, 'slots', jsonb_build_array(
        jsonb_build_object('id', '00000000-0000-0000-0000-0000000000b1', 'meal', 'dinner', 'week', null,
          'weekday', null, 'is_free', true, 'options', '[]'::jsonb))));
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select pg_temp.login('11111111-1111-1111-1111-111111111111');

-- 1-4. save_food: se guarda, clave ausente no toca, vacía quita, sin check cruzado con la categoría
select set_config('test.pollo', public.save_food(pg_temp.t('hid'), pg_temp.food('Pollo', '{"main_kind": "lean"}'), '[]')::text, true);
select is(pg_temp.kind(pg_temp.t('pollo')), 'lean', 'save_food guarda main_kind al crear');
select public.save_food(pg_temp.t('hid'), pg_temp.food('Pollo') || jsonb_build_object('id', pg_temp.t('pollo')), '[]');
select is(pg_temp.kind(pg_temp.t('pollo')), 'lean', 'sin la clave main_kind no se toca');
select public.save_food(pg_temp.t('hid'), pg_temp.food('Pollo', jsonb_build_object('id', pg_temp.t('pollo'), 'main_kind', '')), '[]');
select is(pg_temp.kind(pg_temp.t('pollo')), null, 'main_kind vacío lo deja sin tipo');
select is(pg_temp.kind(public.save_food(pg_temp.t('hid'), pg_temp.food('Pan raro', '{"main_kind": "bread"}'), '[]')),
  'bread', 'un tipo de hidrato en un alimento de proteína se guarda (sin check cruzado)');

-- 5. Un valor que no es del enum falla
select throws_ok(
  format('select public.save_food(%L, %L, %L)', pg_temp.t('hid'), pg_temp.food('Malo', '{"main_kind": "otro"}'), '[]'),
  '22P02', null, 'un main_kind desconocido falla');

-- 6-7. import_diet: el alimento nuevo con tipo lo guarda y el que no lo trae queda sin tipo
select public.import_diet(pg_temp.t('hid'), pg_temp.payload());
select is(pg_temp.kind('00000000-0000-0000-0000-0000000000a1'), 'canned', 'import_diet guarda main_kind');
select is(pg_temp.kind('00000000-0000-0000-0000-0000000000a2'), null, 'import_diet sin la clave: sin tipo');

-- 8. Otra casa no ve los alimentos ajenos
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is_empty(format('select main_kind from public.foods where household_id = %L', pg_temp.t('hid')),
  'otra casa no ve el main_kind de los alimentos ajenos');

select * from finish();
rollback;
