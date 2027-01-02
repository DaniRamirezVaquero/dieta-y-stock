begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'admin@test.local');

create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create function pg_temp.food(n text, extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('name', n, 'category', 'other', 'kcal_100g', 82, 'protein_100g', 0.1,
    'carbs_100g', 2.6, 'fat_100g', 0, 'default_store', 'mercadona', 'default_location', 'pantry',
    'is_pantry_staple', false) || extra;
$$;
create function pg_temp.t(k text) returns uuid language sql as $$ select current_setting('test.' || k)::uuid $$;
create function pg_temp.mark(k text) returns boolean language sql as $$
  select has_alcohol from public.foods where id = pg_temp.t(k)
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select set_config('test.hid', public.create_household('Casa A', 'usuario 1')::text, true);

select set_config('test.jerez', public.save_food(pg_temp.t('hid'), pg_temp.food('Vino de Jerez'), '[]')::text, true);
select set_config('test.champan', public.save_food(pg_temp.t('hid'), pg_temp.food('CHAMPÁN brut'), '[]')::text, true);
select set_config('test.vinagre', public.save_food(pg_temp.t('hid'), pg_temp.food('Vinagre de vino'), '[]')::text, true);
select set_config('test.sin', public.save_food(pg_temp.t('hid'), pg_temp.food('Cerveza sin alcohol'), '[]')::text, true);
select set_config('test.levadura', public.save_food(pg_temp.t('hid'), pg_temp.food('Levadura de cerveza'), '[]')::text, true);

select ok(pg_temp.mark('jerez'), 'sin decir la marca, se propone por el nombre');
select ok(pg_temp.mark('champan'), 'sin mayúsculas ni tildes');
select ok(not pg_temp.mark('vinagre'), 'palabra completa');
select ok(not pg_temp.mark('sin'), 'lo que dice sin alcohol no');
select ok(not pg_temp.mark('levadura'), 'solo al principio del nombre');

select public.save_food(pg_temp.t('hid'),
  pg_temp.food('Vino de Jerez', '{"has_alcohol":false}') || jsonb_build_object('id', pg_temp.t('jerez')), '[]');
select ok(not pg_temp.mark('jerez'), 'desmarcarlo se guarda');
select public.save_food(pg_temp.t('hid'), pg_temp.food('Vino de Jerez') || jsonb_build_object('id', pg_temp.t('jerez')), '[]');
select ok(not pg_temp.mark('jerez'), 'guardar sin la clave no lo toca');

select set_config('test.manual', public.save_food(pg_temp.t('hid'), pg_temp.food('Licor casero', '{"has_alcohol":false}'), '[]')::text, true);
select ok(not pg_temp.mark('manual'), 'al crear, la clave manda');

select * from finish();
rollback;
