begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'admin@test.local');
insert into public.mercadona_products (id, display_name, search_name) values ('90001', 'Leche demo', 'leche demo');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

-- Dieta mínima con un alimento nuevo «Por envases» y su unidad; `extra` añade el envase y el producto.
create function pg_temp.payload(k text, start text, extra jsonb) returns jsonb language sql as $$
  select jsonb_build_object(
    'foods', jsonb_build_array(jsonb_build_object('id', ('00000000-0000-0000-000f-00000000000' || k)::uuid, 'name', 'Leche ' || k,
      'category', 'other', 'kcal_100g', 46, 'protein_100g', 3, 'carbs_100g', 5, 'fat_100g', 1.6,
      'default_store', 'mercadona', 'default_location', 'pantry', 'stock_mode', 'by_pack') || extra),
    'units', jsonb_build_array(jsonb_build_object('id', ('00000000-0000-0000-000a-00000000000' || k)::uuid,
      'food_id', ('00000000-0000-0000-000f-00000000000' || k)::uuid, 'name', 'brick', 'grams', 1000)),
    'diet', jsonb_build_object('name', 'Dieta ' || k, 'starts_on', start, 'first_meal', 'breakfast', 'rotation_weeks', 1,
      'slots', jsonb_build_array(jsonb_build_object('id', ('00000000-0000-0000-000c-00000000000' || k)::uuid, 'meal', 'dinner',
        'week', 1, 'weekday', 6, 'is_free', true, 'options', '[]'::jsonb))));
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);

select lives_ok(
  $$ select public.import_diet(current_setting('test.hid')::uuid,
       pg_temp.payload('1', '2026-01-05', jsonb_build_object('purchase_unit', 'Brick', 'mercadona_product_id', '90001'))) $$,
  'importa un alimento con envase y producto de Mercadona');
select is(
  (select fu.name from public.foods f join public.food_units fu on fu.id = f.purchase_unit_id where f.name = 'Leche 1'),
  'Brick', 'guarda la unidad de compra');
select is(
  (select mercadona_product_id from public.foods where name = 'Leche 1'), '90001', 'guarda el vínculo con Mercadona');

select public.import_diet(current_setting('test.hid')::uuid, pg_temp.payload('2', '2026-02-02', '{}'::jsonb));
select is(
  (select count(*)::int from public.foods where name = 'Leche 2' and purchase_unit_id is null and mercadona_product_id is null),
  1, 'sin envase ni producto se importa igual');

select throws_ok(
  $$ select public.import_diet(current_setting('test.hid')::uuid,
       pg_temp.payload('3', '2026-03-02', jsonb_build_object('purchase_unit', 'bote'))) $$,
  'purchase_unit_missing');

select * from finish();
rollback;
