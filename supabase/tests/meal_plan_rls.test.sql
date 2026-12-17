begin;
create extension if not exists pgtap with schema extensions;
select plan(67);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'viewer@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

-- Casa A (admin + pareja) y casa C (intruso)
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid_a', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(current_setting('test.hid_a')::uuid), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);

-- Filas base como postgres: un plato apto y otro no, y una dieta con un almuerzo de dos opciones por casa.
reset role;
insert into public.dishes (id, household_id, name, batch_friendly, fridge_days) values
  ('aaaaaaaa-0000-0000-0000-000000000001', current_setting('test.hid_a')::uuid, 'Curry', true, 3),
  ('aaaaaaaa-0000-0000-0000-000000000002', current_setting('test.hid_a')::uuid, 'Ensalada', false, 1),
  ('cccccccc-0000-0000-0000-000000000001', current_setting('test.hid_c')::uuid, 'Curry C', true, 3);
insert into public.diets (id, household_id, name, starts_on) values
  ('aaaaaaaa-0000-0000-0000-0000000000d1', current_setting('test.hid_a')::uuid, 'Dieta A', '2026-11-02'),
  ('cccccccc-0000-0000-0000-0000000000d1', current_setting('test.hid_c')::uuid, 'Dieta C', '2026-11-02');
insert into public.diet_slots (id, household_id, diet_id, meal) values
  ('aaaaaaaa-0000-0000-0000-0000000000a1', current_setting('test.hid_a')::uuid, 'aaaaaaaa-0000-0000-0000-0000000000d1', 'lunch'),
  ('cccccccc-0000-0000-0000-0000000000a1', current_setting('test.hid_c')::uuid, 'cccccccc-0000-0000-0000-0000000000d1', 'lunch');
insert into public.diet_options (id, household_id, slot_id, position, name) values
  ('aaaaaaaa-0000-0000-0000-0000000000e1', current_setting('test.hid_a')::uuid, 'aaaaaaaa-0000-0000-0000-0000000000a1', 0, 'Curry'),
  ('aaaaaaaa-0000-0000-0000-0000000000e2', current_setting('test.hid_a')::uuid, 'aaaaaaaa-0000-0000-0000-0000000000a1', 1, 'Ensalada'),
  ('cccccccc-0000-0000-0000-0000000000e1', current_setting('test.hid_c')::uuid, 'cccccccc-0000-0000-0000-0000000000a1', 0, 'Curry C');

-- 1-4. RLS activado
select ok((select relrowsecurity from pg_class where oid = 'public.plan_choices'::regclass), 'RLS en plan_choices');
select ok((select relrowsecurity from pg_class where oid = 'public.plan_away'::regclass), 'RLS en plan_away');
select ok((select relrowsecurity from pg_class where oid = 'public.cooking_batches'::regclass), 'RLS en cooking_batches');
select ok((select relrowsecurity from pg_class where oid = 'public.cooking_batch_meals'::regclass), 'RLS en cooking_batch_meals');

-- plan_away no puede tener FK directa a households: haría ambiguo el embed households(name) de PostgREST.
select is(
  (select count(*)::int from pg_constraint
    where conrelid = 'public.plan_away'::regclass and confrelid = 'public.households'::regclass),
  0, 'plan_away no apunta a households (evita PGRST201)'
);

-- 5-8. Un miembro (no admin) guarda, cambia y borra una elección
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok(
  format($$ select public.save_plan(%L, '[{"plan_date":"2026-11-02","meal":"lunch","option_id":"aaaaaaaa-0000-0000-0000-0000000000e2"}]') $$,
    current_setting('test.hid_a')),
  'miembro guarda una elección'
);
select is((select option_id from public.plan_choices), 'aaaaaaaa-0000-0000-0000-0000000000e2'::uuid, 'queda la elección');
select lives_ok(
  format($$ select public.save_plan(%L, '[{"plan_date":"2026-11-02","meal":"lunch","option_id":"aaaaaaaa-0000-0000-0000-0000000000e1"}]') $$,
    current_setting('test.hid_a')),
  'la vuelve a guardar con otra opción'
);
select is(
  (select array_agg(option_id) from public.plan_choices), array['aaaaaaaa-0000-0000-0000-0000000000e1']::uuid[],
  'upsert: una sola fila con la nueva opción'
);
select lives_ok(
  format($$ select public.save_plan(%L, '[{"plan_date":"2026-11-02","meal":"lunch","option_id":null}]') $$,
    current_setting('test.hid_a')),
  'guarda option_id null'
);
select is((select count(*)::int from public.plan_choices), 0, 'option_id null borra la elección');

