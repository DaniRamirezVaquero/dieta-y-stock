begin;
create extension if not exists pgtap with schema extensions;
create extension if not exists pgrowlocks with schema extensions;
select plan(39);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

-- uuid legible: dieta k, cosa n.
create function pg_temp.id(k int, n int) returns uuid language sql immutable as $$
  select ('000000' || lpad(k::text, 2, '0') || '-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;

-- Dieta k. Alimentos 1 «Pan», 2 «Café», 3 «Leche»; desayuno 10 con las opciones 11 (pan + un «o» entre pan y
-- leche) y 12; almuerzo 20 del lunes con las opciones 21 y 22; cena 30 libre.
create function pg_temp.payload(k int, start text) returns jsonb language sql as $$
  select jsonb_build_object(
    'foods', jsonb_build_array(
      jsonb_build_object('id', pg_temp.id(k, 1), 'name', 'Pan ' || k, 'category', 'other', 'kcal_100g', 250,
        'protein_100g', 8, 'carbs_100g', 50, 'fat_100g', 2, 'default_store', 'other', 'default_location', 'pantry',
        'is_pantry_staple', false, 'keeping', 'weekly'),
      jsonb_build_object('id', pg_temp.id(k, 2), 'name', 'Café ' || k, 'category', 'other', 'kcal_100g', 2,
        'protein_100g', 0, 'carbs_100g', 0, 'fat_100g', 0, 'default_store', 'other', 'default_location', 'pantry',
        'is_pantry_staple', true),
      jsonb_build_object('id', pg_temp.id(k, 3), 'name', 'Leche ' || k, 'category', 'other', 'kcal_100g', 47,
        'protein_100g', 3, 'carbs_100g', 5, 'fat_100g', 2, 'default_store', 'other', 'default_location', 'fridge',
        'is_pantry_staple', false, 'stock_mode', 'by_pack', 'open_days', 5)),
    'units', '[]'::jsonb,
    'dishes', '[]'::jsonb,
    'diet', jsonb_build_object('name', 'Dieta ' || k, 'starts_on', start, 'first_meal', 'breakfast',
      'rotation_weeks', 1, 'breakfast_coffee_food_id', pg_temp.id(k, 2), 'breakfast_milk_food_id', pg_temp.id(k, 3),
      'breakfast_milk_g', 120,
      'slots', jsonb_build_array(
        jsonb_build_object('id', pg_temp.id(k, 10), 'meal', 'breakfast', 'week', null, 'weekday', null,
          'is_free', false, 'options', jsonb_build_array(
            jsonb_build_object('id', pg_temp.id(k, 11), 'name', 'Tostada', 'items', jsonb_build_array(
              jsonb_build_object('food_id', pg_temp.id(k, 1), 'amount', 50),
              jsonb_build_object('food_id', pg_temp.id(k, 1), 'amount', 60, 'alt_group', 1, 'selected', true),
              jsonb_build_object('food_id', pg_temp.id(k, 3), 'amount', 70, 'alt_group', 1, 'selected', false))),
            jsonb_build_object('id', pg_temp.id(k, 12), 'name', 'Tortilla', 'selected', false,
              'items', jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(k, 1), 'amount', 30))))),
        jsonb_build_object('id', pg_temp.id(k, 20), 'meal', 'lunch', 'week', 1, 'weekday', 1, 'is_free', false,
          'options', jsonb_build_array(
            jsonb_build_object('id', pg_temp.id(k, 21), 'name', 'Lentejas',
              'items', jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(k, 1), 'amount', 30))),
            jsonb_build_object('id', pg_temp.id(k, 22), 'name', 'Salmón',
              'items', jsonb_build_array(jsonb_build_object('food_id', pg_temp.id(k, 1), 'amount', 30))))),
        jsonb_build_object('id', pg_temp.id(k, 30), 'meal', 'dinner', 'week', null, 'weekday', null,
          'is_free', true, 'options', '[]'::jsonb))));
$$;

create function pg_temp.import_sql(body jsonb) returns text language sql as $$
  select format('select public.import_diet(%L, %L::jsonb)', current_setting('test.hid_a'), body);
$$;

-- Marcas de opciones o elementos: pg_temp.marks(id, marca, id, marca…)
create function pg_temp.mark(id uuid, selected boolean) returns jsonb language sql as $$
  select jsonb_build_object('id', id, 'selected', selected);
$$;

