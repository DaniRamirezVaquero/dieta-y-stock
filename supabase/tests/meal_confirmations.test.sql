begin;
create extension if not exists pgtap with schema extensions;
select plan(48);

-- La función de tres argumentos desapareció en la fase 32: lo mismo, persona a persona.
create function pg_temp.undo_all(hid uuid, d date, m public.meal_type) returns void
language plpgsql security definer set search_path = '' as $$
declare person uuid;
begin
  if not exists (select 1 from public.meal_confirmations c where c.household_id = hid and c.plan_date = d and c.meal = m) then
    raise exception 'not_found';
  end if;
  for person in select ml.user_id from public.meal_logs ml
    where ml.household_id = hid and ml.plan_date = d and ml.meal = m order by ml.from_pot, ml.user_id loop
    perform public.undo_meal_confirmation(hid, d, m, person);
  end loop;
end;
$$;

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

create function pg_temp.food(n text, extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110, 'protein_100g', 23,
    'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'butcher', 'default_location', 'fridge',
    'is_pantry_staple', false) || extra;
$$;

create function pg_temp.hid_a() returns uuid language sql as $$ select current_setting('test.hid_a')::uuid $$;
create function pg_temp.hid_c() returns uuid language sql as $$ select current_setting('test.hid_c')::uuid $$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;

-- Cantidad de un envase (suma de movimientos).
create function pg_temp.qty(item uuid) returns numeric language sql as $$
  select coalesce(sum(m.delta), 0) from public.stock_movements m where m.item_id = item;
$$;

-- Añade un envase de un alimento (o de un plato preparado) y devuelve su id.
create function pg_temp.stock(food uuid, grams numeric, loc text, opened boolean default false)
returns uuid language sql as $$
  select public.add_stock(pg_temp.hid_a(), jsonb_build_object('food_id', food, 'quantity', grams,
    'location', loc, 'kind', 'entry', 'opened', opened));
$$;
create function pg_temp.dish_stock(dish uuid, servings numeric, loc text)
returns uuid language sql as $$
  select public.add_stock(pg_temp.hid_a(), jsonb_build_object('dish_id', dish, 'quantity', servings,
    'location', loc, 'kind', 'cooked'));
$$;

create function pg_temp.eat() returns jsonb language sql as $$
  select '[{"user_id":"11111111-1111-1111-1111-111111111111","status":"eaten","kcal":500,"protein":30,"carbs":50,"fat":10},
           {"user_id":"22222222-2222-2222-2222-222222222222","status":"eaten"}]'::jsonb;
$$;

create function pg_temp.conf(off int, m text, ppl jsonb, ln jsonb default '[]', ck jsonb default null)
returns jsonb language sql as $$
  select public.confirm_meal(pg_temp.hid_a(), current_date + off, m::public.meal_type, ppl, ln, ck);
$$;

create function pg_temp.line(food uuid, grams numeric) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('food_id', food, 'quantity', grams));
$$;

-- Casa A (admin + pareja) y casa C (intruso)
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid_a', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(current_setting('test.hid_a')::uuid), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select set_config('test.food_c', public.save_food(pg_temp.hid_c(), pg_temp.food('Pollo C'), '[]')::text, true);

reset role;
insert into public.dishes (id, household_id, name, batch_friendly) values
  ('aaaaaaaa-0000-0000-0000-000000000001', current_setting('test.hid_a')::uuid, 'Lentejas', true),
  ('aaaaaaaa-0000-0000-0000-000000000002', current_setting('test.hid_a')::uuid, 'Ensalada', false);
select set_config('test.dish_a', 'aaaaaaaa-0000-0000-0000-000000000001', true);
select set_config('test.dish_plain', 'aaaaaaaa-0000-0000-0000-000000000002', true);