-- 10. Valida la forma del JSON
select throws_ok(
  format($$ select public.save_plan(%L, '{}') $$, current_setting('test.hid_a')),
  'P0001', 'invalid_choice', 'choices tiene que ser un array'
);

-- 11-12. La ausencia: un miembro de la casa sí; uno ajeno no
select lives_ok(
  format($$ insert into public.plan_away (household_id, plan_date, meal, user_id)
    values (%L, '2026-11-02', 'lunch', '11111111-1111-1111-1111-111111111111') $$, current_setting('test.hid_a')),
  'se marca fuera a otro miembro'
);
select throws_ok(
  format($$ insert into public.plan_away (household_id, plan_date, meal, user_id)
    values (%L, '2026-11-02', 'dinner', '33333333-3333-3333-3333-333333333333') $$, current_setting('test.hid_a')),
  '23503', null, 'no se marca fuera a alguien de otra casa (plan_away_member_fkey)'
);

-- 13. Una opción de otra casa no vale
select throws_ok(
  format($$ select public.save_plan(%L, '[{"plan_date":"2026-11-03","meal":"lunch","option_id":"cccccccc-0000-0000-0000-0000000000e1"}]') $$,
    current_setting('test.hid_a')),
  '23503', null, 'opción de otra casa (plan_choices_option_fkey)'
);

-- 14-18. Validaciones de create_cooking_batch
select throws_ok(
  format($$ select public.create_cooking_batch(%L, 'aaaaaaaa-0000-0000-0000-000000000001', '2026-11-02',
    '[{"plan_date":"2026-11-02","meal":"lunch"}]') $$, current_setting('test.hid_a')),
  'P0001', 'invalid_batch', 'una tanda necesita al menos dos comidas'
);
select throws_ok(
  format($$ select public.create_cooking_batch(%L, 'aaaaaaaa-0000-0000-0000-000000000002', '2026-11-02',
    '[{"plan_date":"2026-11-02","meal":"lunch"},{"plan_date":"2026-11-03","meal":"lunch"}]') $$, current_setting('test.hid_a')),
  'P0001', 'invalid_batch', 'el plato tiene que ser apto para tanda'
);
select throws_ok(
  format($$ select public.create_cooking_batch(%L, 'aaaaaaaa-0000-0000-0000-000000000001', '2026-11-03',
    '[{"plan_date":"2026-11-02","meal":"lunch"},{"plan_date":"2026-11-04","meal":"lunch"}]') $$, current_setting('test.hid_a')),
  'P0001', 'invalid_batch', 'no se cocina después de la primera comida'
);
select throws_ok(
  format($$ select public.create_cooking_batch(%L, 'aaaaaaaa-0000-0000-0000-000000000001', '2026-10-30',
    '[{"plan_date":"2026-11-02","meal":"lunch"},{"plan_date":"2026-11-04","meal":"lunch"}]') $$, current_setting('test.hid_a')),
  'P0001', 'invalid_batch', 'no se cocina más de dos días antes'
);
select throws_ok(
  format($$ select public.create_cooking_batch(%L, 'cccccccc-0000-0000-0000-000000000001', '2026-11-02',
    '[{"plan_date":"2026-11-02","meal":"lunch"},{"plan_date":"2026-11-03","meal":"lunch"}]') $$, current_setting('test.hid_a')),
  'P0001', 'invalid_batch', 'el plato de otra casa no vale'
);

-- 19-20. Tanda válida (cocina un día antes)
select lives_ok(
  format($$ select set_config('test.batch', public.create_cooking_batch(%L, 'aaaaaaaa-0000-0000-0000-000000000001', '2026-11-01',
    '[{"plan_date":"2026-11-02","meal":"lunch"},{"plan_date":"2026-11-03","meal":"lunch"}]')::text, true) $$,
    current_setting('test.hid_a')),
  'crea una tanda válida'
);
select is((select count(*)::int from public.cooking_batch_meals), 2, 'la tanda cubre dos comidas');