-- Llamada a set_diet_choices sobre la dieta 1 de la casa A.
create function pg_temp.choose(options jsonb, items jsonb, drink jsonb default null) returns text language sql as $$
  select format('select public.set_diet_choices(%L, %L, %L::jsonb, %L::jsonb, %L::jsonb)',
    current_setting('test.hid_a'), current_setting('test.diet1'), options, items, drink);
$$;

-- Id del elemento del «o» de la opción 11 que apunta a ese alimento.
create function pg_temp.alt(food int) returns uuid language sql as $$
  select id from public.diet_option_items
  where option_id = pg_temp.id(1, 11) and alt_group = 1 and food_id = pg_temp.id(1, food);
$$;

create function pg_temp.selected(option int) returns boolean language sql as $$
  select selected from public.diet_options where id = pg_temp.id(1, option);
$$;

-- Casa A (admin + pareja) y casa C (intruso)
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid_a', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(current_setting('test.hid_a')::uuid), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select public.import_diet(current_setting('test.hid_c')::uuid, pg_temp.payload(9, '2026-11-02'));

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.diet1', public.import_diet(current_setting('test.hid_a')::uuid,
  pg_temp.payload(1, '2026-11-02'))::text, true);

-- import_diet guarda «cómo se gasta» y «abierto dura» de los alimentos nuevos (ausentes: weighed y null)
select is((select array[stock_mode::text, open_days::text] from public.foods where id = pg_temp.id(1, 3)),
  array['by_pack', '5'], 'import_diet guarda stock_mode y open_days');
select is((select array[stock_mode::text, open_days::text] from public.foods where id = pg_temp.id(1, 1)),
  array['weighed', null], 'sin esas claves: weighed y sin open_days');

-- 1-4. import_diet v2 guarda las marcas, los «o», la conservación y el café con leche
select is(
  (select array[pg_temp.selected(11), pg_temp.selected(12), pg_temp.selected(21)]),
  array[true, false, true], 'guarda las opciones marcadas (sin el campo, marcada)'
);
select is(
  (select array_agg(coalesce(alt_group::text, '-') || ':' || selected order by position)
   from public.diet_option_items where option_id = pg_temp.id(1, 11)),
  array['-:true', '1:true', '1:false'], 'guarda el «o» y cuál se come'
);
select is(
  (select array_agg(keeping::text order by name) from public.foods
   where id in (pg_temp.id(1, 1), pg_temp.id(1, 3))),
  array['freezes', 'weekly'], 'guarda la conservación elegida'
);
select is(
  (select array[breakfast_coffee_food_id::text, breakfast_milk_food_id::text, breakfast_milk_g::text]
   from public.diets where id = current_setting('test.diet1')::uuid),
  array[pg_temp.id(1, 2)::text, pg_temp.id(1, 3)::text, '120.00'], 'guarda el café con leche'
);

-- 5-7. Marcas que no valen al importar
select throws_ok(
  pg_temp.import_sql(jsonb_set(pg_temp.payload(2, '2026-12-01'),
    '{diet,slots,0,options,0,items,2,selected}', 'true')),
  'P0001', 'invalid_diet', 'no importa un «o» con dos elegidos'
);
select throws_ok(
  pg_temp.import_sql(jsonb_set(pg_temp.payload(2, '2026-12-01'),
    '{diet,slots,0,options,0,items,1,selected}', 'false')),
  'P0001', 'invalid_diet', 'no importa un «o» sin elegido'
);
select throws_ok(
  pg_temp.import_sql(jsonb_set(pg_temp.payload(2, '2026-12-01'),
    '{diet,slots,0,options,0,selected}', 'false')),
  'P0001', 'invalid_diet', 'no importa una comida sin ninguna opción marcada'
);

