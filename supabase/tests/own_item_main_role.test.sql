begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'admin@test.local');
insert into public.households (id, name, created_by)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'Casa', '11111111-1111-1111-1111-111111111111');
insert into public.household_members (household_id, user_id, display_name, role)
values ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Demo', 'admin');
insert into public.foods (id, household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g,
  default_store, default_location)
values ('ffffffff-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Skyr', 'protein',
  60, 11, 4, 0, 'other', 'fridge');
insert into public.diets (id, household_id, name, starts_on, first_meal, rotation_weeks)
values ('dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Dieta', current_date - 7,
  'breakfast', 1);
insert into public.diet_slots (id, household_id, diet_id, meal, week, weekday, is_free)
values ('55555555-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001',
  'dddddddd-0000-0000-0000-000000000001', 'snack', 1, 1, false);

select set_config('request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
set local role authenticated;

create function pg_temp.items(extra jsonb) returns jsonb language sql as $$
  select jsonb_build_array(
    jsonb_build_object('food_id', 'ffffffff-0000-0000-0000-000000000001') || extra);
$$;
create function pg_temp.create_option(title text, extra jsonb) returns jsonb language sql as $$
  select public.create_own_option('aaaaaaaa-0000-0000-0000-000000000001', 'snack', title, '', pg_temp.items(extra),
    '55555555-0000-0000-0000-000000000001', false);
$$;

select lives_ok($$select pg_temp.create_option('Con papel', '{"main_role":"main_protein"}')$$,
  'se crea un alimento suelto con papel');
select is((select main_role from public.own_option_items), 'main_protein', 'la casa guarda el papel');
select is((select main_role from public.diet_option_items), 'main_protein', 'la dieta recibe el papel');

select lives_ok($$select pg_temp.create_option('Cliente viejo', '{"amount":100}')$$,
  'sin main_role (cliente viejo) se crea como fijo');
select throws_ok($$select pg_temp.create_option('Mal', '{"main_role":"staple"}')$$, 'invalid_option',
  'solo proteína o hidrato principal');
select throws_ok($$select pg_temp.create_option('Mal', '{"main_role":"main_carb","amount":30}')$$, 'invalid_option',
  'con papel no hay cantidad');
select throws_ok($$update public.diet_option_items set main_role = 'main_carb', amount = 5$$, '23514', null,
  'la base tampoco deja papel y cantidad');

select lives_ok($$
  select public.update_own_option('aaaaaaaa-0000-0000-0000-000000000001',
    (select id from public.own_options where name = 'Con papel'), 'Con papel', '',
    pg_temp.items('{"main_role":"main_carb"}'))
$$, 'se edita el papel');
select is(
  (select i.main_role from public.diet_option_items i join public.diet_options o on o.id = i.option_id
   where o.name = 'Con papel'),
  'main_carb', 'la dieta se sincroniza con el papel nuevo');

select is(public.copy_diet_days('aaaaaaaa-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001',
  '[{"meal":"snack","from_week":1,"from_weekday":1,"to_week":1,"to_weekday":2}]'), 1, 'se copia el día');
select is((select count(*)::int from public.diet_option_items where main_role = 'main_carb'), 2,
  'la copia conserva el papel');

select lives_ok($$
  select public.add_own_option('aaaaaaaa-0000-0000-0000-000000000001', '55555555-0000-0000-0000-000000000001',
    false, 'Por add_own_option', '', pg_temp.items('{"main_role":"main_protein"}'))
$$, 'add_own_option también lo admite');

select * from finish();
rollback;