-- 21. Una comida solo está en una tanda
select throws_ok(
  format($$ select public.create_cooking_batch(%L, 'aaaaaaaa-0000-0000-0000-000000000001', '2026-11-02',
    '[{"plan_date":"2026-11-03","meal":"lunch"},{"plan_date":"2026-11-04","meal":"lunch"}]') $$, current_setting('test.hid_a')),
  '23505', null, 'una comida ya cubierta no entra en otra tanda (cooking_batch_meals_pkey)'
);

-- 22-23. Sacar una comida de una tanda de dos la deshace
select lives_ok(
  format($$ select public.save_plan(%L, '[]', '[{"plan_date":"2026-11-03","meal":"lunch"}]') $$, current_setting('test.hid_a')),
  'save_plan saca una comida de su tanda'
);
select is((select count(*)::int from public.cooking_batches), 0, 'la tanda con una sola comida desaparece');

-- Datos para las pruebas siguientes: otra tanda y una elección
select public.create_cooking_batch(current_setting('test.hid_a')::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', '2026-11-02',
  '[{"plan_date":"2026-11-02","meal":"lunch"},{"plan_date":"2026-11-03","meal":"lunch"}]');
select public.save_plan(current_setting('test.hid_a')::uuid,
  '[{"plan_date":"2026-11-04","meal":"lunch","option_id":"aaaaaaaa-0000-0000-0000-0000000000e2"}]');

-- 24. Borrar el plato de una tanda no se puede
select throws_ok(
  $$ delete from public.dishes where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  '23503', null, 'un plato con tanda no se borra (cooking_batches_dish_fkey)'
);

-- 25-28. Las tablas de elecciones y tandas no admiten escritura directa (solo las RPC)
select throws_ok(
  format($$ insert into public.plan_choices (household_id, plan_date, meal, option_id)
    values (%L, '2026-11-09', 'lunch', 'aaaaaaaa-0000-0000-0000-0000000000e1') $$, current_setting('test.hid_a')),
  '42501', null, 'un miembro no inserta elecciones directamente'
);
select throws_ok(
  $$ update public.plan_choices set option_id = 'aaaaaaaa-0000-0000-0000-0000000000e1' $$,
  '42501', null, 'un miembro no edita elecciones directamente'
);
select throws_ok(
  format($$ insert into public.cooking_batches (household_id, dish_id, cook_on)
    values (%L, 'aaaaaaaa-0000-0000-0000-000000000002', '2026-11-09') $$, current_setting('test.hid_a')),
  '42501', null, 'un miembro no inserta tandas directamente (se saltaría las reglas)'
);
select throws_ok(
  format($$ insert into public.cooking_batch_meals (household_id, batch_id, plan_date, meal)
    select %L, id, '2026-11-09', 'lunch' from public.cooking_batches limit 1 $$, current_setting('test.hid_a')),
  '42501', null, 'un miembro no inserta comidas de tanda directamente'
);

