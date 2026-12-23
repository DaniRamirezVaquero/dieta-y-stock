-- El build de producción en Vercel pregunta qué migraciones hay antes de publicar el cliente (con la anon key, que es la
-- única que tiene). Solo devuelve nombres, que ya son públicos en el repositorio.
create function public.applied_migrations() returns setof text
language sql stable security definer set search_path = '' as $$
  select name from supabase_migrations.schema_migrations where name is not null;
$$;
revoke all on function public.applied_migrations() from public;
grant execute on function public.applied_migrations() to anon, authenticated;
