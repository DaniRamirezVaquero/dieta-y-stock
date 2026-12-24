begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'lector@test.local'),
  ('44444444-4444-4444-4444-444444444444', 'otro@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.anon() returns void language sql as $$
  select set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('role', 'anon', true);
$$;
create function pg_temp.superuser() returns void language sql as $$
  select set_config('role', 'none', true);
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Admin')::text, true);
select set_config('test.code', public.get_invite_code(current_setting('test.hid')::uuid), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');

-- La marca de visita la pone la propia persona en su medida.
insert into public.body_measurements (household_id, user_id, measured_on, weight_kg)
  values (current_setting('test.hid')::uuid, auth.uid(), '2026-12-10', 61);
select is((select visit from public.body_measurements), false, 'una medida no es visita si no se marca');
select lives_ok($$ update public.body_measurements set visit = true $$, 'la persona marca la visita');

-- Invitar.
select lives_ok($$ select public.create_reader_invite() $$, 'cada persona invita a su lector, sin ser admin');
select set_config('test.old', (select token from public.reader_links), true);
select lives_ok($$ select public.create_reader_invite() $$, 'crear otro enlace anula el pendiente');
select is((select count(*) from public.reader_links), 1::bigint, 'solo queda un enlace pendiente');
select set_config('test.token', (select token from public.reader_links), true);
select isnt(current_setting('test.token'), current_setting('test.old'), 'el enlace nuevo es otro');
select cmp_ok((select expires_at - created_at from public.reader_links), '=', interval '7 days', 'caduca a los 7 días');
select throws_ok(
  $$ update public.reader_links set expires_at = now() + interval '1 year' $$, '42501', null, 'el enlace no se edita a mano');
select throws_ok(
  format($$ insert into public.reader_links (household_id, user_id) values (%L, auth.uid()) $$, current_setting('test.hid')),
  '42501', null, 'ni se crea sin la RPC');

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is_empty($$ select 1 from public.reader_links $$, 'ni el admin ve la invitación de otra persona');
select public.cancel_reader_invite();

-- El enlace, sin cuenta.
select pg_temp.anon();
select is(public.reader_invite_status(current_setting('test.token')), '{"status":"open","person":"Pareja"}'::jsonb,
  'con el enlace vigente se ve quién invita (y otra persona no lo puede anular)');
select is(public.reader_invite_status(current_setting('test.old')), '{"status":"invalid"}'::jsonb, 'el anulado no vale');
select throws_ok($$ select * from public.reader_links $$, '42501', null, 'sin sesión no se lee la tabla');
select throws_ok($$ select public.accept_reader_invite('x', 'X') $$, '42501', null, 'sin sesión no se acepta');

-- Aceptar.
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(format($$ select public.accept_reader_invite(%L, 'Yo') $$, current_setting('test.token')),
  'P0001', 'already_member', 'alguien de una casa no puede ser lector');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok($$ select public.create_reader_invite() $$, 'P0001', 'not_member', 'quien no tiene casa no invita');
select lives_ok(format($$ select public.accept_reader_invite(%L, ' El lector ') $$, current_setting('test.token')),
  'el lector acepta con su cuenta');
select lives_ok(format($$ select public.accept_reader_invite(%L, 'El lector') $$, current_setting('test.token')),
  'repetirlo con la misma cuenta no falla');
select results_eq($$ select person_name, active from public.my_reader_access() $$, $$ values ('Pareja', true) $$,
  'el lector tiene acceso a quien le invitó');
select pg_temp.login('44444444-4444-4444-4444-444444444444');
select throws_ok(format($$ select public.accept_reader_invite(%L, 'Otro') $$, current_setting('test.token')),
  'P0001', 'invite_used', 'el enlace es de un solo uso');
select is(public.reader_invite_status(current_setting('test.token')), '{"status":"used"}'::jsonb, 'y se dice que ya se usó');

-- El lector no lee ni escribe NINGUNA tabla de la casa: todo lo que ve se lo da la Edge Function.
select pg_temp.superuser();
create function pg_temp.readable_household_tables() returns setof text language plpgsql as $$
declare t text; n bigint;
begin
  for t in
    select c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'household_id' and not a.attisdropped
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v')
      and has_any_column_privilege('authenticated', c.oid, 'select')
  loop
    begin
      execute format('select count(household_id) from public.%I', t) into n;
    exception when insufficient_privilege then n := 0;
    end;
    if n > 0 then return next t; end if;
  end loop;
end;
$$;
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select isnt_empty($$ select pg_temp.readable_household_tables() $$, 'la persona sí lee las tablas de su casa');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is_empty($$ select pg_temp.readable_household_tables() $$, 'el lector no lee ninguna tabla de la casa');
select is_empty($$ select id, name from public.households $$, 'ni el hogar');
select throws_ok(
  format($$ insert into public.body_measurements (household_id, user_id, measured_on, weight_kg)
    values (%L, '22222222-2222-2222-2222-222222222222', '2026-12-11', 60) $$, current_setting('test.hid')),
  '42501', null, 'el lector no apunta medidas');
select is_empty($$ update public.body_measurements set weight_kg = 50 returning 1 $$, 'ni las cambia');
select is_empty($$ delete from public.body_measurements returning 1 $$, 'ni las borra');
select throws_ok(
  format($$ insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g)
    values (%L, 'X', 'other', 1, 1, 1, 1) $$, current_setting('test.hid')),
  '42501', null, 'ni toca el catálogo');

-- Quitar y deshacer: solo quien invitó.
select set_config('test.link', (select link_id::text from public.my_reader_access()), true);
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select public.revoke_reader(current_setting('test.link')::uuid);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select results_eq($$ select reader_name, reader_email, revoked_at is null from public.reader_links $$,
  $$ values ('El lector', 'lector@test.local', true) $$, 'otra persona no quita el acceso; quien invita ve a su lector');
select throws_ok($$ select public.create_reader_invite() $$, 'P0001', 'reader_exists', 'un solo lector por persona');
select public.revoke_reader(current_setting('test.link')::uuid);
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select results_eq($$ select person_name, active from public.my_reader_access() $$, $$ values ('Pareja', false) $$,
  'al quitarlo, el lector deja de tener acceso');
select throws_ok(format($$ select public.accept_reader_invite(%L, 'El lector') $$, current_setting('test.token')),
  'P0001', 'invite_used', 'y no vuelve a entrar con el mismo enlace');
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok(format($$ select public.restore_reader(%L) $$, current_setting('test.link')), '«Deshacer» lo devuelve');
select public.revoke_reader(current_setting('test.link')::uuid);
select lives_ok($$ select public.create_reader_invite() $$, 'tras quitarlo se puede invitar a otra persona');
select throws_ok(format($$ select public.restore_reader(%L) $$, current_setting('test.link')),
  'P0001', 'reader_exists', 'con otra invitación en marcha ya no se deshace');

-- Caducidad.
select set_config('test.token', (select token from public.reader_links where accepted_at is null), true);
select pg_temp.superuser();
update public.reader_links set expires_at = now() - interval '1 minute' where accepted_at is null;
select pg_temp.login('44444444-4444-4444-4444-444444444444');
select throws_ok(format($$ select public.accept_reader_invite(%L, 'Otro') $$, current_setting('test.token')),
  'P0001', 'invite_invalid', 'un enlace caducado no da acceso');

select * from finish();
rollback;