-- 1-4. RLS y sin escritura directa
select ok((select relrowsecurity from pg_class where oid = 'public.meal_confirmations'::regclass), 'RLS en meal_confirmations');
select ok((select relrowsecurity from pg_class where oid = 'public.meal_logs'::regclass), 'RLS en meal_logs');
select ok(
  not (has_table_privilege('authenticated', 'public.meal_confirmations', 'insert')
    or has_table_privilege('authenticated', 'public.meal_confirmations', 'update')
    or has_table_privilege('authenticated', 'public.meal_confirmations', 'delete')),
  'authenticated no escribe en meal_confirmations'
);
select ok(
  not (has_table_privilege('authenticated', 'public.meal_logs', 'insert')
    or has_table_privilege('authenticated', 'public.meal_logs', 'update')
    or has_table_privilege('authenticated', 'public.meal_logs', 'delete')),
  'authenticated no escribe en meal_logs'
);

-- Catálogo y stock de la casa A (como la pareja)
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select set_config('test.pollo', public.save_food(pg_temp.hid_a(), pg_temp.food('Pollo'), '[]')::text, true);
select set_config('test.atun', public.save_food(pg_temp.hid_a(),
  pg_temp.food('Atún', '{"purchase_unit":"Lata"}'), '[{"name":"lata","grams":80}]')::text, true);
select set_config('test.merluza', public.save_food(pg_temp.hid_a(), pg_temp.food('Merluza'), '[]')::text, true);
select set_config('test.arroz', public.save_food(pg_temp.hid_a(), pg_temp.food('Arroz'), '[]')::text, true);

-- 5-8. Orden: primero el abierto, luego el cerrado (que queda abierto con su resto)
select set_config('test.pollo_open', pg_temp.stock(pg_temp.t('pollo'), 200, 'fridge', true)::text, true);
select set_config('test.pollo_closed', pg_temp.stock(pg_temp.t('pollo'), 500, 'fridge')::text, true);
select is(pg_temp.conf(0, 'breakfast', pg_temp.eat(), pg_temp.line(pg_temp.t('pollo'), 300)), '[]'::jsonb,
  'confirmar con stock suficiente no deja faltas');
select is(pg_temp.qty(pg_temp.t('pollo_open')), 0::numeric, 'el abierto se vacía primero');
select is(pg_temp.qty(pg_temp.t('pollo_closed')), 400::numeric, 'el cerrado cede el resto');
select isnt((select opened_on from public.stock_items where id = pg_temp.t('pollo_closed')), null,
  'el envase cerrado queda abierto');

-- 9-10. Lote con unidad de compra: una lata entera del lote y otra abierta con su resto
select set_config('test.atun_lot', pg_temp.stock(pg_temp.t('atun'), 320, 'fridge')::text, true);
select pg_temp.conf(0, 'mid_morning', pg_temp.eat(), pg_temp.line(pg_temp.t('atun'), 100));
select is(pg_temp.qty(pg_temp.t('atun_lot')), 160::numeric, 'del lote salen una lata entera y otra se separa');
select is(
  (select sum(pg_temp.qty(s.id)) from public.stock_items s where s.food_id = pg_temp.t('atun') and s.opened_on is not null),
  60::numeric, 'la lata separada queda abierta con 60 g'
);

-- 11-13. Prioridad nevera > despensa > congelador entre cerrados
select set_config('test.mer_freezer', pg_temp.stock(pg_temp.t('merluza'), 100, 'freezer')::text, true);
select set_config('test.mer_pantry', pg_temp.stock(pg_temp.t('merluza'), 100, 'pantry')::text, true);
select set_config('test.mer_fridge', pg_temp.stock(pg_temp.t('merluza'), 100, 'fridge')::text, true);
select pg_temp.conf(-1, 'breakfast', pg_temp.eat(), pg_temp.line(pg_temp.t('merluza'), 150));
select is(pg_temp.qty(pg_temp.t('mer_fridge')), 0::numeric, 'primero la nevera');
select is(pg_temp.qty(pg_temp.t('mer_pantry')), 50::numeric, 'luego la despensa');
select is(pg_temp.qty(pg_temp.t('mer_freezer')), 100::numeric, 'el congelador es lo último');

