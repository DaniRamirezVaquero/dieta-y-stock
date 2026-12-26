-- Fase 35b (C): «Se acabó» de un alimento por envase al confirmar, y su deshacer.
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.a() returns uuid language sql as $$ select '11111111-1111-1111-1111-111111111111'::uuid $$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.food(n text, mode text) returns uuid language sql as $$
  select public.save_food(pg_temp.hid(), jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110,
    'protein_100g', 23, 'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'mercadona', 'default_location', 'fridge',
    'is_pantry_staple', false, 'stock_mode', mode), '[]');
$$;
create function pg_temp.pack(food uuid, grams numeric, opened boolean) returns uuid language sql as $$
  select public.add_stock(pg_temp.hid(), jsonb_build_object('food_id', food, 'quantity', grams,
    'location', 'fridge', 'kind', 'entry', 'opened', opened));
$$;
create function pg_temp.qty(item uuid) returns numeric language sql as $$
  select coalesce(sum(m.delta), 0) from public.stock_movements m where m.item_id = item;
$$;
create function pg_temp.p(who uuid) returns jsonb language sql as $$
  select jsonb_build_object('user_id', who, 'status', 'eaten');
$$;
create function pg_temp.conf(off int, m text, fin jsonb) returns jsonb language sql as $$
  select public.confirm_meal(pg_temp.hid(), current_date + off, m::public.meal_type,
    jsonb_build_array(pg_temp.p(pg_temp.a())), '[]', null, fin);
$$;
create function pg_temp.sql_conf(off int, m text, fin jsonb) returns text language sql as $$
  select format('select pg_temp.conf(%s, %L, %L::jsonb)', off, m, fin::text);
$$;
create function pg_temp.repl(off int, m text, fin jsonb) returns jsonb language sql as $$
  select public.replace_meal_confirmation(pg_temp.hid(), current_date + off, m::public.meal_type,
    jsonb_build_array(pg_temp.p(pg_temp.a())), '[]', null, fin);
$$;
create function pg_temp.undo(off int, m text) returns void language sql as $$
  select public.undo_meal_confirmation(pg_temp.hid(), current_date + off, m::public.meal_type, pg_temp.a());
$$;
create function pg_temp.has(food uuid) returns boolean language sql as $$
  select (select fp.in_stock from public.food_presence fp where fp.household_id = pg_temp.hid() and fp.food_id = food)
$$;
create function pg_temp.fin_items(off int, m text) returns int language sql as $$
  select coalesce(sum(jsonb_array_length(ml.finished)), 0)::int from public.meal_logs ml
  where ml.household_id = pg_temp.hid() and ml.plan_date = current_date + off and ml.meal = m::public.meal_type;
$$;

select pg_temp.login(pg_temp.a());
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select pg_temp.login(pg_temp.a());

select set_config('test.jamon', pg_temp.food('Jamón', 'by_pack')::text, true);
select set_config('test.pan', pg_temp.food('Pan', 'by_pack')::text, true);
select set_config('test.aguacate', pg_temp.food('Aguacate', 'presence')::text, true);
select set_config('test.pollo', pg_temp.food('Pollo', 'weighed')::text, true);
select set_config('test.vacio', pg_temp.food('Vacío', 'by_pack')::text, true);
-- Jamón: un envase cerrado, otro abierto y otro cerrado más reciente. Pan: dos cerrados, sin abierto.
select set_config('test.j_cerrado', pg_temp.pack(pg_temp.t('jamon'), 200, false)::text, true);
select set_config('test.j_abierto', pg_temp.pack(pg_temp.t('jamon'), 100, true)::text, true);
select set_config('test.p_viejo', pg_temp.pack(pg_temp.t('pan'), 600, false)::text, true);
select set_config('test.p_nuevo', pg_temp.pack(pg_temp.t('pan'), 800, false)::text, true);
select set_config('test.pollo_item', pg_temp.pack(pg_temp.t('pollo'), 500, false)::text, true);
-- created_at del pan viejo anterior al del nuevo (en una transacción todos valen now()).
reset role;
update public.stock_items set created_at = now() - interval '2 days' where id = current_setting('test.p_viejo')::uuid;
select pg_temp.login(pg_temp.a());
-- Otra casa: un alimento por envase con su envase.
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.ajeno', public.save_food(current_setting('test.hid_c')::uuid, jsonb_build_object('name', 'Jamón C',
  'category', 'protein', 'kcal_100g', 110, 'protein_100g', 23, 'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'mercadona',
  'default_location', 'fridge', 'is_pantry_staple', false, 'stock_mode', 'by_pack'), '[]')::text, true);
