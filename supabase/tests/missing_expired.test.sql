begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(3);

select ok(
  pg_get_functiondef('private.missing_items(uuid, public.meal_needs[], public.meal_needs[])'::regprocedure)
    like '%l.opened_on + f.open_days < current_date%',
  'el aviso «Falta» no cuenta lo abierto y caducado');
select ok(
  pg_get_functiondef('private.missing_items(uuid, public.meal_needs[], public.meal_needs[])'::regprocedure)
    like '%l.location <> ''freezer''%',
  'lo del congelador no se estropea');
select lives_ok(
  $$ select private.missing_items('00000000-0000-0000-0000-000000000000', '{}', '{}') $$,
  'la función sigue ejecutándose');

select * from finish();
rollback;
