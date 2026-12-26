begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.food(n text) returns uuid language sql as $$
  insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g,
    default_store, default_location)
  values (current_setting('test.hid')::uuid, n, 'other', 20, 2, 2, 0, 'mercadona', 'fridge') returning id
$$;
create function pg_temp.save(who text, food text, sub text) returns text language sql as $$
  select format($q$insert into public.food_exclusions (household_id, user_id, food_id, substitute_food_id)
    values (%L, %L, %L, %L)$q$, current_setting('test.hid'), who, current_setting('test.' || food),
    case when sub is null then null else current_setting('test.' || sub) end)
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid()), true);
select set_config('test.a', pg_temp.food('Espárragos')::text, true);
select set_config('test.b', pg_temp.food('Calabacín')::text, true);
select set_config('test.c', pg_temp.food('Brócoli')::text, true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Ana');

select lives_ok(pg_temp.save('22222222-2222-2222-2222-222222222222', 'a', 'b'), 'cada persona apunta lo suyo');
select throws_ok(pg_temp.save('11111111-1111-1111-1111-111111111111', 'a', null), '42501', null, 'no apunta por la otra');
select throws_ok(pg_temp.save('22222222-2222-2222-2222-222222222222', 'c', 'c'), '23514', null, 'el sustituto es otro alimento');
select is((select count(*)::int from public.food_exclusions), 1, 'la ve');

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is((select count(*)::int from public.food_exclusions), 1, 'la casa ve lo de la otra persona');
select lives_ok(pg_temp.save('22222222-2222-2222-2222-222222222222', 'c', null), 'el admin apunta por otra persona, sin sustituto');
select throws_ok($$delete from public.foods where id = current_setting('test.b')::uuid$$, '23503', null,
  'no se borra un alimento que es el sustituto de alguien');
select lives_ok($$delete from public.foods where id = current_setting('test.c')::uuid$$, 'sí el que alguien no come');
select is((select count(*)::int from public.food_exclusions), 1, 'y su exclusión se va con él');

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.food_exclusions), 0, 'fuera de la casa no se ve nada');
select throws_ok(pg_temp.save('33333333-3333-3333-3333-333333333333', 'b', null), '42501', null, 'ni se escribe en ella');
select is_empty($$delete from public.food_exclusions returning 1$$, 'ni se borra');

select pg_temp.login('22222222-2222-2222-2222-222222222222');
select isnt_empty($$update public.food_exclusions set substitute_food_id = null returning 1$$, 'cambia la suya');
select isnt_empty($$delete from public.food_exclusions returning 1$$, 'y la quita');

select * from finish();
rollback;