-- 8-9. Un payload anterior (sin los campos nuevos) sigue valiendo
select lives_ok(
  pg_temp.import_sql(
    (pg_temp.payload(3, '2027-01-04')
      #- '{diet,breakfast_coffee_food_id}' #- '{diet,breakfast_milk_food_id}' #- '{diet,breakfast_milk_g}'
      #- '{diet,slots,0,options,0,items,2}' #- '{diet,slots,0,options,0,items,1,alt_group}'
      #- '{diet,slots,0,options,0,items,1,selected}' #- '{diet,slots,0,options,1,selected}')),
  'importa un payload sin los campos nuevos'
);
select is(
  (select array[
     (select bool_and(o.selected)::text from public.diet_options o
      where o.id in (pg_temp.id(3, 11), pg_temp.id(3, 12))),
     d.breakfast_milk_g::text, coalesce(d.breakfast_milk_food_id::text, '-')]
   from public.diets d where d.name = 'Dieta 3'),
  array['true', '150.00', '-'], 'por defecto: todo marcado, 150 g y sin leche'
);

-- import_diet guarda si la bebida está elegida.
select public.import_diet(current_setting('test.hid_a')::uuid,
  jsonb_set(pg_temp.payload(5, '2027-03-01'), '{diet,breakfast_drink_chosen}', 'true'));
select is(
  (select breakfast_drink_chosen from public.diets where name = 'Dieta 5'), true,
  'importa la bebida como elegida'
);
select is(
  (select breakfast_drink_chosen from public.diets where name = 'Dieta 3'), false,
  'sin el campo, queda sin elegir'
);

-- 10. Dos guardados a la vez no pueden dejar una comida sin opciones: la dieta queda bloqueada hasta el final.
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.set_diet_choices(current_setting('test.hid_a')::uuid, current_setting('test.diet1')::uuid, '[]', '[]');
reset role;
select ok(
  exists (
    select 1 from extensions.pgrowlocks('public.diets') l
    join public.diets d on d.ctid = l.locked_row
    where d.id = current_setting('test.diet1')::uuid and 'For Update' = any(l.modes)),
  'set_diet_choices bloquea la dieta'
);

-- 11-12. Un miembro (la pareja) desmarca una opción del desayuno
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok(
  pg_temp.choose(jsonb_build_array(pg_temp.mark(pg_temp.id(1, 12), true),
    pg_temp.mark(pg_temp.id(1, 11), false)), '[]'),
  'la pareja cambia las opciones marcadas'
);
select is(array[pg_temp.selected(11), pg_temp.selected(12)], array[false, true], 'las marcas quedan guardadas');

-- 12-13. Todo o nada
select throws_ok(
  pg_temp.choose(jsonb_build_array(pg_temp.mark(pg_temp.id(1, 11), false),
    pg_temp.mark(pg_temp.id(1, 12), false)), '[]'),
  'P0001', 'invalid_selection', 'no deja el desayuno sin opciones'
);
select is(array[pg_temp.selected(11), pg_temp.selected(12)], array[false, true], 'si falla, no cambia nada');

-- 14-16. Alternativas
select lives_ok(
  pg_temp.choose('[]', jsonb_build_array(pg_temp.mark(pg_temp.alt(1), false), pg_temp.mark(pg_temp.alt(3), true))),
  'cambia el elegido de un «o»'
);
select throws_ok(
  pg_temp.choose('[]', jsonb_build_array(pg_temp.mark(pg_temp.alt(1), true))),
  'P0001', 'invalid_selection', 'no admite dos elegidos en un «o»'
);
select throws_ok(
  pg_temp.choose('[]', jsonb_build_array(pg_temp.mark(
    (select id from public.diet_option_items where option_id = pg_temp.id(1, 11) and alt_group is null), false))),
  'P0001', 'invalid_selection', 'un elemento sin «o» no se marca'
);

-- 17-18. Cosas de otra dieta o mal formadas
select set_config('test.other', public.import_diet(current_setting('test.hid_a')::uuid,
  pg_temp.payload(4, '2027-02-01'))::text, true);
select throws_ok(
  pg_temp.choose(jsonb_build_array(pg_temp.mark(pg_temp.id(4, 11), true)), '[]'),
  'P0001', 'invalid_selection', 'no marca opciones de otra dieta'
);
select throws_ok(
  pg_temp.choose(jsonb_build_array(jsonb_build_object('id', pg_temp.id(1, 11))), '[]'),
  'P0001', 'invalid_selection', 'una marca sin valor no vale'
);

-- 19-23. Café con leche
select lives_ok(
  pg_temp.choose('[]', '[]', jsonb_build_object('coffee_food_id', null, 'milk_food_id', pg_temp.id(1, 1),
    'milk_g', 200)),
  'guarda otra leche, sin café'
);
select is(
  (select array[coalesce(breakfast_coffee_food_id::text, '-'), breakfast_milk_food_id::text, breakfast_milk_g::text]
   from public.diets where id = current_setting('test.diet1')::uuid),
  array['-', pg_temp.id(1, 1)::text, '200.00'], 'la bebida queda guardada'
);
select pg_temp.choose('[]', '[]') as no_drink \gset
select lives_ok(:'no_drink', 'sin bebida no falla');
select is(
  (select breakfast_milk_food_id from public.diets where id = current_setting('test.diet1')::uuid),
  pg_temp.id(1, 1), 'sin bebida no la toca'
);
-- «Bebida elegida»: «Sin café» y «Sin leche» es una elección, no es lo mismo que no haber elegido.
reset role;
update public.diets set breakfast_drink_chosen = false where id = current_setting('test.diet1')::uuid;
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.set_diet_choices(current_setting('test.hid_a')::uuid, current_setting('test.diet1')::uuid, '[]', '[]');
select is(
  (select breakfast_drink_chosen from public.diets where id = current_setting('test.diet1')::uuid),
  false, 'sin bebida no la da por elegida'
);
select public.set_diet_choices(current_setting('test.hid_a')::uuid, current_setting('test.diet1')::uuid, '[]', '[]',
  jsonb_build_object('coffee_food_id', null, 'milk_food_id', null, 'milk_g', 150));
select is(
  (select array[breakfast_drink_chosen::text, coalesce(breakfast_coffee_food_id::text, '-'),
     coalesce(breakfast_milk_food_id::text, '-')]
   from public.diets where id = current_setting('test.diet1')::uuid),
  array['true', '-', '-'], 'guardar «Sin café» y «Sin leche» la deja elegida'
);
-- Las pruebas siguientes parten de la leche guardada antes.
select public.set_diet_choices(current_setting('test.hid_a')::uuid, current_setting('test.diet1')::uuid, '[]', '[]',
  jsonb_build_object('milk_food_id', pg_temp.id(1, 1), 'milk_g', 200));

select throws_ok(
  pg_temp.choose('[]', '[]', jsonb_build_object('milk_food_id', pg_temp.id(1, 3), 'milk_g', 0)),
  'P0001', 'invalid_selection', 'no admite 0 g de leche'
);

-- 24. La leche tiene que ser de la casa
select throws_ok(
  pg_temp.choose('[]', '[]', jsonb_build_object('milk_food_id', pg_temp.id(9, 3), 'milk_g', 150)),
  'P0001', 'invalid_selection', 'no usa la leche de otra casa'
);

-- 25-26. Fuera de la casa y dieta que no existe
select throws_ok(
  format($$ select public.set_diet_choices(%L, %L, '[]', '[]') $$, current_setting('test.hid_a'),
    pg_temp.id(1, 99)),
  'P0001', 'not_found', 'la dieta tiene que existir'
);
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok(
  pg_temp.choose('[]', '[]'), 'P0001', 'not_member', 'un intruso no cambia las marcas'
);

-- 27-28. Permisos
select ok(
  not has_function_privilege('anon', 'public.set_diet_choices(uuid, uuid, jsonb, jsonb, jsonb)', 'execute'),
  'anon no ejecuta set_diet_choices'
);
select ok(
  not has_function_privilege('anon', 'public.import_diet(uuid, jsonb)', 'execute'),
  'anon sigue sin ejecutar import_diet'
);

select ok(
  has_function_privilege('authenticated', 'public.set_diet_choices(uuid, uuid, jsonb, jsonb, jsonb)', 'execute')
    and has_function_privilege('authenticated', 'public.import_diet(uuid, jsonb)', 'execute'),
  'un usuario con sesión sigue ejecutando las dos'
);
select ok(
  not (select prosecdef from pg_proc where oid = 'public.import_diet(uuid, jsonb)'::regprocedure)
    and not (select prosecdef from pg_proc
             where oid = 'public.set_diet_choices(uuid, uuid, jsonb, jsonb, jsonb)'::regprocedure),
  'las dos siguen con security invoker'
);

-- 29-30. La leche y el café en uso no se borran
select pg_temp.login('11111111-1111-1111-1111-111111111111');
-- Un alimento que solo se usa como leche, para que el rechazo venga de esa FK y no de un elemento.
insert into public.foods (id, household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g,
  default_store, default_location)
values (pg_temp.id(1, 40), current_setting('test.hid_a')::uuid, 'Bebida suelta', 'other', 47, 3, 5, 2, 'other',
  'fridge');
select public.set_diet_choices(current_setting('test.hid_a')::uuid, current_setting('test.diet1')::uuid, '[]', '[]',
  jsonb_build_object('milk_food_id', pg_temp.id(1, 40), 'milk_g', 150));
select throws_ok(
  format($$ delete from public.foods where id = %L $$, pg_temp.id(1, 40)), '23503',
  'update or delete on table "foods" violates foreign key constraint "diets_breakfast_milk_fkey" on table "diets"',
  'no se borra la leche que usa una dieta'
);
reset role;
select lives_ok(
  format($$ delete from public.households where id = %L $$, current_setting('test.hid_a')),
  'borrar la casa se lleva sus dietas'
);

select * from finish();
rollback;
