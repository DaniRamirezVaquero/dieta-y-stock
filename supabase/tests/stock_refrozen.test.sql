-- Mejora 88: la marca de recongelado por envase y la fracción útil de lo que se saca.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.fid() returns uuid language sql as $$ select current_setting('test.food')::uuid $$;
create function pg_temp.item() returns uuid language sql as $$ select current_setting('test.item')::uuid $$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.food', public.save_food(pg_temp.hid(), jsonb_build_object('name', 'Gambas', 'category', 'protein',
  'kcal_100g', 70, 'protein_100g', 15, 'carbs_100g', 0, 'fat_100g', 1, 'default_store', 'mercadona',
  'default_location', 'freezer', 'is_pantry_staple', false, 'stock_mode', 'weighed', 'thaw_yield', '0.8'), '[]')::text, true);
select set_config('test.item', public.add_stock(pg_temp.hid(), jsonb_build_object(
  'kind', 'entry', 'food_id', pg_temp.fid(), 'quantity', 300, 'location', 'fridge'))::text, true);

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok(
  format($$ select public.move_stock_refrozen(%L, %L, 'freezer', true) $$, pg_temp.hid(), pg_temp.item()),
  'P0001', 'not_member', 'el intruso no recongela envases de otra casa'
);
select pg_temp.login('11111111-1111-1111-1111-111111111111');

-- Una parte: el envase nuevo del congelador queda marcado; el que sigue en la nevera, no.
select set_config('test.part',
  public.move_stock_refrozen(pg_temp.hid(), pg_temp.item(), 'freezer', true, 100)::text, true);
select is((select refrozen from public.stock_levels where id = current_setting('test.part')::uuid), true, 'la parte recongelada queda marcada');
select is((select refrozen from public.stock_levels where id = pg_temp.item()), false, 'lo que sigue en la nevera, no');

reset role;
select is(private.frozen_yield(pg_temp.hid(), pg_temp.fid(), 100, 0.8), 1::numeric, 'solo recongelado: rinde el 100 %');
select is(private.frozen_yield(pg_temp.hid(), pg_temp.fid(), 100, null), null, 'sin rendimiento no hay fracción');
select pg_temp.login('11111111-1111-1111-1111-111111111111');

-- El resto entero, sin descongelar: conserva el rendimiento del alimento.
select public.move_stock_refrozen(pg_temp.hid(), pg_temp.item(), 'freezer', false);
reset role;
select is(private.frozen_yield(pg_temp.hid(), pg_temp.fid(), 200, 0.8), 0.8, 'el envase sin marcar usa el del alimento');
select is(round(private.frozen_yield(pg_temp.hid(), pg_temp.fid(), 300, 0.8), 4), 0.8571, 'mezclados: 300 útiles son 350 congelados');

-- Deshacer: vuelve a la nevera sin la marca.
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select public.move_stock_refrozen(pg_temp.hid(), current_setting('test.part')::uuid, 'fridge', false);
select is((select refrozen from public.stock_levels where id = current_setting('test.part')::uuid), false, 'deshacer quita la marca');
reset role;
select ok(strpos(pg_get_functiondef('private.thaw_items(uuid,uuid,date,date)'::regprocedure), 'private.frozen_yield(') > 0
  and strpos(pg_get_functiondef('private.claim_core(timestamptz)'::regprocedure), 'private.thaw_items(') > 0,
  'el aviso de descongelar usa la fracción del envase');

select * from finish();
rollback;
