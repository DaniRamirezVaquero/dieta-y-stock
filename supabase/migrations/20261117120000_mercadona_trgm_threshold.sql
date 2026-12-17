-- La búsqueda y las propuestas de 20261116120000_mercadona_fixes fijaban el umbral con una cláusula
-- `set pg_trgm.word_similarity_threshold = …` en la definición de la función. En Supabase (producción) las
-- migraciones no corren como superusuario y, si la librería de pg_trgm aún no está cargada en la sesión, el
-- parámetro es un «placeholder» que solo un superusuario puede fijar en un CREATE FUNCTION:
--   ERROR 42501: permission denied to set parameter "pg_trgm.word_similarity_threshold"
-- Aquí el umbral se fija en tiempo de ejecución con set_config(…, true) (parámetro USERSET: vale cualquier rol),
-- se ejecuta la consulta con el operador <% (sigue usando el índice GIN) y se devuelve el valor anterior para no
-- dejar el cambio al resto de la transacción. Mismo comportamiento: 0.3 en la búsqueda y 0.5 en las propuestas.
-- Además se filtra con word_similarity(…) >= umbral para que el resultado no dependa del parámetro aunque algo
-- lo cambie entre medias.

create or replace function public.search_mercadona_products(q text, lim int default 12)
returns setof public.mercadona_products
language plpgsql stable security invoker
set search_path = '' as $$
declare
  threshold constant real := 0.3;
  needle text := left(lower(trim(coalesce(q, ''))), 100);
  pattern text := '%' || replace(replace(replace(left(lower(trim(coalesce(q, ''))), 100), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  previous text;
begin
  if length(needle) < 2 or lim not between 1 and 20 then
    return;
  end if;
  previous := current_setting('pg_trgm.word_similarity_threshold', true);
  perform set_config('pg_trgm.word_similarity_threshold', threshold::text, true);
  return query
  select p.*
  from public.mercadona_products p
  where p.published
    and (p.search_name like pattern
      or (needle operator(extensions.<%) p.search_name
        and extensions.word_similarity(needle, p.search_name) >= threshold))
  order by extensions.word_similarity(needle, p.search_name) desc, length(p.display_name)
  limit lim;
  perform set_config('pg_trgm.word_similarity_threshold', coalesce(nullif(previous, ''), '0.6'), true);
end;
$$;

-- Hasta 3 propuestas por consulta, para todas las líneas nuevas de un ticket de una sola vez.
create or replace function public.suggest_mercadona_products(queries text[])
returns table (query text, product_id text, rank int)
language plpgsql stable security invoker
set search_path = '' as $$
declare
  threshold constant real := 0.5;
  previous text;
begin
  if queries is null or coalesce(array_length(queries, 1), 0) > 200 then
    raise exception 'invalid_query';
  end if;
  previous := current_setting('pg_trgm.word_similarity_threshold', true);
  perform set_config('pg_trgm.word_similarity_threshold', threshold::text, true);
  return query
  select qs.q, s.id, s.n::int
  from (
    select distinct left(lower(trim(x)), 100) as q from unnest(queries) x where length(trim(x)) >= 2
  ) qs
  cross join lateral (
    select p.id, row_number() over (
      order by extensions.word_similarity(qs.q, p.search_name) desc, length(p.display_name)
    ) as n
    from public.mercadona_products p
    where p.published
      and qs.q operator(extensions.<%) p.search_name
      and extensions.word_similarity(qs.q, p.search_name) >= threshold
    order by extensions.word_similarity(qs.q, p.search_name) desc, length(p.display_name)
    limit 3
  ) s;
  perform set_config('pg_trgm.word_similarity_threshold', coalesce(nullif(previous, ''), '0.6'), true);
end;
$$;

-- create or replace conserva los permisos, pero se repiten para que la migración se lea sola.
revoke execute on function public.search_mercadona_products(text, int) from public, anon;
revoke execute on function public.suggest_mercadona_products(text[]) from public, anon;
grant execute on function public.search_mercadona_products(text, int) to authenticated;
grant execute on function public.suggest_mercadona_products(text[]) to authenticated;
