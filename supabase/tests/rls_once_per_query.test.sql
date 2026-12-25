begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'otra-casa@test.local'),
  ('44444444-4444-4444-4444-444444444444', 'lector@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.superuser() returns void language sql as $$
  select set_config('role', 'none', true);
$$;
create function pg_temp.house(letter text) returns uuid language sql as $$
  select current_setting('test.house_' || letter)::uuid
$$;

-- Tablas de la casa que la app puede leer, con las filas de una casa que ve quien pregunta.
create function pg_temp.visible(house uuid) returns table (tbl text, n bigint) language plpgsql as $$
begin
  for tbl in
    select c.relname from pg_class c
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'household_id' and not a.attisdropped
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v')
      and has_column_privilege('authenticated', c.oid, a.attnum, 'select')
    order by 1
  loop
    execute format('select count(*) from public.%I where household_id = $1', tbl) into n using house;
    return next;
  end loop;
end;
$$;

-- Dos casas con catálogo, stock, medidas y perfil, y un lector sin casa.
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.house_b', public.create_household('Casa B', 'Otra')::text, true);
select public.load_starter_catalog(pg_temp.house('b'));
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.house_a', public.create_household('Casa A', 'Admin')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.house('a')), true);
select public.load_starter_catalog(pg_temp.house('a'));
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
insert into public.body_measurements (household_id, user_id, measured_on, weight_kg)
  values (pg_temp.house('a'), auth.uid(), '2026-12-10', 61);
select public.add_stock(pg_temp.house('a'), jsonb_build_object('kind', 'purchase', 'location', 'pantry', 'quantity', 500,
  'food_id', (select id from public.foods where household_id = pg_temp.house('a') order by name limit 1)));
select public.create_reader_invite();
select set_config('test.token', (select token from public.reader_links), true);
select pg_temp.login('44444444-4444-4444-4444-444444444444');
select public.accept_reader_invite(current_setting('test.token'), 'Lector');

-- 1-4. La función: su casa, lista vacía para quien no tiene, y nada para anon.
select is(private.my_household_ids(), '{}'::uuid[], 'el lector no tiene casa: lista vacía, no null');
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select is(private.my_household_ids(), array[pg_temp.house('a')], 'cada miembro recibe solo su casa');
select pg_temp.superuser();
select ok(not has_function_privilege('anon', 'private.my_household_ids()', 'execute'), 'anon no puede llamarla');
select ok(has_function_privilege('authenticated', 'private.my_household_ids()', 'execute'), 'con sesión sí');

-- 5-6. Ninguna política de lectura vuelve a comprobar la casa fila a fila (tampoco en tablas futuras).
select is_empty(
  $$ select tablename, policyname from pg_policies
     where schemaname = 'public' and cmd in ('SELECT', 'ALL') and qual ~ 'is_household_member|can_edit_person' $$,
  'leer no llama a una función por fila');
select is_empty(
  $$ select c.relname from pg_class c
     join pg_attribute a on a.attrelid = c.oid and a.attname = 'household_id' and not a.attisdropped
     where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
       and has_column_privilege('authenticated', c.oid, a.attnum, 'select')
       and (not c.relrowsecurity or not exists (
         select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname and p.cmd = 'SELECT')) $$,
  'toda tabla de la casa que se puede leer tiene RLS y política de lectura');

-- Lo que hay de verdad en la casa A, sin RLS.
create temp table real_rows as select * from pg_temp.visible(pg_temp.house('a'));
grant select on real_rows to authenticated;
select cmp_ok((select count(*) from real_rows where n > 0 and tbl in
  ('foods', 'food_units', 'dishes', 'dish_ingredients', 'stock_items', 'stock_movements', 'stock_levels',
   'body_measurements', 'household_members', 'reader_links')), '=', 10::bigint,
  'la casa A tiene datos en las tablas que se comprueban');

-- 8-10. Un miembro ve todo lo compartido de su casa y nada de la otra.
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select results_eq(
  $$ select tbl, n from pg_temp.visible(pg_temp.house('a')) $$, $$ select tbl, n from real_rows $$,
  'un miembro ve todas las filas de su casa');
select is_empty($$ select * from pg_temp.visible(pg_temp.house('b')) where n > 0 $$, 'y ninguna de otra casa');
select results_eq($$ select id from public.households $$, $$ select pg_temp.house('a') $$, 'solo ve su casa');

-- 11. Lo personal sigue siendo de cada cual, aunque sean de la misma casa.
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is_empty($$ select 1 from public.reader_links $$, 'el admin no ve el lector de su pareja');

-- 12-16. Desde otra casa no se ve ni se toca nada.
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is_empty($$ select * from pg_temp.visible(pg_temp.house('a')) where n > 0 $$, 'otra casa no ve ninguna fila');
select is_empty(
  $$ update public.foods set name = 'Robado' where household_id = pg_temp.house('a') returning id $$, 'ni la cambia');
select is_empty(
  $$ delete from public.body_measurements where household_id = pg_temp.house('a') returning id $$, 'ni la borra');
select throws_ok(
  $$ insert into public.dishes (household_id, name) values (pg_temp.house('a'), 'Intruso') $$, '42501', null,
  'ni crea nada en ella');
select throws_ok(
  $$ update public.foods set household_id = pg_temp.house('a') where household_id = pg_temp.house('b') $$, '42501', null,
  'ni le pasa lo suyo');

-- 17-19. El nutricionista: por la API no lee ninguna tabla de la casa (su informe va por la función `reader`).
select pg_temp.login('44444444-4444-4444-4444-444444444444');
select is_empty($$ select * from pg_temp.visible(pg_temp.house('a')) where n > 0 $$, 'el lector no lee tablas');
select is_empty($$ select id from public.households $$, 'ni ve la casa');
select results_eq($$ select person_name, active from public.my_reader_access() $$, $$ values ('Pareja', true) $$,
  'y conserva su acceso al informe');

-- 20. La salida de la casa corta la lectura al momento.
select pg_temp.superuser();
delete from public.household_members where user_id = '22222222-2222-2222-2222-222222222222';
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select is_empty($$ select * from pg_temp.visible(pg_temp.house('a')) where n > 0 $$, 'quien sale de la casa deja de verla');

select * from finish();
rollback;
