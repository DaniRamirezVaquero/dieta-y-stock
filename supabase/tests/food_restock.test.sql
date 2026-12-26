-- #248: mínimo en casa («cuando queden N envases, pedir M») guardado con la ficha.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'admin@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.hid() returns uuid language sql as $$ select current_setting('test.hid')::uuid $$;
create function pg_temp.food(extra jsonb) returns uuid language sql as $$
  select public.save_food(pg_temp.hid(), jsonb_build_object('name', 'Leche', 'category', 'other', 'kcal_100g', 47,
    'protein_100g', 3, 'carbs_100g', 5, 'fat_100g', 2, 'default_store', 'mercadona', 'default_location', 'pantry',
    'stock_mode', 'by_pack') || extra, '[]');
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.leche', pg_temp.food('{"restock_at":"1","restock_qty":"6"}')::text, true);

select results_eq(
  $$ select restock_at, restock_qty from public.foods where id = current_setting('test.leche')::uuid $$,
  $$ values (1.0::numeric(4,1), 6.0::numeric(4,1)) $$, 'el mínimo se guarda al crear');

select pg_temp.food(jsonb_build_object('id', current_setting('test.leche')));
select is((select restock_at from public.foods where id = current_setting('test.leche')::uuid), 1.0, 'sin las claves no se toca');

select pg_temp.food(jsonb_build_object('id', current_setting('test.leche'), 'restock_at', '0', 'restock_qty', '2'));
select is((select restock_at from public.foods where id = current_setting('test.leche')::uuid), 0.0, 'cero es un mínimo válido');

select pg_temp.food(jsonb_build_object('id', current_setting('test.leche'), 'restock_at', '', 'restock_qty', ''));
select is((select restock_qty from public.foods where id = current_setting('test.leche')::uuid), null::numeric, 'vacío lo quita');

select throws_ok(
  $$ select pg_temp.food(jsonb_build_object('id', current_setting('test.leche'), 'restock_at', '1', 'restock_qty', '')) $$,
  '23514', null, 'van los dos o ninguno');

select * from finish();
rollback;
