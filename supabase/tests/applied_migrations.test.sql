-- El build de Vercel consulta las migraciones aplicadas sin sesión.
begin;
create extension if not exists pgtap with schema extensions;
select plan(2);

select set_config('role', 'anon', true);
select ok('applied_migrations' in (select public.applied_migrations()), 'anon ve los nombres');
select throws_ok('select * from supabase_migrations.schema_migrations', '42501', null, 'pero no la tabla');

select * from finish();
rollback;
