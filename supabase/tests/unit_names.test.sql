begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c1', 'unidades@test.local');
insert into public.households (id, name, created_by)
values ('00000000-0000-0000-0000-0000000000a1', 'Casa unidades', '00000000-0000-0000-0000-0000000000c1');
insert into public.foods (id, household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g, default_store, default_location)
values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'Pan de prueba', 'protein', 1, 1, 1, 1, 'butcher', 'fridge');
insert into public.food_units (id, household_id, food_id, name, grams) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f1', 'rebanada', 30),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f1', 'ñoqui pack 6', 90);

select is((select name from public.food_units where id = '00000000-0000-0000-0000-0000000000b1'), 'Rebanada',
  'una unidad nueva empieza por mayúscula');
select is((select name from public.food_units where id = '00000000-0000-0000-0000-0000000000b2'), 'Ñoqui pack 6',
  'solo cambia la primera letra, también si es ñ');

update public.food_units set name = 'loncha' where id = '00000000-0000-0000-0000-0000000000b1';
select is((select name from public.food_units where id = '00000000-0000-0000-0000-0000000000b1'), 'Loncha',
  'al renombrarla también');

select is((select count(*)::int from public.food_units where left(name, 1) <> upper(left(name, 1))), 0,
  'no queda ninguna unidad en minúscula');

select * from finish();
rollback;
