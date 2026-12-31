begin;
create extension if not exists pgtap with schema extensions;
select plan(57);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.logout() returns void language sql as $$
  select set_config('request.jwt.claims', '', true), set_config('role', 'anon', true);
$$;
create function pg_temp.food(n text, product text default null) returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'protein', 'kcal_100g', 110, 'protein_100g', 23,
    'carbs_100g', 0, 'fat_100g', 2, 'default_store', 'mercadona', 'default_location', 'fridge',
    'is_pantry_staple', false, 'mercadona_product_id', product);
$$;
create function pg_temp.hid_a() returns uuid language sql as $$ select current_setting('test.hid_a')::uuid $$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.receipt(code text, lines jsonb) returns jsonb language sql as $$
  select jsonb_build_object('code', code, 'purchased_on', '2026-10-24', 'list_week', '2026-10-26', 'lines', lines);
$$;
create function pg_temp.line(alias text, food uuid, product text) returns jsonb language sql as $$
  select jsonb_build_object('alias', alias, 'action', 'stock', 'food_id', food, 'unit_grams', 520, 'quantity', 520)
    || case when product is null then '{}'::jsonb else jsonb_build_object('product_id', product) end;
$$;

-- Productos de prueba: se vacía la copia del seed (todo se deshace con el rollback).
delete from public.mercadona_products;
delete from public.mercadona_categories;
insert into public.mercadona_products (id, display_name, packaging, size_format, unit_size, approx_size, search_name, published)
values
  ('9001', 'Filetes pechuga de pollo', 'Bandeja', 'kg', 0.52, true, 'filetes pechuga de pollo bandeja', true),
  ('9002', 'Pechugas enteras de pollo', 'Bandeja', 'kg', 0.58, true, 'pechugas enteras de pollo bandeja', true),
  ('9003', 'Pechuga de pavo', 'Bandeja', 'kg', 0.3, false, 'pechuga de pavo bandeja', true),
  ('9004', 'Pechuga de pollo vieja', 'Bandeja', 'kg', 0.4, false, 'pechuga de pollo vieja bandeja', false);
insert into public.mercadona_categories (id, name, root_id) values (38, 'Aves y pollo', 12);
insert into public.mercadona_categories (id, name, root_id, root_name, position, synced_at, seen_at)
values (500, 'Detergentes', 26, 'Limpieza y hogar', 1, now(), now());
insert into public.mercadona_products (id, display_name, packaging, category_id, size_format, unit_size, search_name, published)
values
  ('9101', 'Papel higiénico doble rollo', 'Paquete', 500, 'ud', 12, 'papel higienico doble rollo paquete', true),
  ('9102', 'Detergente líquido', 'Botella', 500, 'l', 2, 'detergente liquido botella', true);

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid_a', public.create_household('Casa A', 'Daniel')::text, true);
select set_config('test.pollo', public.save_food(pg_temp.hid_a(), pg_temp.food('Pollo'), '[]')::text, true);
select set_config('test.atun', public.save_food(pg_temp.hid_a(), pg_temp.food('Atún'), '[]')::text, true);
select set_config('test.vinc', public.save_food(pg_temp.hid_a(), pg_temp.food('Vinculado', '9002'), '[]')::text, true);
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select set_config('test.hid_c', public.create_household('Casa C', 'Intruso')::text, true);
select set_config('test.food_c', public.save_food(current_setting('test.hid_c')::uuid, pg_temp.food('Pollo C'), '[]')::text, true);

-- 1-4. RLS y permisos
select ok((select relrowsecurity from pg_class where oid = 'public.mercadona_products'::regclass), 'RLS en mercadona_products');
select ok((select relrowsecurity from pg_class where oid = 'public.mercadona_categories'::regclass), 'RLS en mercadona_categories');
select ok(
  not (has_table_privilege('authenticated', 'public.mercadona_products', 'insert')
    or has_table_privilege('authenticated', 'public.mercadona_products', 'update')
    or has_table_privilege('authenticated', 'public.mercadona_products', 'delete')
    or has_table_privilege('authenticated', 'public.mercadona_categories', 'insert')
    or has_table_privilege('authenticated', 'public.mercadona_categories', 'update')
    or has_table_privilege('authenticated', 'public.mercadona_categories', 'delete')),
  'authenticated no escribe en la copia'
);
select ok(
  not (has_table_privilege('anon', 'public.mercadona_products', 'select')
    or has_table_privilege('anon', 'public.mercadona_categories', 'select')),
  'anon no lee la copia'
);

-- 5-7. Lectura y escrituras rechazadas
select is((select count(*)::int from public.mercadona_products), 6, 'authenticated lee los productos (también de otra casa)');
select throws_ok($$insert into public.mercadona_products (id, display_name, search_name) values ('1', 'x', 'x')$$,
  '42501', null, 'authenticated no inserta productos');