-- 14-16. Falta de stock: se confirma igual y se apunta
select set_config('test.arroz_item', pg_temp.stock(pg_temp.t('arroz'), 500, 'pantry')::text, true);
select set_config('test.missing', pg_temp.conf(-1, 'lunch', pg_temp.eat(), pg_temp.line(pg_temp.t('arroz'), 1000))::text, true);
select is(pg_temp.qty(pg_temp.t('arroz_item')), 0::numeric, 'con falta se saca todo lo que hay');
select is((current_setting('test.missing')::jsonb->0->>'quantity')::numeric, 500::numeric, 'missing apunta lo que faltaba');
select is((select missing->0->>'food_id' from public.meal_confirmations where plan_date = current_date - 1 and meal = 'lunch'),
  pg_temp.t('arroz')::text, 'missing se guarda en la confirmación');

-- 17. Plato preparado: por raciones
select set_config('test.prep', pg_temp.dish_stock(pg_temp.t('dish_a'), 3, 'freezer')::text, true);
select pg_temp.conf(-1, 'snack', pg_temp.eat(), jsonb_build_array(jsonb_build_object('dish_id', pg_temp.t('dish_a'), 'quantity', 2)));
select is(pg_temp.qty(pg_temp.t('prep')), 1::numeric, 'del preparado salen las raciones pedidas');

-- 18-19. Tanda: las sobras entran como plato preparado enlazado a la confirmación
select pg_temp.conf(-1, 'dinner', pg_temp.eat(), '[]', jsonb_build_object('dish_id', pg_temp.t('dish_a'), 'servings', 4, 'location', 'fridge'));
select is(
  (select m.delta from public.stock_movements m where m.kind = 'cooked' and m.plan_date = current_date - 1 and m.meal = 'dinner'),
  4::numeric, 'cooked crea el preparado con las raciones'
);
select is(
  (select s.location::text from public.stock_items s join public.stock_movements m on m.item_id = s.id
   where m.plan_date = current_date - 1 and m.meal = 'dinner'),
  'fridge', 'el preparado queda donde se indicó'
);

-- 20-27. Errores de validación
select throws_ok($$select pg_temp.conf(-2, 'breakfast', '[{"user_id":"11111111-1111-1111-1111-111111111111","status":"away"}]')$$,
  'P0001', 'invalid_confirmation', 'fuera de casa sin tamaño no vale');
select throws_ok($$select pg_temp.conf(-2, 'breakfast', '[{"user_id":"33333333-3333-3333-3333-333333333333","status":"eaten"}]')$$,
  'P0001', 'invalid_confirmation', 'una persona de otra casa no vale');
select set_config('test.pollo_c_line', pg_temp.line(pg_temp.t('food_c'), 10)::text, true);
select throws_ok($$select pg_temp.conf(-2, 'breakfast', pg_temp.eat(), current_setting('test.pollo_c_line')::jsonb)$$,
  'P0001', 'not_found', 'un alimento de otra casa no existe');
select throws_ok($$select pg_temp.conf(0, 'breakfast', pg_temp.eat())$$,
  'P0001', 'already_confirmed', 'la segunda confirmación falla');
select throws_ok(
  $$select pg_temp.conf(-2, 'lunch', '[{"user_id":"11111111-1111-1111-1111-111111111111","status":"skipped","kcal":0,"protein":0,"carbs":0,"fat":0}]', pg_temp.line(pg_temp.t('pollo'), 10))$$,
  'P0001', 'invalid_confirmation', 'sacar stock sin nadie que coma no vale');
select throws_ok($$select pg_temp.conf(-10, 'lunch', pg_temp.eat())$$,
  'P0001', 'invalid_confirmation', 'más de 7 días atrás no vale');
select throws_ok(
  $$select pg_temp.conf(-2, 'lunch', pg_temp.eat(), '[]', jsonb_build_object('dish_id', pg_temp.t('dish_plain'), 'servings', 2, 'location', 'fridge'))$$,
  'P0001', 'not_found', 'solo se guardan sobras de platos aptos para tanda');