-- 29-38. save_plan valida la entrada antes de tocar nada
select throws_ok(
  format($$ select public.save_plan(%L, '[{"plan_date":"2026-11-05","meal":"dinner","option_id":"aaaaaaaa-0000-0000-0000-0000000000e1"}]') $$,
    current_setting('test.hid_a')),
  'P0001', 'invalid_choice', 'una opción de almuerzo no vale para una cena'
);
select throws_ok(
  format($$ select public.save_plan(%L, '[{"plan_date":"2026-11-05","meal":"brunch","option_id":null}]') $$, current_setting('test.hid_a')),
  'P0001', 'invalid_choice', 'una comida que no existe da invalid_choice, no un error de cast'
);
select throws_ok(
  format($$ select public.save_plan(%L, '[{"plan_date":"nada","meal":"lunch","option_id":null}]') $$, current_setting('test.hid_a')),
  'P0001', 'invalid_choice', 'una fecha inválida da invalid_choice'
);
select throws_ok(
  format($$ select public.save_plan(%L, '[{"meal":"lunch","option_id":null}]') $$, current_setting('test.hid_a')),
  'P0001', 'invalid_choice', 'una fecha nula no se cuela'
);
select throws_ok(
  format($$ select public.save_plan(%L, '[{"plan_date":"2026-11-05","meal":"lunch","option_id":null},{"plan_date":"2026-11-05","meal":"lunch","option_id":"aaaaaaaa-0000-0000-0000-0000000000e1"}]') $$,
    current_setting('test.hid_a')),
  'P0001', 'invalid_choice', 'la misma comida dos veces da invalid_choice (no 21000)'
);
select throws_ok(
  format($$ select public.save_plan(%L, '[{"plan_date":"2026-11-05","meal":"lunch","option_id":"no-es-un-uuid"}]') $$,
    current_setting('test.hid_a')),
  'P0001', 'invalid_choice', 'un option_id que no es uuid da invalid_choice'
);
select throws_ok(
  format($$ select public.save_plan(%L, (select jsonb_agg(jsonb_build_object('plan_date', date '2026-01-01' + g, 'meal', 'lunch', 'option_id', null))
    from generate_series(1, 101) g)) $$, current_setting('test.hid_a')),
  'P0001', 'invalid_choice', 'más de 100 elecciones'
);
select throws_ok(
  format($$ select public.save_plan(%L, '[]', '{"plan_date":"2026-11-02","meal":"lunch"}') $$, current_setting('test.hid_a')),
  'P0001', 'invalid_choice', 'dropped_batch_meals tiene que ser un array'
);
select throws_ok(
  format($$ select public.save_plan(%L, '[]', (select jsonb_agg(jsonb_build_object('plan_date', date '2026-01-01' + g, 'meal', 'lunch'))
    from generate_series(1, 101) g)) $$, current_setting('test.hid_a')),
  'P0001', 'invalid_choice', 'más de 100 comidas a sacar de tandas'
);
select throws_ok(
  format($$ select public.save_plan(%L, '[]', '[{"plan_date":"2026-11-02"}]') $$, current_setting('test.hid_a')),
  'P0001', 'invalid_choice', 'una comida a sacar sin meal'
);
select is((select count(*)::int from public.plan_choices), 1, 'ninguna de las llamadas inválidas ha guardado nada');

-- 39-42. create_cooking_batch valida las comidas
select throws_ok(
  format($$ select public.create_cooking_batch(%L, 'aaaaaaaa-0000-0000-0000-000000000001', '2026-11-05',
    '[{"plan_date":"2026-11-05","meal":"brunch"},{"plan_date":"2026-11-06","meal":"lunch"}]') $$, current_setting('test.hid_a')),
  'P0001', 'invalid_batch', 'una comida que no existe da invalid_batch'
);
select throws_ok(
  format($$ select public.create_cooking_batch(%L, 'aaaaaaaa-0000-0000-0000-000000000001', '2026-11-05',
    '[{"plan_date":"2026-11-05","meal":"lunch"},{"plan_date":"2026-11-05","meal":"lunch"}]') $$, current_setting('test.hid_a')),
  'P0001', 'invalid_batch', 'una comida repetida no se traduce como «ya está en otra tanda»'
);
select throws_ok(
  format($$ select public.create_cooking_batch(%L, 'aaaaaaaa-0000-0000-0000-000000000001', '2026-11-05',
    '[{"meal":"lunch"},{"plan_date":"2026-11-06","meal":"lunch"}]') $$, current_setting('test.hid_a')),
  'P0001', 'invalid_batch', 'una fecha nula en las comidas'
);
select throws_ok(
  format($$ select public.create_cooking_batch(%L, 'aaaaaaaa-0000-0000-0000-000000000001', '2026-01-01',
    (select jsonb_agg(jsonb_build_object('plan_date', date '2026-01-01' + g, 'meal', 'lunch')) from generate_series(1, 101) g)) $$,
    current_setting('test.hid_a')),
  'P0001', 'invalid_batch', 'más de 100 comidas en una tanda'
);

-- 43-45. save_plan solo revisa las tandas que pierden comidas
select public.create_cooking_batch(current_setting('test.hid_a')::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', '2026-11-05',
  '[{"plan_date":"2026-11-05","meal":"lunch"},{"plan_date":"2026-11-06","meal":"lunch"},{"plan_date":"2026-11-07","meal":"lunch"}]');
select public.save_plan(current_setting('test.hid_a')::uuid, '[]', '[{"plan_date":"2026-11-07","meal":"lunch"}]');
select is((select count(*)::int from public.cooking_batches), 2, 'una tanda que sigue con dos comidas se queda');
select public.save_plan(current_setting('test.hid_a')::uuid, '[]', '[{"plan_date":"2026-11-06","meal":"lunch"}]');
select is((select count(*)::int from public.cooking_batches), 1, 'la tanda que se queda con una desaparece y la otra no se toca');
select is((select count(*)::int from public.cooking_batch_meals), 2, 'quedan las dos comidas de la primera tanda');