select throws_ok($$update public.mercadona_products set display_name = 'x'$$,
  '42501', null, 'authenticated no actualiza productos');
select throws_ok($$delete from public.mercadona_categories$$, '42501', null, 'authenticated no borra categorías');

-- 9-13. Búsqueda
select ok(
  (select array_agg(id order by id) @> array['9001', '9002'] and not (array_agg(id) @> array['9004'])
   from public.search_mercadona_products('pechuga pollo')),
  'la búsqueda encuentra los publicados y no el despublicado');
select is((select id from public.search_mercadona_products('filetes pechuga') limit 1), '9001', 'el mejor resultado va primero');
select is((select count(*)::int from public.search_mercadona_products('p')), 0, 'con 1 carácter no devuelve nada');
select is((select count(*)::int from public.search_mercadona_products('pechuga', 50)), 0, 'con lim fuera de rango no devuelve nada');
select is((select count(*)::int from public.search_mercadona_products('pollo vieja') where id = '9004'), 0, 'los no publicados no salen');

-- 14-16. Propuestas para varias líneas
select ok(
  (select count(*) from public.suggest_mercadona_products(array['pechuga 2 und', 'zzzz'])
   where query = 'pechuga 2 und') between 1 and 3,
  'como mucho 3 propuestas por consulta'
);
select is((select count(*)::int from public.suggest_mercadona_products(array['pechuga 2 und', 'zzzz']) where query = 'zzzz'),
  0, 'una consulta sin parecido no propone nada');
select throws_ok(
  $$select * from public.suggest_mercadona_products((select array_agg('pechuga ' || g) from generate_series(1, 201) g))$$,
  'P0001', 'invalid_query', 'más de 200 consultas se rechaza');

-- Ámbito de búsqueda (migración mercadona_household): food por defecto y en la llamada antigua, household solo
-- casa, all todo; un ámbito desconocido no devuelve nada ni propone.
select is((select count(*)::int from public.search_mercadona_products('papel higienico')), 0,
  'sin ámbito (llamada antigua de 2 argumentos) no sale lo de casa');
select is((select count(*)::int from public.search_mercadona_products('papel higienico', 12, 'food')), 0,
  'con ámbito food no sale el papel higiénico');
select is((select id from public.search_mercadona_products('papel higienico', 12, 'household') limit 1), '9101',
  'con ámbito household sale el papel higiénico');
select is((select id from public.search_mercadona_products('detergente', 12, 'all') limit 1), '9102',
  'con ámbito all sale el detergente');
select ok((select count(*) from public.search_mercadona_products('pechuga', 12, 'all')) > 0
  and (select count(*) from public.search_mercadona_products('pechuga', 12, 'household')) = 0,
  'all incluye la comida y household la excluye');
select is((select count(*)::int from public.search_mercadona_products('papel', 12, 'casa')), 0,
  'un ámbito desconocido no devuelve nada');
select is((select count(*)::int from public.suggest_mercadona_products(array['detergente liquido'])), 0,
  'las propuestas sin ámbito no proponen casa');
select is((select product_id from public.suggest_mercadona_products(array['detergente liquido'], 'all') limit 1), '9102',
  'las propuestas con ámbito all proponen el detergente (ticket)');
select is((select product_id from public.suggest_mercadona_products(array['higienico doble roll'], 'all') limit 1), '9101',
  'la línea de ticket «HIGIENICO DOBLE ROLL» propone el papel higiénico');
select throws_ok($$select * from public.suggest_mercadona_products(array['detergente'], 'casa')$$,
  'P0001', 'invalid_query', 'un ámbito desconocido en propuestas se rechaza');

-- 17-20. save_food v4
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is((select mercadona_product_id from public.foods where id = pg_temp.t('vinc')), '9002', 'save_food guarda el producto al crear');
select public.save_food(pg_temp.hid_a(), pg_temp.food('Pollo', '9001') || jsonb_build_object('id', pg_temp.t('pollo')), '[]');
select is((select mercadona_product_id from public.foods where id = pg_temp.t('pollo')), '9001', 'save_food vincula al actualizar');
select public.save_food(pg_temp.hid_a(), pg_temp.food('Pollo', '') || jsonb_build_object('id', pg_temp.t('pollo')), '[]');
select is((select mercadona_product_id from public.foods where id = pg_temp.t('pollo')), null, 'save_food quita el vínculo con cadena vacía');
select throws_ok(
  $$select public.save_food(current_setting('test.hid_a')::uuid,
      jsonb_build_object('name', 'Raro', 'category', 'protein', 'kcal_100g', 1, 'protein_100g', 1, 'carbs_100g', 0,
        'fat_100g', 0, 'default_store', 'mercadona', 'default_location', 'fridge', 'mercadona_product_id', '77777'), '[]')$$,
  'P0001', 'product_not_found', 'un producto inexistente da product_not_found'
);