select throws_ok(
  $$select pg_temp.conf(-2, 'lunch', pg_temp.eat(), '[]', jsonb_build_object('dish_id', pg_temp.t('dish_a'), 'servings', 2, 'location', 'pantry'))$$,
  'P0001', 'invalid_confirmation', 'las sobras van a nevera o congelador');

-- 28. La pareja y el admin confirman; 29. y un intruso no
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select lives_ok($$select pg_temp.conf(-3, 'breakfast', pg_temp.eat())$$, 'cualquier miembro confirma');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok($$select pg_temp.conf(-3, 'lunch', pg_temp.eat())$$, 'P0001', 'not_member', 'un intruso no confirma');
select is((select count(*)::int from public.meal_confirmations), 0, 'el intruso no ve confirmaciones ajenas');

-- 31-34. Deshacer devuelve el stock (el envase sigue abierto) y borra logs
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select pg_temp.conf(-4, 'lunch', pg_temp.eat(), pg_temp.line(pg_temp.t('pollo'), 100));
select is(pg_temp.qty(pg_temp.t('pollo_closed')), 300::numeric, 'confirmar baja el stock');
select pg_temp.undo_all(pg_temp.hid_a(), current_date - 4, 'lunch');
select is(pg_temp.qty(pg_temp.t('pollo_closed')), 400::numeric, 'deshacer devuelve el stock');
select is(
  (select count(*)::int from public.meal_logs where plan_date = current_date - 4 and meal = 'lunch'), 0,
  'deshacer borra los registros'
);
select isnt((select opened_on from public.stock_items where id = pg_temp.t('pollo_closed')), null,
  'el envase abierto sigue abierto');

-- 35-36. Deshacer quita las sobras creadas
select pg_temp.conf(-4, 'dinner', pg_temp.eat(), '[]', jsonb_build_object('dish_id', pg_temp.t('dish_a'), 'servings', 2, 'location', 'freezer'));
select pg_temp.undo_all(pg_temp.hid_a(), current_date - 4, 'dinner');
select is((select count(*)::int from public.stock_movements where plan_date = current_date - 4 and meal = 'dinner'), 0,
  'deshacer borra los movimientos de la confirmación');
select is((select count(*)::int from public.stock_items where dish_id = pg_temp.t('dish_a') and location = 'freezer'), 1,
  'deshacer borra el preparado de las sobras (queda solo el de antes)');

-- 37-38. Sobras ya tocadas: bloqueado
select pg_temp.conf(-5, 'breakfast', pg_temp.eat(), '[]', jsonb_build_object('dish_id', pg_temp.t('dish_a'), 'servings', 3, 'location', 'freezer'));
select set_config('test.leftover', (select item_id::text from public.stock_movements where plan_date = current_date - 5 and meal = 'breakfast'), true);
select public.set_stock_quantity(pg_temp.hid_a(), pg_temp.t('leftover'), 2, 'adjust');
select throws_ok($$select pg_temp.undo_all(pg_temp.hid_a(), current_date - 5, 'breakfast')$$,
  'P0001', 'confirmation_changed', 'con las sobras tocadas no se deshace');
select throws_ok($$select pg_temp.undo_all(pg_temp.hid_a(), current_date - 6, 'breakfast')$$,
  'P0001', 'not_found', 'deshacer lo que no existe falla');

-- 42. Deshacer tras separar un envase con unidad de compra: el lote y el envase abierto suman lo de antes
select pg_temp.undo_all(pg_temp.hid_a(), current_date, 'mid_morning');
select is(
  (select sum(pg_temp.qty(s.id)) from public.stock_items s where s.food_id = pg_temp.t('atun')), 320::numeric,
  'deshacer tras separar un envase devuelve todo el atún'
);

