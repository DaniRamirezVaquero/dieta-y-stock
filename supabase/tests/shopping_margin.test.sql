begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid()), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');

select is((select shopping_margin_pct from public.households where id = pg_temp.hid()), 5::smallint, 'el margen por defecto es 5');
select is(public.set_shopping_margin(pg_temp.hid(), 12), 12::smallint, 'un miembro no admin lo cambia');
select is((select shopping_margin_pct from public.households where id = pg_temp.hid()), 12::smallint, 'se guarda');
select lives_ok(format('select public.set_shopping_margin(%L, 0)', pg_temp.hid()), '0 es válido');
select throws_ok(format('select public.set_shopping_margin(%L, 20)', current_setting('test.hid_c')), 'not_member', 'otro hogar no puede');
select throws_ok(format('select public.set_shopping_margin(%L, 21)', pg_temp.hid()), 'invalid_margin', '21 no vale');
select throws_ok(format('select public.set_shopping_margin(%L, -1)', pg_temp.hid()), 'invalid_margin', '-1 no vale');

select set_config('role', 'anon', true);
select throws_ok(format('select public.set_shopping_margin(%L, 5)', pg_temp.hid()), '42501', null, 'anon no puede ejecutarla');

select * from finish();
rollback;
