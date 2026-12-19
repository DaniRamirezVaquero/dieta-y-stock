-- Fase 26 A2: borrador de dieta que deja el agente por el MCP.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  -- request.jwt.claim.sub lo deja la RPC del MCP dentro de esta transacción de prueba (en producción, cada RPC es la suya).
  select set_config('request.jwt.claim.sub', uid::text, true),
         set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select public.create_household('Casa C', 'Intruso');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid()), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');

-- 1. Un usuario normal no deja borradores por esa vía
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(format($f$select public.mcp_save_diet_draft('11111111-1111-1111-1111-111111111111', %L, '{"a":1}')$f$, pg_temp.hid()),
  '42501', null, 'un usuario normal no ejecuta la RPC del MCP');
select throws_ok(format($f$insert into public.diet_import_drafts (household_id, text, created_by) values (%L, 'x', gen_random_uuid())$f$, pg_temp.hid()),
  '42501', null, 'ni escribe en la tabla');

-- 3-5. El MCP deja el borrador; otro lo sustituye; queda auditado
reset role;
select set_config('role', 'service_role', true);
select lives_ok(format($f$select public.mcp_save_diet_draft('11111111-1111-1111-1111-111111111111', %L, '{"version":1}')$f$, pg_temp.hid()),
  'el MCP deja un borrador');
select lives_ok(format($f$select public.mcp_save_diet_draft('22222222-2222-2222-2222-222222222222', %L, '{"version":1,"x":2}')$f$, pg_temp.hid()),
  'otro borrador lo sustituye');
select is((select count(*)::int from public.diet_import_drafts), 1, 'solo hay uno por casa');
select throws_ok(format($f$select public.mcp_save_diet_draft('33333333-3333-3333-3333-333333333333', %L, '{}')$f$, pg_temp.hid()),
  'P0001', 'not_member', 'quien no es de la casa no deja nada');

-- 7-9. Los miembros lo ven y lo descartan; el intruso no ve nada
reset role;
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select is((select count(*)::int from public.diet_import_drafts), 1, 'la pareja ve el borrador');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.diet_import_drafts), 0, 'el intruso no ve nada');
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok($$ delete from public.diet_import_drafts $$, 'un miembro lo descarta');

select * from finish();
rollback;
