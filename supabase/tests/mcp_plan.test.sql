-- Gestionar el plan por el MCP (#476): ausencias y reglas semanales. Solo service_role ejecuta las RPC, que actúan como
-- la persona del token y repiten los permisos de la app.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'Europe/Madrid')::date $$;
create function pg_temp.entry(uid text, d date, by_rule boolean default false) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('plan_date', d, 'meal', 'dinner', 'user_id', uid, 'by_rule', by_rule))
$$;

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select public.create_household('Casa C', 'Intruso');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Admin')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid()), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');

-- Nadie salvo service_role las ejecuta
select throws_ok(format($f$select public.mcp_set_away('22222222-2222-2222-2222-222222222222', %L, true, %L)$f$,
  pg_temp.hid(), pg_temp.entry('22222222-2222-2222-2222-222222222222', pg_temp.today())), '42501', null, 'un usuario no marca por el MCP');
select throws_ok(format($f$select public.mcp_away_rule('22222222-2222-2222-2222-222222222222', %L, 'quitar', gen_random_uuid())$f$,
  pg_temp.hid()), '42501', null, 'ni toca reglas');

reset role;
select set_config('role', 'service_role', true);

-- Ausencias
select is(jsonb_array_length(public.mcp_set_away('22222222-2222-2222-2222-222222222222', pg_temp.hid(), true,
  pg_temp.entry('11111111-1111-1111-1111-111111111111', pg_temp.today() + 1))), 1, 'marca a la otra persona, como en la app');
select is(jsonb_array_length(public.mcp_set_away('22222222-2222-2222-2222-222222222222', pg_temp.hid(), true,
  pg_temp.entry('11111111-1111-1111-1111-111111111111', pg_temp.today() + 1))), 0, 'repetir no cambia nada');
select throws_ok(format($f$select public.mcp_set_away('11111111-1111-1111-1111-111111111111', %L, true, %L)$f$,
  pg_temp.hid(), pg_temp.entry('11111111-1111-1111-1111-111111111111', pg_temp.today() - 3)), 'P0001', 'invalid_away', 'no toca el pasado');
select throws_ok(format($f$select public.mcp_set_away('11111111-1111-1111-1111-111111111111', %L, true, %L)$f$,
  pg_temp.hid(), pg_temp.entry('33333333-3333-3333-3333-333333333333', pg_temp.today())), 'P0001', 'invalid_away', 'ni a quien no es de la casa');
select throws_ok(format($f$select public.mcp_set_away('33333333-3333-3333-3333-333333333333', %L, true, %L)$f$,
  pg_temp.hid(), pg_temp.entry('11111111-1111-1111-1111-111111111111', pg_temp.today())), 'P0001', 'not_member', 'el intruso no marca');
select is(jsonb_array_length(public.mcp_set_away('11111111-1111-1111-1111-111111111111', pg_temp.hid(), false,
  pg_temp.entry('11111111-1111-1111-1111-111111111111', pg_temp.today() + 1))), 1, 'quita lo marcado');
select is((select count(*)::int from public.plan_away where household_id = pg_temp.hid()), 0, 'y no queda nada');

-- Reglas: cada persona las suyas; el admin, las de cualquiera
select throws_ok(format($f$select public.mcp_away_rule('22222222-2222-2222-2222-222222222222', %L, 'crear', null,
  '11111111-1111-1111-1111-111111111111', 'lunch', '{1}', %L)$f$, pg_temp.hid(), pg_temp.today()), 'P0001', 'not_allowed',
  'quien no es admin no crea reglas de la otra persona');
select set_config('test.rule', public.mcp_away_rule('11111111-1111-1111-1111-111111111111', pg_temp.hid(), 'crear', null,
  '11111111-1111-1111-1111-111111111111', 'lunch', '{1}', pg_temp.today()) ->> 'id', true);
select throws_ok(format($f$select public.mcp_away_rule('22222222-2222-2222-2222-222222222222', %L, 'quitar', %L)$f$,
  pg_temp.hid(), current_setting('test.rule')), 'P0001', 'not_allowed', 'ni las quita');
select is(public.mcp_away_rule('11111111-1111-1111-1111-111111111111', pg_temp.hid(), 'quitar',
  current_setting('test.rule')::uuid) ->> 'action', 'deleted', 'sin empezar se borra');

reset role;
insert into public.plan_away_rules (household_id, user_id, meal, weekdays, starts_on)
values (pg_temp.hid(), '22222222-2222-2222-2222-222222222222', 'dinner', '{1,2}', pg_temp.today() - 30);
select set_config('test.old', (select id::text from public.plan_away_rules where household_id = pg_temp.hid()), true);
select set_config('role', 'service_role', true);

select is(public.mcp_away_rule('11111111-1111-1111-1111-111111111111', pg_temp.hid(), 'quitar',
  current_setting('test.old')::uuid) ->> 'action', 'ended', 'el admin termina la de la otra persona');
select is((select ends_on from public.plan_away_rules where id = current_setting('test.old')::uuid), pg_temp.today() - 1,
  'termina ayer: lo pasado no cambia');
select throws_ok(format($f$select public.mcp_away_rule('11111111-1111-1111-1111-111111111111', %L, 'crear', null,
  '11111111-1111-1111-1111-111111111111', 'lunch', '{1}', %L)$f$, pg_temp.hid(), pg_temp.today() - 1), 'P0001', 'invalid_rule',
  'una regla nueva empieza hoy o después');
select is((select count(*)::int from public.mcp_audit where household_id = pg_temp.hid()
  and tool in ('marcar_fuera', 'quitar_fuera')), 2, 'las ausencias quedan auditadas, sin lo que no cambió');
select is((select count(*)::int from public.mcp_audit where household_id = pg_temp.hid() and tool = 'regla_fuera'), 3,
  'las reglas también');

select * from finish();
rollback;