select set_config('test.ajeno_item', public.add_stock(current_setting('test.hid_c')::uuid, jsonb_build_object(
  'food_id', current_setting('test.ajeno')::uuid, 'quantity', 300, 'location', 'fridge', 'kind', 'entry', 'opened', true))::text, true);
select pg_temp.login(pg_temp.a());

-- 1. «Se acabó» de un alimento por envase: vacía el abierto y deja el cerrado
select pg_temp.conf(-2, 'lunch', jsonb_build_array(pg_temp.t('jamon')));
select is(pg_temp.qty(pg_temp.t('j_abierto')), 0::numeric, '1: el envase abierto queda a 0');
select is(pg_temp.qty(pg_temp.t('j_cerrado')), 200::numeric, '1: el cerrado no se toca');
select is(pg_temp.fin_items(-2, 'lunch'), 1, '1: queda guardado en finished');
select is((select (ml.finished->0->>'quantity')::numeric from public.meal_logs ml where ml.plan_date = current_date - 2),
  100::numeric, '1: con la cantidad que tenía');

-- 2. Sin abierto, vacía el más antiguo
select pg_temp.conf(-1, 'lunch', jsonb_build_array(pg_temp.t('pan')));
select is(pg_temp.qty(pg_temp.t('p_viejo')), 0::numeric, '2: sin abierto, el cerrado más antiguo');
select is(pg_temp.qty(pg_temp.t('p_nuevo')), 800::numeric, '2: el más nuevo no se toca');

-- 3. Deshacer lo devuelve
select pg_temp.undo(-2, 'lunch');
select is(pg_temp.qty(pg_temp.t('j_abierto')), 100::numeric, '3: deshacer devuelve el envase abierto');
select pg_temp.undo(-1, 'lunch');
select is(pg_temp.qty(pg_temp.t('p_viejo')), 600::numeric, '3: y el del pan');

-- 4. replace: con y sin él
select pg_temp.conf(-2, 'dinner', jsonb_build_array(pg_temp.t('jamon')));
select pg_temp.repl(-2, 'dinner', '[]'::jsonb);
select is(pg_temp.qty(pg_temp.t('j_abierto')), 100::numeric, '4: replace sin él devuelve el envase');
select pg_temp.repl(-2, 'dinner', jsonb_build_array(pg_temp.t('jamon')));
select is(pg_temp.qty(pg_temp.t('j_abierto')), 0::numeric, '4: replace con él lo vuelve a vaciar');
select is(pg_temp.fin_items(-2, 'dinner'), 1, '4: sin duplicar la entrada');
select pg_temp.undo(-2, 'dinner');

-- 5. Presencia sigue igual y se mezcla con el envase
select pg_temp.conf(-3, 'lunch', jsonb_build_array(pg_temp.t('aguacate'), pg_temp.t('jamon')));
select is(pg_temp.has(pg_temp.t('aguacate')), false, '5: la presencia pasa a «no hay»');
select is(pg_temp.qty(pg_temp.t('j_abierto')), 0::numeric, '5: y el envase se vacía a la vez');
select pg_temp.undo(-3, 'lunch');
select is(pg_temp.has(pg_temp.t('aguacate')), null::boolean, '5: deshacer devuelve la presencia');
select is(pg_temp.qty(pg_temp.t('j_abierto')), 100::numeric, '5: y el envase');