-- 21-27. import_receipt v2
select public.import_receipt(pg_temp.hid_a(), pg_temp.receipt('V1', jsonb_build_array(pg_temp.line('pechuga 2 und', pg_temp.t('pollo'), '9001'))));
select is((select mercadona_product_id from public.foods where id = pg_temp.t('pollo')), '9001',
  'import_receipt vincula un alimento sin vínculo');
select public.import_receipt(pg_temp.hid_a(), pg_temp.receipt('V2', jsonb_build_array(pg_temp.line('pechuga otra', pg_temp.t('pollo'), '9002'))));
select is((select mercadona_product_id from public.foods where id = pg_temp.t('pollo')), '9001',
  'import_receipt no pisa un vínculo existente');
select public.import_receipt(pg_temp.hid_a(), pg_temp.receipt('V3', jsonb_build_array(pg_temp.line('atun x', pg_temp.t('atun'), '88888'))));
select is((select mercadona_product_id from public.foods where id = pg_temp.t('atun')), null,
  'un producto inexistente no vincula ni rompe la importación');
select is((select count(*)::int from public.receipts where code = 'V3'), 1, 'y el ticket se importa igual');
select public.import_receipt(pg_temp.hid_a(), pg_temp.receipt('V4', jsonb_build_array(pg_temp.line('atun y', pg_temp.t('atun'), null))));
select is((select mercadona_product_id from public.foods where id = pg_temp.t('atun')), null, 'sin product_id no cambia nada');
select throws_ok(
  $$select public.import_receipt(current_setting('test.hid_a')::uuid, jsonb_build_object('code', 'V5', 'purchased_on', '2026-10-24',
      'list_week', '2026-10-26', 'lines', jsonb_build_array(jsonb_build_object('alias', 'a', 'action', 'stock',
        'food_id', current_setting('test.atun'), 'unit_grams', 1, 'quantity', 1, 'product_id', 'abc'))))$$,
  'P0001', 'invalid_receipt', 'un product_id no numérico se rechaza'
);
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok(
  $$select public.import_receipt(current_setting('test.hid_c')::uuid, jsonb_build_object('code', 'V6', 'purchased_on', '2026-10-24',
      'list_week', '2026-10-26', 'lines', jsonb_build_array(jsonb_build_object('alias', 'a', 'action', 'stock',
        'food_id', current_setting('test.atun'), 'unit_grams', 1, 'quantity', 1, 'product_id', '9001'))))$$,
  'P0001', 'not_found', 'no vincula un alimento de otra casa'
);

-- 28-30. Cron y permisos del disparo
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select ok(not has_function_privilege('authenticated', 'private.invoke_mercadona_sync()', 'execute'),
  'authenticated no ejecuta invoke_mercadona_sync');
reset role;
select is((select count(*)::int from cron.job where jobname = 'mercadona-sync'), 1, 'existe el job de cron');
select ok(not has_function_privilege('anon', 'public.search_mercadona_products(text, int, text)', 'execute'),
  'anon no ejecuta la búsqueda');

-- 31-32. El disparo sale pronto si todo está al día (una categoría reciente y copiada)
select ok(has_function_privilege('authenticated', 'public.suggest_mercadona_products(text[], text)', 'execute'),
  'authenticated ejecuta las propuestas');
select ok(has_function_privilege('authenticated', 'public.search_mercadona_products(text, int, text)', 'execute'),
  'authenticated ejecuta la búsqueda');

-- 33-36. Arreglos (migración mercadona_fixes): save_food v5, límite de longitud y uso del índice
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select public.save_food(pg_temp.hid_a(), pg_temp.food('Pollo', '9001') || jsonb_build_object('id', pg_temp.t('pollo')), '[]');
select public.save_food(pg_temp.hid_a(),
  (pg_temp.food('Pollo') - 'mercadona_product_id') || jsonb_build_object('id', pg_temp.t('pollo'), 'kcal_100g', 120), '[]');
select is((select mercadona_product_id from public.foods where id = pg_temp.t('pollo')), '9001',
  'save_food sin la clave no toca el vínculo (un ticket pudo vincularlo con la ficha abierta)');
select is((select kcal_100g from public.foods where id = pg_temp.t('pollo')), 120::numeric,
  'y el resto de campos sí se guarda');
select lives_ok($$select * from public.search_mercadona_products(repeat('pechuga ', 50))$$,
  'una consulta de más de 100 caracteres se recorta y no rompe');
select is((select count(*)::int from public.search_mercadona_products('%%')), 0,
  'los comodines de LIKE de la consulta no se interpretan');

