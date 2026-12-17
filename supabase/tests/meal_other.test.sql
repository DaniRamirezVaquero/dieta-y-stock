begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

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
  ('22222222-2222-2222-2222-222222222222', 'pareja@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.food(n text) returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110, 'protein_100g', 23,
    'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'butcher', 'default_location', 'fridge', 'is_pantry_staple', false);
$$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.qty(item uuid) returns numeric language sql as $$
  select coalesce(sum(m.delta), 0) from public.stock_movements m where m.item_id = item;
$$;
create function pg_temp.stock(food uuid, grams numeric, loc text, opened boolean default false)
returns uuid language sql as $$
  select public.add_stock(pg_temp.hid(), jsonb_build_object('food_id', food, 'quantity', grams,
    'location', loc, 'kind', 'entry', 'opened', opened));
$$;
create function pg_temp.dish_stock(dish uuid, servings numeric, loc text) returns uuid language sql as $$
  select public.add_stock(pg_temp.hid(), jsonb_build_object('dish_id', dish, 'quantity', servings,
    'location', loc, 'kind', 'cooked'));
$$;
create function pg_temp.conf(off int, m text, ppl jsonb, ln jsonb default '[]') returns jsonb language sql as $$
  select public.confirm_meal(pg_temp.hid(), current_date + off, m::public.meal_type, ppl, ln, null);
$$;
-- SQL de una llamada (para throws_ok).
create function pg_temp.sql_conf(off int, m text, ppl jsonb, ln jsonb default '[]') returns text language sql as $$
  select format('select pg_temp.conf(%s, %L, %L::jsonb, %L::jsonb)', off, m, ppl::text, ln::text)
$$;
create function pg_temp.line(food uuid, grams numeric) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('food_id', food, 'quantity', grams));
$$;
-- Daniel «otra cosa» (con sus macros) y la pareja se la salta.
create function pg_temp.other(extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_array(
    jsonb_build_object('user_id', '11111111-1111-1111-1111-111111111111', 'status', 'other',
      'kcal', 420, 'protein', 30, 'carbs', 40, 'fat', 12) || extra,
    jsonb_build_object('user_id', '22222222-2222-2222-2222-222222222222', 'status', 'skipped'));
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.code', public.get_invite_code(pg_temp.hid()), true);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select public.join_household(current_setting('test.code'), 'Pareja');

reset role;
insert into public.dishes (id, household_id, name, batch_friendly) values
  ('aaaaaaaa-0000-0000-0000-000000000001', current_setting('test.hid')::uuid, 'Lentejas', true);
select set_config('test.dish', 'aaaaaaaa-0000-0000-0000-000000000001', true);

select pg_temp.login('22222222-2222-2222-2222-222222222222');
select set_config('test.pollo', public.save_food(pg_temp.hid(), pg_temp.food('Pollo'), '[]')::text, true);
select set_config('test.pollo_open', pg_temp.stock(pg_temp.t('pollo'), 200, 'fridge', true)::text, true);
select set_config('test.pollo_closed', pg_temp.stock(pg_temp.t('pollo'), 500, 'fridge')::text, true);
select set_config('test.prep', pg_temp.dish_stock(pg_temp.t('dish'), 3, 'fridge')::text, true);

-- 1-3. «Otra cosa» con un alimento: sale del stock en el orden de siempre
select is(pg_temp.conf(0, 'lunch', pg_temp.other(), pg_temp.line(pg_temp.t('pollo'), 250)), '[]'::jsonb,
  'otra cosa con stock suficiente no deja faltas');
select is(pg_temp.qty(pg_temp.t('pollo_open')), 0::numeric, 'primero sale el envase abierto');
select is(pg_temp.qty(pg_temp.t('pollo_closed')), 450::numeric, 'luego el cerrado');

-- 4. El estado y los macros reales quedan en el log
select is(
  (select (status::text || ':' || kcal::text) from public.meal_logs
   where plan_date = current_date and meal = 'lunch' and user_id = '11111111-1111-1111-1111-111111111111'),
  'other:420.0', 'el log guarda el estado y las kcal reales'
);

-- 5. Plato preparado: raciones enteras
select pg_temp.conf(0, 'dinner', pg_temp.other(), jsonb_build_array(jsonb_build_object('dish_id', pg_temp.t('dish'), 'quantity', 2)));
select is(pg_temp.qty(pg_temp.t('prep')), 1::numeric, 'de las sobras salen las raciones pedidas');

-- 6. Mixto: uno come el plan y el otro «otra cosa»
select pg_temp.conf(-1, 'lunch',
  '[{"user_id":"11111111-1111-1111-1111-111111111111","status":"eaten","kcal":500,"protein":30,"carbs":50,"fat":10},
    {"user_id":"22222222-2222-2222-2222-222222222222","status":"other","kcal":300,"protein":20,"carbs":30,"fat":8}]'::jsonb,
  pg_temp.line(pg_temp.t('pollo'), 100));
select is((select count(*)::int from public.meal_logs where plan_date = current_date - 1 and meal = 'lunch'), 2,
  'mixto: los dos tienen log');

-- 7. «Otra cosa» no admite estimación de fuera
select throws_ok(
  pg_temp.sql_conf(-2, 'lunch', pg_temp.other('{"away_size":"normal"}')),
  'P0001', 'invalid_confirmation', 'otra cosa con away_size no vale'
);

-- 8. Un estado que no come sigue sin poder gastar stock
select throws_ok(
  pg_temp.sql_conf(-2, 'lunch',
    '[{"user_id":"11111111-1111-1111-1111-111111111111","status":"skipped"}]'::jsonb, pg_temp.line(pg_temp.t('pollo'), 50)),
  'P0001', 'invalid_confirmation', 'saltada con líneas no vale'
);

-- 9. resolve_meals no admite «other» (gasta stock)
select throws_ok(
  format('select public.resolve_meals(%L, %L::jsonb)', pg_temp.hid(),
    jsonb_build_array(jsonb_build_object('date', current_date - 3, 'meal', 'lunch', 'people', pg_temp.other()))::text),
  'P0001', 'invalid_range', 'resolve_meals no admite otra cosa'
);

-- 10-11. Deshacer devuelve el stock
select pg_temp.undo_all(pg_temp.hid(), current_date, 'dinner');
select is(pg_temp.qty(pg_temp.t('prep')), 3::numeric, 'deshacer devuelve las raciones');
select pg_temp.undo_all(pg_temp.hid(), current_date, 'lunch');
select is(
  pg_temp.qty(pg_temp.t('pollo_open')) + pg_temp.qty(pg_temp.t('pollo_closed')), 600::numeric,
  'deshacer devuelve el pollo (quedan fuera los 100 g del mixto)'
);

-- 12. Sigue sin ejecutarse como anónimo
select ok(not has_function_privilege('anon', 'public.confirm_meal(uuid, date, public.meal_type, jsonb, jsonb, jsonb, jsonb)', 'execute'),
  'anon no confirma');

select * from finish();
rollback;
