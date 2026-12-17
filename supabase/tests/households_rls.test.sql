begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

-- Usuarios de prueba
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'viewer@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

-- Admin crea su hogar
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select lives_ok($$ select public.create_household('Casa A', 'Daniel') $$, 'admin crea su hogar');
select throws_ok(
  $$ select public.create_household('Otra', 'Daniel') $$,
  'P0001', 'already_member', 'no se puede crear un segundo hogar'
);
select set_config('test.hid', (select id::text from public.households limit 1), true);
select throws_ok(
  $$ update public.household_members set role = 'viewer' where user_id = auth.uid() $$,
  'P0001', 'last_admin', 'el único admin no puede quitarse el rol'
);
select set_config('test.code', (select public.get_invite_code(id) from public.households limit 1), true);

-- La pareja se une como viewer
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok(
  format($$ select public.join_household(%L, 'Pareja') $$, current_setting('test.code')),
  'viewer se une con código'
);
select is(
  (select role::text from public.household_members where user_id = auth.uid()),
  'viewer', 'quien se une queda como viewer'
);
select is_empty(
  $$ update public.household_members set role = 'admin' where user_id = auth.uid() returning user_id $$,
  'viewer no se asciende a admin'
);
select is(
  (select count(*)::int from public.household_members),
  2, 'viewer ve a los dos miembros'
);
select is_empty(
  $$ update public.households set name = 'Hackeada' returning id $$,
  'viewer no edita el hogar'
);
select is(
  public.get_invite_code(current_setting('test.hid')::uuid),
  null, 'viewer no ve el código'
);

-- Una persona ajena no ve nada
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is_empty($$ select id from public.households $$, 'intruso no ve hogares ajenos');
select is_empty($$ select user_id from public.household_members $$, 'intruso no ve miembros ajenos');
select throws_ok(
  $$ select public.join_household('NOEXISTE', 'X') $$,
  'P0001', 'invalid_code', 'un código inexistente se rechaza'
);
select throws_ok(
  format($$ select public.join_household(%L, 'X') $$, current_setting('test.code')),
  'P0001', 'household_full', 'un hogar con dos personas está lleno'
);
select throws_ok(
  $$ insert into public.household_members (household_id, user_id, role, display_name)
     values (current_setting('test.hid')::uuid, auth.uid(), 'admin', 'X') $$,
  '42501', null, 'nadie inserta miembros directamente'
);

select * from finish();
rollback;
