begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'ajena@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.admin() returns uuid language sql as $$ select '11111111-1111-1111-1111-111111111111'::uuid $$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'Europe/Madrid')::date $$;
create function pg_temp.reviews(day date, at time) returns int language sql as $$
  select count(*)::int from jsonb_array_elements(
    public.claim_due_notifications((day + at) at time zone 'Europe/Madrid')) e
  where e->>'kind' = 'progress_review' and e->>'household_id' = pg_temp.hid()::text;
$$;

select pg_temp.login(pg_temp.admin());
select set_config('test.hid', public.create_household('Casa A', 'Uno')::text, true);
select public.save_push_subscription(pg_temp.hid(), jsonb_build_object('channel', 'fcm', 'endpoint', repeat('n', 40)));
select lives_ok($$ insert into public.progress_review_pending (household_id, user_id, proposed_on)
  values (pg_temp.hid(), pg_temp.admin(), pg_temp.today()) $$, 'la app apunta su propuesta');

select pg_temp.login('22222222-2222-2222-2222-222222222222');
select is((select count(*)::int from public.progress_review_pending), 0, 'otra persona no la ve');
select throws_ok($$ insert into public.progress_review_pending (household_id, user_id)
  values (pg_temp.hid(), pg_temp.admin()) $$, '42501', null, 'ni apunta por otra');

reset role;
select is(pg_temp.reviews(pg_temp.today(), '11:05'), 0, 'el mismo día no');
select is(pg_temp.reviews(pg_temp.today() + 1, '09:00'), 0, 'fuera de su hora no');
select is(pg_temp.reviews(pg_temp.today() + 9, '11:05'), 0, 'pasada una semana tampoco');
update public.notification_settings set progress_review_enabled = false where household_id = pg_temp.hid();
insert into public.person_profiles (household_id, user_id, sex, birth_date, height_cm, activity_level, goal)
  values (pg_temp.hid(), pg_temp.admin(), 'female', '1990-01-01', 165, 'light', 'maintain') on conflict do nothing;
update public.person_profiles set kcal_proposal_on = pg_temp.today() where household_id = pg_temp.hid();
select is(pg_temp.reviews(pg_temp.today() + 1, '11:05'), 0, 'ya decidida no');
update public.person_profiles set kcal_proposal_on = null where household_id = pg_temp.hid();
select is(pg_temp.reviews(pg_temp.today() + 1, '11:05'), 1, 'al día siguiente a las 11');
select is(pg_temp.reviews(pg_temp.today() + 1, '11:10'), 0, 'una sola vez');
select is(pg_temp.reviews(pg_temp.today() + 2, '11:05'), 0, 'ni al otro día');

select * from finish();
rollback;
