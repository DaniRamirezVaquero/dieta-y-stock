begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'admin@test.local');
select set_config('request.jwt.claims', json_build_object('sub', '11111111-1111-1111-1111-111111111111', 'role', 'authenticated')::text, true);
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('role', 'postgres', true);

insert into public.foods (id, household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g, default_store, default_location)
select ('00000000-0000-0000-0000-0000000000f' || n)::uuid, current_setting('test.hid')::uuid, 'F' || n, 'other', 100, 1, 1, 1, 'mercadona', 'pantry'
from generate_series(1, 3) n;

select set_config('role', 'authenticated', true);

create function pg_temp.ingredients(mains int) returns jsonb language sql as $$
  select jsonb_agg(x) from (
    select jsonb_build_object('food_id', '00000000-0000-0000-0000-0000000000f1', 'role', 'main_carb', 'share_pct', case when mains = 2 then 50 else 100 end) x
    union all
    select jsonb_build_object('food_id', '00000000-0000-0000-0000-0000000000f2', 'role', 'main_carb', 'share_pct', 50)
      where mains = 2
    union all
    select jsonb_build_object('food_id', '00000000-0000-0000-0000-0000000000f3', 'role', 'peripheral', 'amount', 150, 'basis', 'serving', 'counts_kcal', true)
  ) s;
$$;

select lives_ok(
  $$select public.save_dish(current_setting('test.hid')::uuid,
    '{"name":"Puré","fridge_days":3,"fixed_proportion":true,"reference_g":200,"total_min_g":250,"total_max_g":450}'::jsonb,
    pg_temp.ingredients(1))$$,
  'guarda un plato de proporción fija con una principal');
select is((select reference_g from public.dishes where name = 'Puré'), 200.00::numeric, 'guarda los gramos de referencia');
select is((select total_max_g from public.dishes where name = 'Puré'), 450.00::numeric, 'guarda la ración total máxima');

select throws_ok(
  $$select public.save_dish(current_setting('test.hid')::uuid,
    '{"name":"Dos","fridge_days":3,"fixed_proportion":true,"reference_g":200}'::jsonb,
    pg_temp.ingredients(2))$$,
  'P0001', 'invalid_proportion', 'con dos principales no vale');
select throws_ok(
  $$select public.save_dish(current_setting('test.hid')::uuid,
    '{"name":"Sin ref","fridge_days":3,"fixed_proportion":true}'::jsonb,
    pg_temp.ingredients(1))$$,
  'P0001', 'invalid_proportion', 'sin gramos de referencia no vale');

select lives_ok(
  $$select public.save_dish(current_setting('test.hid')::uuid,
    (select jsonb_build_object('id', id, 'name', 'Puré', 'fridge_days', 4) from public.dishes where name = 'Puré'),
    pg_temp.ingredients(1))$$,
  'resguardar sin la clave no toca la proporción');
select is((select fixed_proportion from public.dishes where name = 'Puré'), true, 'la proporción se conserva');
select throws_ok(
  $$select public.save_dish(current_setting('test.hid')::uuid,
    (select jsonb_build_object('id', id, 'name', 'Puré', 'fridge_days', 4) from public.dishes where name = 'Puré'),
    pg_temp.ingredients(2))$$,
  'P0001', 'invalid_proportion', 'sin la clave, con una marca guardada, tampoco valen dos principales');

select * from finish();
rollback;
