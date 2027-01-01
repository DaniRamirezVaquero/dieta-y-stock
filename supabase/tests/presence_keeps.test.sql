begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'admin@test.local');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true),
       set_config('role', 'authenticated', true);
select set_config('test.hid', public.create_household('Casa A', 'Demo')::text, true);
select set_config('test.food', public.save_food(current_setting('test.hid')::uuid, jsonb_build_object(
  'name', 'Lechuga', 'category', 'other', 'kcal_100g', 15, 'protein_100g', 1, 'carbs_100g', 2, 'fat_100g', 0,
  'default_store', 'greengrocer', 'default_location', 'fridge', 'is_pantry_staple', false,
  'stock_mode', 'presence', 'opens', false, 'open_days', 4), '[]')::text, true);

select is((select open_days::int from public.foods where id = current_setting('test.food')::uuid), 4,
  'en «hay / no hay» los días se guardan aunque no sea un envase que se abre');

select lives_ok($$ select public.set_food_presence(current_setting('test.hid')::uuid, current_setting('test.food')::uuid,
  true, null, '2026-01-10T10:00:00Z') $$, 'admite la fecha anterior');
select is((select changed_at from public.food_presence where food_id = current_setting('test.food')::uuid),
  '2026-01-10T10:00:00Z'::timestamptz, 'y la guarda');

select public.set_food_presence(current_setting('test.hid')::uuid, current_setting('test.food')::uuid,
  true, null, now() + interval '3 days');
select ok((select changed_at <= now() from public.food_presence where food_id = current_setting('test.food')::uuid),
  'nunca en el futuro');

select public.set_food_presence(current_setting('test.hid')::uuid, current_setting('test.food')::uuid, true);
select is((select changed_at from public.food_presence where food_id = current_setting('test.food')::uuid), now(),
  'sin fecha, renueva a ahora');

select * from finish();
rollback;
