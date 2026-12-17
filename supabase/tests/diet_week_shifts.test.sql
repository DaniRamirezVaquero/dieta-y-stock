begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

-- Fechas relativas a hoy (fecha de Madrid, como la RPC): m0 = lunes de esta semana, m1 y m2 los dos siguientes.
-- Las semanas pasadas no se pueden cambiar, así que nada puede quedar fijo en el calendario.
select set_config('test.m0', ((now() at time zone 'Europe/Madrid')::date
  - (extract(isodow from (now() at time zone 'Europe/Madrid')::date)::int - 1))::text, true);
select set_config('test.m1', (current_setting('test.m0')::date + 7)::text, true);
select set_config('test.m2', (current_setting('test.m0')::date + 14)::text, true);
select set_config('test.past', (current_setting('test.m0')::date - 7)::text, true);
select set_config('test.not_monday', (current_setting('test.m1')::date + 2)::text, true);

-- SQL de una llamada a set_diet_week; week es texto SQL («2::smallint» o «null»).
create function pg_temp.sql_for(hid text, diet text, monday text, week text) returns text language sql as $$
  select format('select public.set_diet_week(%L, %L, %L, %s)', hid, diet, monday, week);
$$;
-- Atajo para la casa A: diet y monday son nombres de variables de test.
create function pg_temp.a(diet text, monday text, week text) returns text language sql as $$
  select pg_temp.sql_for(current_setting('test.hid_a'), current_setting(diet), current_setting(monday), week);
$$;

-- Dieta mínima: un desayuno «todos los días». La 1 empieza en miércoles de esta semana para probar que el lunes
-- de su semana (m0) vale como primer cambio.
create function pg_temp.payload(k int, start text, weeks int) returns jsonb language sql as $$
  select jsonb_build_object(
    'foods', jsonb_build_array(jsonb_build_object('id', ('0000000' || k || '-0000-0000-0000-000000000001')::uuid,
      'name', 'Pan ' || k, 'category', 'other', 'kcal_100g', 250, 'protein_100g', 8, 'carbs_100g', 50,
      'fat_100g', 2, 'default_store', 'other', 'default_location', 'pantry', 'is_pantry_staple', true)),
    'units', '[]'::jsonb,
    'dishes', '[]'::jsonb,
    'diet', jsonb_build_object('name', 'Dieta ' || k, 'starts_on', start, 'first_meal', 'breakfast',
      'rotation_weeks', weeks, 'slots', jsonb_build_array(
        jsonb_build_object('id', ('0000000' || k || '-0000-0000-0000-000000000002')::uuid, 'meal', 'breakfast',
          'week', null, 'weekday', null, 'is_free', false, 'options', jsonb_build_array(jsonb_build_object(
            'id', ('0000000' || k || '-0000-0000-0000-000000000003')::uuid, 'name', 'Tostada',
            'items', jsonb_build_array(jsonb_build_object(
              'food_id', ('0000000' || k || '-0000-0000-0000-000000000001')::uuid, 'amount', 50))))))));
$$;

-- Casa A (admin + pareja) y casa C (intruso)
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid_a', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(current_setting('test.hid_a')::uuid), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);

-- Dos dietas en la casa A: diet1 de 2 semanas (empieza un miércoles) y diet2 de 1 semana (empieza en m2)
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select public.import_diet(current_setting('test.hid_a')::uuid, pg_temp.payload(1, (current_setting('test.m0')::date + 2)::text, 2));
select public.import_diet(current_setting('test.hid_a')::uuid, pg_temp.payload(2, current_setting('test.m2'), 1));
select set_config('test.diet1', (select id::text from public.diets where name = 'Dieta 1'), true);
select set_config('test.diet2', (select id::text from public.diets where name = 'Dieta 2'), true);

-- 1-2. Un miembro (la pareja, no solo el admin) guarda un cambio y lo ve
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok(pg_temp.a('test.diet1', 'test.m1', '2::smallint'), 'un miembro guarda un cambio de semana');
select is(
  (select week::int from public.diet_week_shifts where from_monday = current_setting('test.m1')::date), 2,
  'el cambio queda con su semana'
);

-- 3-4. Repetir en el mismo lunes actualiza, no duplica
select lives_ok(pg_temp.a('test.diet1', 'test.m1', '1::smallint'), 'repetir el lunes actualiza el cambio');
select is(
  (select array_agg(week::int) from public.diet_week_shifts where from_monday = current_setting('test.m1')::date),
  array[1], 'sigue una sola fila, con la semana nueva'
);

-- 5-7. week null borra el cambio; quitar uno que no existe no falla
select lives_ok(pg_temp.a('test.diet1', 'test.m1', 'null'), 'null quita el cambio');
select is((select count(*)::int from public.diet_week_shifts), 0, 'ya no queda ninguna fila');
select lives_ok(pg_temp.a('test.diet1', 'test.m1', 'null'), 'quitar un cambio que no existe no falla');

-- 8. Un día que no es lunes
select throws_ok(pg_temp.a('test.diet1', 'test.not_monday', '1::smallint'), 'P0001', 'invalid_week', 'una fecha que no es lunes no vale');

