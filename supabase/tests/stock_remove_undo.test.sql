-- «Tirar», «Se acabó» y «Usar» todo, con «Deshacer» (remove_stock, undo_remove_stock).
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.qty(item uuid) returns numeric language sql as $$
  select coalesce(sum(m.delta), 0) from public.stock_movements m where m.item_id = item;
$$;
create function pg_temp.parts(item uuid, grams numeric) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('item', item, 'quantity', grams));
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Demo A')::text, true);
select set_config('test.pollo', public.save_food(pg_temp.hid(), '{"name":"Pollo","category":"protein","kcal_100g":110,
  "protein_100g":23,"carbs_100g":0,"fat_100g":2,"default_store":"mercadona","default_location":"fridge",
  "is_pantry_staple":false,"stock_mode":"weighed"}', '[]')::text, true);
select set_config('test.uno', public.add_stock(pg_temp.hid(), jsonb_build_object('food_id', pg_temp.t('pollo'),
  'quantity', 400, 'location', 'fridge', 'kind', 'entry'))::text, true);
select set_config('test.dos', public.add_stock(pg_temp.hid(), jsonb_build_object('food_id', pg_temp.t('pollo'),
  'quantity', 500, 'location', 'fridge', 'kind', 'entry'))::text, true);

-- Más de lo que queda: no sale nada, tampoco de los demás.
select throws_ok(
  format('select public.remove_stock(%L, %L, %L)', pg_temp.hid(),
    jsonb_build_array(jsonb_build_object('item', pg_temp.t('uno'), 'quantity', 100),
                      jsonb_build_object('item', pg_temp.t('dos'), 'quantity', 900)), 'discard'),
  'P0001', 'invalid_stock', 'no saca más de lo que queda');
select is(pg_temp.qty(pg_temp.t('uno')) + pg_temp.qty(pg_temp.t('dos')), 900::numeric, 'todo o nada');
select throws_ok(
  format('select public.remove_stock(%L, %L, %L)', pg_temp.hid(), pg_temp.parts(pg_temp.t('uno'), 10), 'adjust'),
  'P0001', 'invalid_stock', 'solo tirado o comido');

-- Vaciar y deshacer.
select set_config('test.ids', public.remove_stock(pg_temp.hid(), pg_temp.parts(pg_temp.t('uno'), 400), 'discard')::text, true);
select is(pg_temp.qty(pg_temp.t('uno')), 0::numeric, 'el envase queda vacío');
select lives_ok(format('select public.undo_remove_stock(%L, %L)', pg_temp.hid(), current_setting('test.ids')), 'se deshace');
select is(pg_temp.qty(pg_temp.t('uno')), 400::numeric, 'vuelve lo que había');
select is((select count(*)::int from public.stock_movements where item_id = pg_temp.t('uno') and kind = 'discard'), 0,
  'no cuenta como tirado');

-- Con algo posterior en ese envase ya no se deshace.
select set_config('test.ids', public.remove_stock(pg_temp.hid(), pg_temp.parts(pg_temp.t('dos'), 100), 'consume')::text, true);
select public.move_stock(pg_temp.hid(), pg_temp.t('dos'), 'freezer');
reset role;
update public.stock_movements set created_at = clock_timestamp() where item_id = pg_temp.t('dos') and kind = 'move';
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(format('select public.undo_remove_stock(%L, %L)', pg_temp.hid(), current_setting('test.ids')),
  'P0001', 'stock_changed', 'con un movimiento posterior no se deshace');
select is(pg_temp.qty(pg_temp.t('dos')), 400::numeric, 'y no toca nada');

-- Pasados 10 minutos tampoco.
select set_config('test.ids', public.remove_stock(pg_temp.hid(), pg_temp.parts(pg_temp.t('uno'), 50), 'consume')::text, true);
reset role;
update public.stock_movements set created_at = created_at - interval '11 minutes' where item_id = pg_temp.t('uno');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(format('select public.undo_remove_stock(%L, %L)', pg_temp.hid(), current_setting('test.ids')),
  'P0001', 'stock_changed', 'pasados 10 minutos no se deshace');

-- Lo que salió con una comida no se deshace por aquí.
select set_config('test.ids', public.remove_stock(pg_temp.hid(), pg_temp.parts(pg_temp.t('uno'), 50), 'consume')::text, true);
reset role;
insert into public.meal_confirmations (household_id, plan_date, meal) values (pg_temp.hid(), current_date, 'lunch');
update public.stock_movements set plan_date = current_date, meal = 'lunch'
where id = any(current_setting('test.ids')::uuid[]);
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(format('select public.undo_remove_stock(%L, %L)', pg_temp.hid(), current_setting('test.ids')),
  'P0001', 'stock_changed', 'una salida de comida no se deshace');

-- Otra casa.
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select throws_ok(
  format('select public.remove_stock(%L, %L, %L)', pg_temp.hid(), pg_temp.parts(pg_temp.t('uno'), 10), 'discard'),
  'P0001', 'not_member', 'quien no es de la casa no saca');
select throws_ok(format('select public.undo_remove_stock(%L, %L)', pg_temp.hid(), current_setting('test.ids')),
  'P0001', 'not_member', 'ni deshace');
select set_config('test.hid_b', public.create_household('Casa B', 'Demo B')::text, true);
select throws_ok(
  format('select public.remove_stock(%L, %L, %L)', current_setting('test.hid_b'), pg_temp.parts(pg_temp.t('uno'), 10), 'discard'),
  'P0001', 'not_found', 'un envase de otra casa no existe para la mía');

select * from finish();
rollback;
