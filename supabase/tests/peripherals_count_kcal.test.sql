begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'admin@test.local');
select set_config('request.jwt.claims', json_build_object('sub', '11111111-1111-1111-1111-111111111111', 'role', 'authenticated')::text, true);
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('role', 'postgres', true);

insert into public.dishes (id, household_id, name) values ('00000000-0000-0000-0000-0000000000d1', current_setting('test.hid')::uuid, 'Plato');
insert into public.foods (id, household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g, default_store, default_location)
select ('00000000-0000-0000-0000-0000000000f' || n)::uuid, current_setting('test.hid')::uuid, 'F' || n, 'other', 100, 1, 1, 1, 'mercadona', 'pantry'
from generate_series(1, 3) n;
insert into public.dish_ingredients (household_id, dish_id, food_id, role, amount, basis, counts_kcal) values
  (current_setting('test.hid')::uuid, '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000f1', 'peripheral', 50, 'serving', false),
  (current_setting('test.hid')::uuid, '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000f2', 'staple', null, null, false),
  (current_setting('test.hid')::uuid, '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000f3', 'main_protein', null, null, false);

create function pg_temp.migrate() returns void language sql as $$
  update public.dish_ingredients set counts_kcal = true where role = 'peripheral' and amount is not null and not counts_kcal;
$$;
select pg_temp.migrate();
select pg_temp.migrate();

select is((select counts_kcal from public.dish_ingredients where role = 'peripheral' and dish_id = '00000000-0000-0000-0000-0000000000d1'), true, 'el periférico con cantidad pasa a true');
select is((select counts_kcal from public.dish_ingredients where role = 'staple' and dish_id = '00000000-0000-0000-0000-0000000000d1'), false, 'el básico no cambia');
select is((select counts_kcal from public.dish_ingredients where role = 'main_protein' and dish_id = '00000000-0000-0000-0000-0000000000d1'), false, 'el principal no cambia');
select is((select count(*) from public.dish_ingredients where counts_kcal and dish_id = '00000000-0000-0000-0000-0000000000d1'), 1::bigint, 'tras ejecutarla dos veces solo cuenta el periférico');

select * from finish();
rollback;