-- 9-10. Las semanas pasadas no se cambian, ni para poner ni para quitar un cambio
select throws_ok(pg_temp.a('test.diet1', 'test.past', '1::smallint'), 'P0001', 'invalid_week', 'un lunes anterior a esta semana no vale');
select throws_ok(pg_temp.a('test.diet1', 'test.past', 'null'), 'P0001', 'invalid_week', 'tampoco para quitar un cambio de una semana pasada');

-- 11-12. Anterior a la semana de inicio no vale (diet2 empieza en m2); el lunes de la semana en curso sí,
-- aunque diet1 empiece en miércoles
select throws_ok(pg_temp.a('test.diet2', 'test.m1', '1::smallint'), 'P0001', 'invalid_week', 'un lunes anterior a la semana de inicio no vale');
select lives_ok(
  pg_temp.a('test.diet1', 'test.m0', '2::smallint'),
  'el lunes de esta semana vale aunque la dieta empiece en miércoles'
);

-- 13-17. La semana tiene que existir en la rotación y no ser nula; el lunes tampoco
select throws_ok(pg_temp.a('test.diet1', 'test.m1', '3::smallint'), 'P0001', 'invalid_week', 'semana 3 en una dieta de 2 semanas');
select throws_ok(pg_temp.a('test.diet2', 'test.m2', '2::smallint'), 'P0001', 'invalid_week', 'semana 2 en una dieta de 1 semana');
select throws_ok(pg_temp.a('test.diet1', 'test.m1', '0::smallint'), 'P0001', 'invalid_week', 'la semana 0 no vale');
select throws_ok(pg_temp.a('test.diet1', 'test.m1', '5::smallint'), 'P0001', 'invalid_week', 'la semana 5 no vale');
select throws_ok(
  format('select public.set_diet_week(%L, %L, null, 1::smallint)', current_setting('test.hid_a'), current_setting('test.diet1')),
  'P0001', 'invalid_week', 'un lunes nulo no vale'
);

-- 18. Sin sesión no se puede ni llamar
select set_config('role', 'anon', true);
select throws_ok(pg_temp.a('test.diet1', 'test.m1', '1::smallint'), '42501', null, 'anon no puede ejecutar la RPC');

-- 19-20. El intruso: con la casa A no es miembro; con la suya no encuentra la dieta de A
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok(pg_temp.a('test.diet1', 'test.m1', '1::smallint'), 'P0001', 'not_member', 'el intruso no es de la casa A');
select throws_ok(
  pg_temp.sql_for(current_setting('test.hid_c'), current_setting('test.diet1'), current_setting('test.m1'), '1::smallint'),
  'P0001', 'not_found', 'la dieta de A no existe para la casa C'
);

-- 21. El intruso no ve los cambios de A
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.set_diet_week(
  current_setting('test.hid_a')::uuid, current_setting('test.diet1')::uuid, current_setting('test.m1')::date, 2::smallint);
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.diet_week_shifts), 0, 'el intruso no ve cambios de otra casa');

-- 22-24. Nadie escribe directamente en la tabla
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select throws_ok(
  format($$ insert into public.diet_week_shifts (household_id, diet_id, from_monday, week) values (%L, %L, %L, 1) $$,
    current_setting('test.hid_a'), current_setting('test.diet1'), current_setting('test.m2')),
  '42501', null, 'insert directo sin permiso'
);
select throws_ok(
  $$ update public.diet_week_shifts set week = 1 $$, '42501', null, 'update directo sin permiso'
);
select throws_ok(
  $$ delete from public.diet_week_shifts $$, '42501', null, 'delete directo sin permiso'
);

-- 25. Los miembros sí ven los cambios de su casa (el de m0 y el de m1)
select is((select count(*)::int from public.diet_week_shifts), 2, 'la pareja ve los cambios de su casa');

-- 26-27. Borrar la dieta borra sus cambios (cascada)
select lives_ok(
  format($$ delete from public.diets where id = %L $$, current_setting('test.diet1')),
  'un miembro borra la dieta'
);
select is((select count(*)::int from public.diet_week_shifts), 0, 'sus cambios de semana se borran en cascada');

-- 28-29. Borrar la casa en cascada no choca con las FK
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.import_diet(current_setting('test.hid_a')::uuid, pg_temp.payload(3, (current_setting('test.m0')::date + 2)::text, 2));
select public.set_diet_week(
  current_setting('test.hid_a')::uuid, (select id from public.diets where name = 'Dieta 3'), current_setting('test.m0')::date, 2::smallint);
select is((select count(*)::int from public.diet_week_shifts), 1, 'hay un cambio en la dieta nueva');
reset role;
select lives_ok(
  format($$ delete from public.households where id = %L $$, current_setting('test.hid_a')),
  'borrar una casa con cambios de semana funciona en cascada'
);

-- 30. Y no queda nada
-- Filtrado por la casa: la base local puede tener cambios de semana de los E2E.
select is(
  (select count(*)::int from public.diet_week_shifts where household_id = current_setting('test.hid_a')::uuid),
  0, 'no queda ningún cambio huérfano'
);

select * from finish();
rollback;
