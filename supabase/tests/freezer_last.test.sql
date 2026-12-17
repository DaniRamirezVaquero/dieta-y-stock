-- El congelador se gasta lo último, también si lo abierto está allí (nevera y despensa primero).
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'admin@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.a() returns uuid language sql as $$ select '11111111-1111-1111-1111-111111111111'::uuid $$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.food(n text, mode text default 'weighed') returns uuid language sql as $$
  select public.save_food(pg_temp.hid(), jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110,
    'protein_100g', 23, 'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'mercadona', 'default_location', 'fridge',
    'is_pantry_staple', false, 'stock_mode', mode), '[]');
$$;
create function pg_temp.stock(food uuid, grams numeric, loc text, opened boolean) returns uuid language sql as $$
  select public.add_stock(pg_temp.hid(), jsonb_build_object('food_id', food, 'quantity', grams,
    'location', loc, 'kind', 'entry', 'opened', opened));
$$;
create function pg_temp.qty(item uuid) returns numeric language sql as $$
  select coalesce(sum(m.delta), 0) from public.stock_movements m where m.item_id = item;
$$;
create function pg_temp.conf(off int, m text, ln jsonb default '[]', fin jsonb default '[]') returns jsonb language sql as $$
  select public.confirm_meal(pg_temp.hid(), current_date + off, m::public.meal_type,
    jsonb_build_array(jsonb_build_object('user_id', pg_temp.a(), 'status', 'eaten')), ln, null, fin);
$$;
create function pg_temp.line(food uuid, grams numeric) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('food_id', food, 'quantity', grams));
$$;

select pg_temp.login(pg_temp.a());
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);

-- 1. Abierto en el congelador, abierto en la despensa y cerrado en la nevera.
select set_config('test.pollo', pg_temp.food('Pollo')::text, true);
select set_config('test.frozen_open', pg_temp.stock(pg_temp.t('pollo'), 100, 'freezer', true)::text, true);
select set_config('test.pantry_open', pg_temp.stock(pg_temp.t('pollo'), 50, 'pantry', true)::text, true);
select set_config('test.fridge_closed', pg_temp.stock(pg_temp.t('pollo'), 500, 'fridge', false)::text, true);
select pg_temp.conf(-1, 'breakfast', pg_temp.line(pg_temp.t('pollo'), 200));
select is(pg_temp.qty(pg_temp.t('pantry_open')), 0::numeric, 'primero lo abierto fuera del congelador');
select is(pg_temp.qty(pg_temp.t('fridge_closed')), 350::numeric, 'luego lo cerrado de la nevera');
select is(pg_temp.qty(pg_temp.t('frozen_open')), 100::numeric, 'el abierto del congelador no se toca');

-- 2. «Usar» fuera del plan sigue el mismo orden: cerrado de la despensa antes que abierto congelado.
select set_config('test.merluza', pg_temp.food('Merluza')::text, true);
select set_config('test.mer_frozen_open', pg_temp.stock(pg_temp.t('merluza'), 100, 'freezer', true)::text, true);
select set_config('test.mer_pantry', pg_temp.stock(pg_temp.t('merluza'), 300, 'pantry', false)::text, true);
select public.use_food_stock(pg_temp.hid(), pg_temp.t('merluza'), 80);
select is((select sum(pg_temp.qty(s.id)) from public.stock_items s
  where s.food_id = pg_temp.t('merluza') and s.location = 'pantry'), 220::numeric, '«Usar» gasta de la despensa');
select is(pg_temp.qty(pg_temp.t('mer_frozen_open')), 100::numeric, '«Usar» no toca el congelador');

-- 3. Sin nada suficiente fuera: se acaba lo de fuera y en el congelador va primero lo abierto.
select set_config('test.pavo', pg_temp.food('Pavo')::text, true);
select set_config('test.pavo_frozen_closed', pg_temp.stock(pg_temp.t('pavo'), 300, 'freezer', false)::text, true);
select set_config('test.pavo_frozen_open', pg_temp.stock(pg_temp.t('pavo'), 50, 'freezer', true)::text, true);
select set_config('test.pavo_fridge', pg_temp.stock(pg_temp.t('pavo'), 100, 'fridge', false)::text, true);
select pg_temp.conf(-1, 'lunch', pg_temp.line(pg_temp.t('pavo'), 180));
select is(pg_temp.qty(pg_temp.t('pavo_fridge')), 0::numeric, 'primero se acaba la nevera');
select is(pg_temp.qty(pg_temp.t('pavo_frozen_open')), 0::numeric, 'después, el abierto del congelador');
select is((select sum(pg_temp.qty(s.id)) from public.stock_items s
  where s.food_id = pg_temp.t('pavo') and s.location = 'freezer'), 270::numeric, 'y por último el cerrado congelado');

-- 4. «Se acabó» de un alimento por envase: vacía el de la nevera aunque el abierto esté congelado.
select set_config('test.jamon', pg_temp.food('Jamón', 'by_pack')::text, true);
select set_config('test.j_frozen_open', pg_temp.stock(pg_temp.t('jamon'), 100, 'freezer', true)::text, true);
select set_config('test.j_fridge', pg_temp.stock(pg_temp.t('jamon'), 200, 'fridge', false)::text, true);
select pg_temp.conf(-1, 'snack', '[]', jsonb_build_array(pg_temp.t('jamon')));
select is(pg_temp.qty(pg_temp.t('j_fridge')), 0::numeric, '«Se acabó» vacía el de la nevera');
select is(pg_temp.qty(pg_temp.t('j_frozen_open')), 100::numeric, '«Se acabó» deja el del congelador');
-- Y si solo queda el congelado, ese.
select pg_temp.conf(-1, 'dinner', '[]', jsonb_build_array(pg_temp.t('jamon')));
select is(pg_temp.qty(pg_temp.t('j_frozen_open')), 0::numeric, 'sin nada fuera, «Se acabó» vacía el congelado');

select * from finish();
rollback;