-- 43. Un envase ajustado después de la salida bloquea el deshacer
select set_config('test.salmon', public.save_food(pg_temp.hid_a(), pg_temp.food('Salmón'), '[]')::text, true);
select set_config('test.salmon_item', pg_temp.stock(pg_temp.t('salmon'), 500, 'fridge')::text, true);
select pg_temp.conf(-6, 'lunch', pg_temp.eat(), pg_temp.line(pg_temp.t('salmon'), 100));
select public.set_stock_quantity(pg_temp.hid_a(), pg_temp.t('salmon_item'), 250, 'adjust');
select throws_ok($$select pg_temp.undo_all(pg_temp.hid_a(), current_date - 6, 'lunch')$$,
  'P0001', 'confirmation_changed', 'con un envase ajustado después no se deshace');

-- 43b. Un consumo manual («Revisar la despensa») después de la salida también bloquea el deshacer
select set_config('test.bacalao', public.save_food(pg_temp.hid_a(), pg_temp.food('Bacalao'), '[]')::text, true);
select set_config('test.bacalao_item', pg_temp.stock(pg_temp.t('bacalao'), 500, 'fridge')::text, true);
select pg_temp.conf(-3, 'lunch', pg_temp.eat(), pg_temp.line(pg_temp.t('bacalao'), 100));
select public.set_stock_quantity(pg_temp.hid_a(), pg_temp.t('bacalao_item'), 250, 'consume');
select throws_ok($$select pg_temp.undo_all(pg_temp.hid_a(), current_date - 3, 'lunch')$$,
  'P0001', 'confirmation_changed', 'con un consumo manual después no se deshace');

-- 44. Se saca todo de un cerrado casi entero (no queda un envase de 0,4 g)
select set_config('test.queso', public.save_food(pg_temp.hid_a(), pg_temp.food('Queso'), '[]')::text, true);
select set_config('test.queso_item', pg_temp.stock(pg_temp.t('queso'), 500, 'pantry')::text, true);
select is(pg_temp.conf(-6, 'dinner', pg_temp.eat(), pg_temp.line(pg_temp.t('queso'), 499.6)), '[]'::jsonb,
  'confirmar casi todo un cerrado no deja faltas');
select is(pg_temp.qty(pg_temp.t('queso_item')), 0::numeric, 'de un cerrado casi entero sale todo, sin resto de 0,4 g');

-- 45-46. Platos de otra casa no valen ni en las líneas ni en las sobras
reset role;
insert into public.dishes (id, household_id, name, batch_friendly)
values ('cccccccc-0000-0000-0000-000000000001', pg_temp.hid_c(), 'Plato C', true);
select set_config('test.dish_c', 'cccccccc-0000-0000-0000-000000000001', true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select throws_ok(
  $$select pg_temp.conf(-7, 'breakfast', pg_temp.eat(), jsonb_build_array(jsonb_build_object('dish_id', pg_temp.t('dish_c'), 'quantity', 1)))$$,
  'P0001', 'not_found', 'una línea con un plato de otra casa no existe');
select throws_ok(
  $$select pg_temp.conf(-7, 'breakfast', pg_temp.eat(), '[]', jsonb_build_object('dish_id', pg_temp.t('dish_c'), 'servings', 2, 'location', 'fridge'))$$,
  'P0001', 'not_found', 'las sobras de un plato de otra casa no existen');

-- 39. Un intruso no deshace
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok($$select pg_temp.undo_all(pg_temp.hid_a(), current_date - 5, 'breakfast')$$,
  'P0001', 'not_member', 'un intruso no deshace');

-- 40-41. Los auxiliares internos no se llaman desde la API
select ok(not has_function_privilege('authenticated', 'private.consume_food(uuid, uuid, numeric, date, public.meal_type, uuid, uuid, uuid)', 'execute'),
  'consume_food no es ejecutable por authenticated');
select ok(not has_function_privilege('anon', 'public.confirm_meal(uuid, date, public.meal_type, jsonb, jsonb, jsonb, jsonb)', 'execute'),
  'anon no confirma');

select * from finish();
rollback;
