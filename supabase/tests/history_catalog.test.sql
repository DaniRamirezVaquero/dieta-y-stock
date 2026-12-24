begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

-- Producto de Mercadona en la copia del surtido (el resto no está: no deben enlazarse).
insert into public.mercadona_products (id, display_name, search_name)
values ('80531', 'Tortillas de avena 51% Hacendado', 'tortillas avena 51 hacendado')
on conflict (id) do nothing;
delete from public.mercadona_products where id = '18018';  -- atún al natural

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select public.create_household('Casa C', 'Intruso');

select throws_ok(
  format($$ select public.load_history_catalog(%L) $$, current_setting('test.hid')),
  'P0001', 'not_member', 'el intruso no carga el histórico en otra casa'
);

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select public.load_starter_catalog(current_setting('test.hid')::uuid);

-- Cambios del usuario que la carga no debe pisar.
select public.save_dish(
  current_setting('test.hid')::uuid,
  (select jsonb_build_object('id', id, 'name', name, 'batch_friendly', false, 'fridge_days', 2)
   from public.dishes where name = 'Salmón a la plancha con patatas cocidas'),
  jsonb_build_array(jsonb_build_object('food_id', (select id from public.foods where name = 'Salmón'),
    'role', 'main_protein'))
);
update public.food_units set grams = 70
where name = 'Lata' and food_id = (select id from public.foods where name = 'Caballa en lata');

-- 21 alimentos nuevos + 222 platos nuevos + 4 platos del catálogo inicial completados.
select is(public.load_history_catalog(current_setting('test.hid')::uuid), 247, 'la primera carga crea y completa');
select is(public.load_history_catalog(current_setting('test.hid')::uuid), 0, 'una segunda carga no hace nada');

select is((select count(*)::int from public.foods), 212, 'hay 212 alimentos');
select is((select count(*)::int from public.dishes), 227, 'hay 227 platos');
select is((select count(*)::int from public.dish_ingredients), 1524, 'no se pierde ningún ingrediente');
select is((select count(*)::int from public.dish_ingredients where unit_id is not null), 38,
  'todas las unidades de los ingredientes se encuentran');
select is(
  (select count(*)::int from public.dishes d
   where not exists (select 1 from public.dish_ingredients i where i.dish_id = d.id)),
  0, 'ningún plato queda sin ingredientes'
);

-- Completar platos del catálogo inicial solo si no se han tocado.
select cmp_ok(
  (select cardinality(steps) from public.dishes where name = 'Lentejas con verduras y pollo'),
  '>=', 4, 'las lentejas reciben la receta'
);
select is(
  (select count(*)::int from public.dish_ingredients i join public.dishes d on d.id = i.dish_id
   where d.name = 'Salmón a la plancha con patatas cocidas'),
  1, 'un plato editado no se reescribe'
);

-- Unidades, tiendas y enlaces.
select is(
  (select u.grams from public.food_units u join public.foods f on f.id = u.food_id
   where f.name = 'Melva en lata' and u.name = 'Lata'),
  85.0, 'la lata de melva pasa a su peso escurrido real'
);
select is(
  (select u.grams from public.food_units u join public.foods f on f.id = u.food_id
   where f.name = 'Caballa en lata' and u.name = 'Lata'),
  70.0, 'una unidad editada no se pisa'
);
select is(
  (select mercadona_product_id from public.foods where name = 'Tortillas de avena'), '80531',
  'enlaza el producto de Mercadona que está en la copia'
);
select is(
  (select mercadona_product_id from public.foods where name = 'Atún al natural'), null,
  'no enlaza productos que no están en la copia del surtido'
);

select is(
  (select f.portion_unit_id from public.foods f where f.name = 'Contramuslo de pollo'), null,
  'el contramuslo va por gramos, sin unidad de ración (mejora 79)'
);

select * from finish();
rollback;