-- 37. La búsqueda filtra con el predicado que usa el índice GIN (sin seqscan, con la tabla de prueba tan pequeña)
reset role;
set local enable_seqscan = off;
create function pg_temp.plan_text(sql text) returns text language plpgsql as $$
declare line text; out text := '';
begin
  for line in execute 'explain ' || sql loop out := out || line || E'
'; end loop;
  return out;
end;
$$;
select matches(
  pg_temp.plan_text($$select 1 from public.mercadona_products p
    where p.published and (p.search_name like '%pechuga%' or 'pechuga' operator(extensions.<%) p.search_name)$$),
  'mercadona_products_search_idx',
  'el filtro de la búsqueda usa el índice GIN');
set local enable_seqscan = on;

-- 38. Umbral propio de cada RPC: «pechuga cerdo asado» se parece 0.42 a las pechugas: la búsqueda (0.3) las
-- da y las propuestas (0.5) no.
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select ok(
  (select count(*) from public.search_mercadona_products('pechuga cerdo asado')) > 0
  and (select count(*) from public.suggest_mercadona_products(array['pechuga cerdo asado'])) = 0,
  'la búsqueda usa 0.3 y las propuestas 0.5');

-- 39-41. private.invoke_mercadona_sync: salida temprana (se cuentan las peticiones en la cola de pg_net)
reset role;
delete from vault.secrets where name in ('mercadona_sync_url', 'notifications_cron_secret');
select vault.create_secret('http://kong:8000/functions/v1/mercadona-sync', 'mercadona_sync_url');
select vault.create_secret('secreto-de-prueba', 'notifications_cron_secret');
create temp table sync_probe (n int);
insert into sync_probe select count(*)::int from net.http_request_queue;

update public.mercadona_categories set synced_at = now(), seen_at = now(), position = coalesce(position, 0);
update public.mercadona_categories set root_name = 'Carne' where id = 38;
select private.invoke_mercadona_sync();
select is((select count(*)::int from net.http_request_queue), (select n from sync_probe),
  'con categorías copiadas y al día (también las de casa) no hace ninguna petición');

delete from public.mercadona_categories where root_id between 20 and 26;
select private.invoke_mercadona_sync();
select is((select count(*)::int from net.http_request_queue), (select n + 1 from sync_probe),
  'sin raíces de casa vuelve a pedir el árbol aunque esté al día (repoblación)');
insert into public.mercadona_categories (id, name, root_id, root_name, position, synced_at, seen_at)
values (500, 'Detergentes', 26, 'Limpieza y hogar', 1, now(), now());

update public.mercadona_categories set synced_at = null;
select private.invoke_mercadona_sync();
select is((select count(*)::int from net.http_request_queue), (select n + 2 from sync_probe),
  'con una categoría sin copiar hace una petición');

update public.mercadona_categories set synced_at = now(), seen_at = now() - interval '8 days';
select private.invoke_mercadona_sync();
select is((select count(*)::int from net.http_request_queue), (select n + 3 from sync_probe),
  'con el árbol visto hace más de 7 días vuelve a pedirlo');

-- 44-46. Pasillos (migración mercadona_aisles): sin posición vuelve a pedir el árbol, y un miembro lee sección y posición
update public.mercadona_categories set seen_at = now(), position = null;
select private.invoke_mercadona_sync();
select is((select count(*)::int from net.http_request_queue), (select n + 4 from sync_probe),
  'con una categoría sin posición vuelve a pedir el árbol');
update public.mercadona_categories set position = 0;
select throws_ok($$update public.mercadona_categories set position = -1$$, '23514', null,
  'la posición no puede ser negativa');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select results_eq($$select root_name, position from public.mercadona_categories where id = 38$$,
  $$values ('Carne'::text, 0)$$, 'un miembro lee la sección y la posición de la categoría');
reset role;

-- 42-43. El umbral no va en la definición (en producción solo un superusuario puede fijar ese parámetro en un
-- CREATE FUNCTION) y las RPC no dejan el valor cambiado al resto de la transacción.
reset role;
select ok(
  not exists (
    select 1 from pg_proc p, unnest(coalesce(p.proconfig, '{}')) c
    where p.oid in ('public.search_mercadona_products(text, int, text)'::regprocedure,
      'public.suggest_mercadona_products(text[], text)'::regprocedure)
      and c like 'pg_trgm.%'),
  'las RPC de Mercadona no fijan pg_trgm en su definición');
select set_config('pg_trgm.word_similarity_threshold', '0.7', true);
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select count(*) from public.search_mercadona_products('pechuga');
select count(*) from public.suggest_mercadona_products(array['pechuga']);
select is(current_setting('pg_trgm.word_similarity_threshold'), '0.7',
  'las RPC devuelven el umbral que había');

select * from finish();
rollback;
