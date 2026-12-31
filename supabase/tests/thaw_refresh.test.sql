-- #360: el aviso fijado de descongelar se vuelve a mandar, sin sonar, cuando cambia lo que queda por sacar.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'admin@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.food(n text) returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 100, 'protein_100g', 20,
    'carbs_100g', 1, 'fat_100g', 1, 'default_store', 'other', 'default_location', 'fridge', 'is_pantry_staple', false);
$$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.admin() returns uuid language sql as $$ select '11111111-1111-1111-1111-111111111111'::uuid $$;
create function pg_temp.claim(local_ts text) returns jsonb language sql as $$
  select public.claim_due_notifications((local_ts::timestamp) at time zone 'Europe/Madrid');
$$;
create function pg_temp.entry(res jsonb, k text) returns jsonb language sql as $$
  select e from jsonb_array_elements(res) e where e->>'kind' = k limit 1;
$$;
create function pg_temp.names(entry jsonb) returns text language sql as $$
  select string_agg(i->>'name', ',' order by i->>'name') from jsonb_array_elements(entry->'items') i;
$$;
create function pg_temp.buy(food text, grams numeric) returns uuid language sql as $$
  select public.add_stock(pg_temp.t('hid'), jsonb_build_object(
    'kind', 'purchase', 'food_id', pg_temp.t(food), 'quantity', grams, 'location', 'freezer'));
$$;
create function pg_temp.move(food text, place public.storage_location) returns void language sql as $$
  select public.move_stock(pg_temp.t('hid'), s.id, place)
  from public.stock_levels s where s.food_id = pg_temp.t(food) and s.quantity > 0 and s.location <> place;
$$;

select pg_temp.login(pg_temp.admin());
select set_config('test.hid', public.create_household('Casa A', 'Uno')::text, true);
select set_config('test.pollo', public.save_food(pg_temp.t('hid'), pg_temp.food('Pollo'), '[]')::text, true);
select set_config('test.arandanos', public.save_food(pg_temp.t('hid'), pg_temp.food('Arándanos'), '[]')::text, true);
select set_config('test.merluza', public.save_food(pg_temp.t('hid'), pg_temp.food('Merluza'), '[]')::text, true);
select public.save_push_subscription(pg_temp.t('hid'),
  jsonb_build_object('channel', 'fcm', 'endpoint', repeat('n', 40), 'native_ui', true));
select pg_temp.buy('pollo', 500);
select pg_temp.buy('arandanos', 300);
select pg_temp.buy('merluza', 200);
reset role;

insert into public.meal_needs (household_id, need_date, meal, food_ids, dish_ids, diner_ids, food_grams)
values (pg_temp.t('hid'), '2026-11-17', 'lunch', array[pg_temp.t('pollo'), pg_temp.t('arandanos')], '{}',
  array[pg_temp.admin()], jsonb_build_object(pg_temp.t('pollo')::text, 200, pg_temp.t('arandanos')::text, 100));

select set_config('test.first', pg_temp.claim('2026-11-16 21:00')::text, true);
select is(pg_temp.names(pg_temp.entry(current_setting('test.first')::jsonb, 'thaw')), 'Arándanos,Pollo', 'primer aviso');
update public.notification_log set sent = 1 where kind = 'thaw';
select is(pg_temp.entry(pg_temp.claim('2026-11-16 21:05'), 'thaw'), null, 'sin cambios no se repite');

select pg_temp.login(pg_temp.admin());
select pg_temp.move('pollo', 'fridge');
reset role;
select set_config('test.res', pg_temp.claim('2026-11-16 21:10')::text, true);
select set_config('test.e', coalesce(pg_temp.entry(current_setting('test.res')::jsonb, 'thaw'), '{}')::text, true);
select is(pg_temp.names(current_setting('test.e')::jsonb), 'Arándanos', 'al sacar una parte, solo lo que queda');
select is(current_setting('test.e')::jsonb->>'silent', 'true', 'sin sonar');
select is(current_setting('test.e')::jsonb->>'log_id',
  (select id::text from public.notification_log where kind = 'thaw'), 'el mismo aviso, sin duplicar el registro');
select ok(current_setting('test.e')::jsonb->>'expires_at' is not null, 'con su caducidad');
select is(pg_temp.entry(pg_temp.claim('2026-11-16 21:15'), 'thaw'), null, 'una vez por cambio');

-- Más cantidad en el congelador no cambia lo que dice el aviso.
select pg_temp.login(pg_temp.admin());
select pg_temp.buy('arandanos', 100);
reset role;
select is(pg_temp.entry(pg_temp.claim('2026-11-16 21:20'), 'thaw'), null, 'comprar más no reenvía');

-- Aparece algo nuevo que descongelar.
update public.meal_needs set food_ids = food_ids || pg_temp.t('merluza'),
  food_grams = food_grams || jsonb_build_object(pg_temp.t('merluza')::text, 100) where household_id = pg_temp.t('hid');
select is(pg_temp.names(pg_temp.entry(pg_temp.claim('2026-11-16 21:25'), 'thaw')), 'Arándanos,Merluza', 'algo nuevo');

-- Todo sacado: se retira una vez.
select pg_temp.login(pg_temp.admin());
select pg_temp.move('arandanos', 'fridge');
select pg_temp.move('merluza', 'fridge');
reset role;
select set_config('test.res', pg_temp.claim('2026-11-16 22:00')::text, true);
select ok(pg_temp.entry(current_setting('test.res')::jsonb, 'thaw_clear') is not null, 'sin nada, se retira');
select is(pg_temp.entry(current_setting('test.res')::jsonb, 'thaw'), null, 'y no se reenvía');
select is(pg_temp.entry(pg_temp.claim('2026-11-16 22:05'), 'thaw_clear'), null, 'una sola vez');

-- Vuelve al congelador: reaparece sin sonar.
select pg_temp.login(pg_temp.admin());
select pg_temp.move('merluza', 'freezer');
reset role;
select is(pg_temp.entry(pg_temp.claim('2026-11-16 22:10'), 'thaw')->>'silent', 'true', 'reaparece en silencio');

-- Pasada la comida ya no se toca.
select pg_temp.login(pg_temp.admin());
select pg_temp.move('pollo', 'freezer');
reset role;
select is(pg_temp.entry(pg_temp.claim('2026-11-17 16:00'), 'thaw'), null, 'pasada la comida no se reenvía');

select * from finish();
rollback;