-- 25-30. El intruso no ve ni escribe nada de la casa A
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.plan_choices), 0, 'intruso no ve elecciones');
select is((select count(*)::int from public.plan_away), 0, 'intruso no ve ausencias');
select is((select count(*)::int from public.cooking_batches), 0, 'intruso no ve tandas');
select is((select count(*)::int from public.cooking_batch_meals), 0, 'intruso no ve comidas de tanda');
select throws_ok(
  format($$ select public.save_plan(%L, '[]') $$, current_setting('test.hid_a')),
  'P0001', 'not_member', 'intruso no guarda el plan de otra casa'
);
select throws_ok(
  format($$ insert into public.plan_away (household_id, plan_date, meal, user_id)
    values (%L, '2026-11-05', 'lunch', '33333333-3333-3333-3333-333333333333') $$, current_setting('test.hid_a')),
  '42501', null, 'intruso no inserta ausencias en otra casa'
);
select throws_ok(
  format($$ select public.create_cooking_batch(%L, 'aaaaaaaa-0000-0000-0000-000000000001', '2026-11-02',
    '[{"plan_date":"2026-11-05","meal":"lunch"},{"plan_date":"2026-11-06","meal":"lunch"}]') $$, current_setting('test.hid_a')),
  'P0001', 'not_member', 'intruso no crea tandas en otra casa'
);
select throws_ok(
  format($$ insert into public.plan_choices (household_id, plan_date, meal, option_id)
    values (%L, '2026-11-09', 'lunch', 'aaaaaaaa-0000-0000-0000-0000000000e1') $$, current_setting('test.hid_a')),
  '42501', null, 'intruso no inserta elecciones directamente en otra casa'
);
select throws_ok(
  format($$ insert into public.cooking_batches (household_id, dish_id, cook_on)
    values (%L, 'aaaaaaaa-0000-0000-0000-000000000001', '2026-11-09') $$, current_setting('test.hid_a')),
  '42501', null, 'intruso no inserta tandas directamente en otra casa'
);
select throws_ok(
  format($$ select public.save_plan(%L, '[{"plan_date":"2026-11-05","meal":"brunch","option_id":null}]') $$, current_setting('test.hid_c')),
  'P0001', 'invalid_choice', 'el intruso en su casa también recibe invalid_choice con una comida inválida'
);
select lives_ok($$ delete from public.plan_away $$, 'el intruso borra ausencias sin tocar las de otra casa');

-- 31-32. anon no ejecuta las RPC
reset role;
select is((select count(*)::int from public.plan_away where household_id = current_setting('test.hid_a')::uuid), 1,
  'las ausencias de la casa A siguen ahí');
select ok(not has_function_privilege('anon', 'public.save_plan(uuid, jsonb, jsonb)', 'execute'), 'anon no ejecuta save_plan');
select ok(not has_function_privilege('anon', 'public.create_cooking_batch(uuid, uuid, date, jsonb)', 'execute'),
  'anon no ejecuta create_cooking_batch');

-- 33-34. Borrar la dieta se lleva sus elecciones
delete from public.diets where id = 'aaaaaaaa-0000-0000-0000-0000000000d1';
select is((select count(*)::int from public.plan_choices where household_id = current_setting('test.hid_a')::uuid), 0, 'borrar la dieta borra sus elecciones');
select is((select count(*)::int from public.cooking_batches where household_id = current_setting('test.hid_a')::uuid), 1, 'las tandas siguen (dependen del plato, no de la dieta)');

-- 35-37. Borrar la casa se lo lleva todo
delete from public.households where id = current_setting('test.hid_a')::uuid;
select is((select count(*)::int from public.plan_away where household_id = current_setting('test.hid_a')::uuid), 0,
  'borrar la casa borra las ausencias');
select is((select count(*)::int from public.cooking_batches where household_id = current_setting('test.hid_a')::uuid), 0,
  'borrar la casa borra las tandas');
select is((select count(*)::int from public.cooking_batch_meals where household_id = current_setting('test.hid_a')::uuid), 0,
  'borrar la casa borra las comidas de tanda');

select * from finish();
rollback;