-- 6. Un alimento pesado se ignora; sin envase con cantidad no hace nada
select lives_ok(pg_temp.sql_conf(-4, 'lunch', jsonb_build_array(pg_temp.t('pollo'), pg_temp.t('vacio'))),
  '6: un pesado o uno sin envase no es error');
select is(pg_temp.qty(pg_temp.t('pollo_item')), 500::numeric, '6: el pesado no se toca');

-- 7. Alimento de otra casa
select throws_ok(pg_temp.sql_conf(-5, 'lunch', jsonb_build_array(pg_temp.t('ajeno'))), 'P0001', 'invalid_presence',
  '7: un alimento de otra casa no vale');
reset role;
select is(pg_temp.qty(pg_temp.t('ajeno_item')), 300::numeric, '7: su envase no se toca');


-- 8. #143: varios envases cerrados en una fila; «Se acabó» gasta uno solo
select pg_temp.login(pg_temp.a());
select set_config('test.leche', public.save_food(pg_temp.hid(), jsonb_build_object('name', 'Leche', 'category', 'other',
  'kcal_100g', 46, 'protein_100g', 3, 'carbs_100g', 5, 'fat_100g', 1.6, 'default_store', 'mercadona',
  'default_location', 'pantry', 'is_pantry_staple', false, 'stock_mode', 'by_pack', 'purchase_unit', 'brick'),
  '[{"name": "brick", "grams": 1000}]')::text, true);
select set_config('test.bricks', pg_temp.pack(pg_temp.t('leche'), 3000, false)::text, true);
select lives_ok(pg_temp.sql_conf(-6, 'lunch', jsonb_build_array(pg_temp.t('leche'))), '8: confirma');
select is(pg_temp.qty(pg_temp.t('bricks')), 2000::numeric, '8: baja un solo envase');
select lives_ok(pg_temp.sql_conf(-6, 'dinner', jsonb_build_array(pg_temp.t('leche'))), '8: y otro en otra comida');
select pg_temp.undo(-6, 'lunch');
select is(pg_temp.qty(pg_temp.t('bricks')), 2000::numeric, '8: deshacer la primera devuelve su envase, no el de la otra');
select pg_temp.undo(-6, 'dinner');
select is(pg_temp.qty(pg_temp.t('bricks')), 3000::numeric, '8: y la segunda el suyo');
select pg_temp.conf(-6, 'lunch', jsonb_build_array(pg_temp.t('leche')));
select public.set_stock_quantity(pg_temp.hid(), pg_temp.t('bricks'), 1000, 'adjust');
select is(pg_temp.qty(pg_temp.t('bricks')), 1000::numeric, '8: recontado a mano');
select pg_temp.undo(-6, 'lunch');
select is(pg_temp.qty(pg_temp.t('bricks')), 1000::numeric, '8: tras un recuento deshacer no lo toca');

-- 9. Multipack: «Se acabó» gasta una unidad suelta, no el pack
select set_config('test.nata', public.save_food(pg_temp.hid(), jsonb_build_object('name', 'Nata', 'category', 'other',
  'kcal_100g', 200, 'protein_100g', 3, 'carbs_100g', 3, 'fat_100g', 19, 'default_store', 'mercadona',
  'default_location', 'pantry', 'is_pantry_staple', false, 'stock_mode', 'by_pack', 'purchase_unit', 'pack',
  'open_unit', 'brik'), '[{"name": "pack", "grams": 600}, {"name": "brik", "grams": 200}]')::text, true);
select set_config('test.natas', pg_temp.pack(pg_temp.t('nata'), 600, false)::text, true);
select pg_temp.conf(-7, 'lunch', jsonb_build_array(pg_temp.t('nata')));
select is(pg_temp.qty(pg_temp.t('natas')), 400::numeric, '9: baja un brik');

select * from finish();
rollback;
