begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'viewer@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(current_setting('test.hid')::uuid), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select public.create_household('Casa C', 'Intruso');

-- El intruso no carga en la casa ajena
select throws_ok(
  format($$ select public.load_starter_catalog(%L) $$, current_setting('test.hid')),
  'P0001', 'not_member', 'intruso no carga el catálogo de otra casa'
);

-- Un miembro cualquiera (la pareja) carga el catálogo
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select is(
  public.load_starter_catalog(current_setting('test.hid')::uuid), 191,
  'la pareja carga los 191 alimentos'
);
select is(
  public.load_starter_catalog(current_setting('test.hid')::uuid), 0,
  'una segunda carga no duplica nada'
);
select is((select count(*)::int from public.foods), 191, 'hay 191 alimentos');
select is((select count(*)::int from public.dishes), 5, 'hay 5 platos');
select is(
  (select count(*)::int from public.foods where default_store is not null and default_location is not null),
  191, 'todos los alimentos tienen tienda y ubicación'
);

-- Lentejas con verduras y pollo: receta completa
select is(
  (select count(*)::int from public.dish_ingredients i join public.dishes d on d.id = i.dish_id
   where d.name = 'Lentejas con verduras y pollo' and i.role = 'main_protein'),
  1, 'las lentejas tienen una proteína principal'
);
select is(
  (select count(*)::int from public.dish_ingredients i join public.dishes d on d.id = i.dish_id
   where d.name = 'Lentejas con verduras y pollo' and i.role = 'main_carb'),
  1, 'las lentejas tienen un hidrato principal'
);
select cmp_ok(
  (select count(*)::int from public.dish_ingredients i join public.dishes d on d.id = i.dish_id
   where d.name = 'Lentejas con verduras y pollo' and i.role = 'peripheral'),
  '>=', 3, 'las lentejas tienen al menos tres periféricos'
);
select is(
  (select u.grams from public.food_units u join public.foods f on f.id = u.food_id
   where f.name = 'Atún al natural' and u.name = 'Lata'),
  52.0, 'la lata de atún pesa 52 g'
);

-- Si se edita un plato, recargar no le pisa los ingredientes
select public.save_dish(
  current_setting('test.hid')::uuid,
  (select jsonb_build_object('id', id, 'name', name, 'batch_friendly', true, 'fridge_days', 3)
   from public.dishes where name = 'Faji-pizza integral'),
  jsonb_build_array(jsonb_build_object('food_id', (select id from public.foods where name = 'Atún al natural'),
    'role', 'main_protein'))
);
select public.load_starter_catalog(current_setting('test.hid')::uuid);
select is(
  (select count(*)::int from public.dish_ingredients i join public.dishes d on d.id = i.dish_id
   where d.name = 'Faji-pizza integral'),
  1, 'recargar no toca los ingredientes de un plato editado'
);

-- Un viewer ya puede cargar (devuelve 0 porque está cargado)
select lives_ok(
  format($$ select public.load_starter_catalog(%L) $$, current_setting('test.hid')),
  'cualquier miembro puede llamar a la carga'
);

select * from finish();
rollback;
