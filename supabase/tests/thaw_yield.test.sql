-- Fase 54: `foods.thaw_yield` (fracción útil al descongelar) se guarda con save_food y respeta su rango.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'admin@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.food(extra jsonb default '{}') returns uuid language sql as $$
  select public.save_food(pg_temp.hid(), jsonb_build_object('name', 'Gambas', 'category', 'protein', 'kcal_100g', 70,
    'protein_100g', 15, 'carbs_100g', 0, 'fat_100g', 1, 'default_store', 'mercadona', 'default_location', 'freezer',
    'is_pantry_staple', false, 'stock_mode', 'weighed') || extra, '[]');
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);

-- 1. Nuevo sin dato: nulo.
select set_config('test.f', pg_temp.food()::text, true);
select is((select thaw_yield from public.foods where id = current_setting('test.f')::uuid), null, 'sin dato, sin rendimiento');

-- 2. Se guarda al editar.
select public.save_food(pg_temp.hid(), jsonb_build_object('id', current_setting('test.f'), 'name', 'Gambas', 'category', 'protein',
  'kcal_100g', 70, 'protein_100g', 15, 'carbs_100g', 0, 'fat_100g', 1, 'default_store', 'mercadona',
  'default_location', 'freezer', 'thaw_yield', '0.72'), '[]');
select is((select thaw_yield from public.foods where id = current_setting('test.f')::uuid), 0.72, 'se guarda el rendimiento');

-- 3. Clave ausente: no se toca.
select public.save_food(pg_temp.hid(), jsonb_build_object('id', current_setting('test.f'), 'name', 'Gambas', 'category', 'protein',
  'kcal_100g', 70, 'protein_100g', 15, 'carbs_100g', 0, 'fat_100g', 1, 'default_store', 'mercadona',
  'default_location', 'freezer'), '[]');
select is((select thaw_yield from public.foods where id = current_setting('test.f')::uuid), 0.72, 'clave ausente: se conserva');

-- 4. Clave vacía: se quita.
select public.save_food(pg_temp.hid(), jsonb_build_object('id', current_setting('test.f'), 'name', 'Gambas', 'category', 'protein',
  'kcal_100g', 70, 'protein_100g', 15, 'carbs_100g', 0, 'fat_100g', 1, 'default_store', 'mercadona',
  'default_location', 'freezer', 'thaw_yield', ''), '[]');
select is((select thaw_yield from public.foods where id = current_setting('test.f')::uuid), null, 'clave vacía: se quita');

-- 5. Fuera de rango no se acepta.
select throws_ok($$select pg_temp.food('{"thaw_yield":"1.5"}')$$, '23514', null, 'más de 1 no vale');

select * from finish();
rollback;
