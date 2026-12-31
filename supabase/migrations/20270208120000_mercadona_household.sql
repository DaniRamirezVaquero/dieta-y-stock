-- Productos de casa en la copia de Mercadona: el sync copia también las raíces que no son comida (20 a 26:
-- cuidado del hogar, limpieza, bebé…) para poder añadir papel higiénico, detergente o champú a la lista de la
-- compra desde el buscador. La búsqueda gana un ámbito explícito, `scope`, compatible hacia atrás:
--   'food'      comida y bebida (por defecto: la llamada antigua de 2 argumentos sigue devolviendo solo comida)
--   'household' solo casa (raíz de la categoría entre 20 y 26)
--   'all'       todo (añadir a la lista de la compra y ticket, donde puede venir cualquier cosa)
-- Un producto sin categoría conocida (category_id nulo o categoría ya podada del árbol) cuenta como comida, para
-- no perder productos viejos en la búsqueda de alimentos. Un ámbito desconocido no devuelve nada en la búsqueda
-- (como un `lim` fuera de rango) y se rechaza en las propuestas (como más de 200 consultas).
--
-- Añadir un parámetro con valor por defecto crea una sobrecarga si no se borra antes la función anterior, y la
-- llamada de 2 argumentos quedaría ambigua: se borran las dos y se crean con el parámetro nuevo. Se repiten los
-- permisos, incluido el de service_role de la migración del MCP (buscar_mercadona sigue en ámbito comida).

drop function public.search_mercadona_products(text, int);
drop function public.suggest_mercadona_products(text[]);

create function public.search_mercadona_products(q text, lim int default 12, scope text default 'food')
returns setof public.mercadona_products
language plpgsql stable security invoker
set search_path = '' as $$
declare
  threshold constant real := 0.3;
  needle text := left(lower(trim(coalesce(q, ''))), 100);
  pattern text := '%' || replace(replace(replace(left(lower(trim(coalesce(q, ''))), 100), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  previous text;
begin
  if length(needle) < 2 or lim not between 1 and 20 or scope not in ('food', 'household', 'all') then
    return;
  end if;
  previous := current_setting('pg_trgm.word_similarity_threshold', true);
  perform set_config('pg_trgm.word_similarity_threshold', threshold::text, true);
  return query
  select p.*
  from public.mercadona_products p
  left join public.mercadona_categories c on c.id = p.category_id
  where p.published
    and (scope = 'all'
      or (scope = 'household' and c.root_id between 20 and 26)
      or (scope = 'food' and (c.root_id is null or c.root_id not between 20 and 26)))
    and (p.search_name like pattern
      or (needle operator(extensions.<%) p.search_name
        and extensions.word_similarity(needle, p.search_name) >= threshold))
  order by extensions.word_similarity(needle, p.search_name) desc, length(p.display_name)
  limit lim;
  perform set_config('pg_trgm.word_similarity_threshold', coalesce(nullif(previous, ''), '0.6'), true);
end;
$$;

-- Hasta 3 propuestas por consulta, para todas las líneas nuevas de un ticket de una sola vez. El ticket pide
-- scope 'all' (puede traer casa); sin ámbito, solo comida, como antes.
create function public.suggest_mercadona_products(queries text[], scope text default 'food')
returns table (query text, product_id text, rank int)
language plpgsql stable security invoker
set search_path = '' as $$
declare
  threshold constant real := 0.5;
  previous text;
begin
  if queries is null or coalesce(array_length(queries, 1), 0) > 200 or scope not in ('food', 'household', 'all') then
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
    left join public.mercadona_categories c on c.id = p.category_id
    where p.published
      and (scope = 'all'
        or (scope = 'household' and c.root_id between 20 and 26)
        or (scope = 'food' and (c.root_id is null or c.root_id not between 20 and 26)))
      and qs.q operator(extensions.<%) p.search_name
      and extensions.word_similarity(qs.q, p.search_name) >= threshold
    order by extensions.word_similarity(qs.q, p.search_name) desc, length(p.display_name)
    limit 3
  ) s;
  perform set_config('pg_trgm.word_similarity_threshold', coalesce(nullif(previous, ''), '0.6'), true);
end;
$$;

revoke execute on function public.search_mercadona_products(text, int, text) from public, anon;
revoke execute on function public.suggest_mercadona_products(text[], text) from public, anon;
grant execute on function public.search_mercadona_products(text, int, text) to authenticated;
grant execute on function public.suggest_mercadona_products(text[], text) to authenticated;
grant execute on function public.search_mercadona_products(text, int, text) to service_role;

-- Repoblación: la copia anterior solo tiene raíces de comida. Sin ninguna raíz de casa el cron no sale pronto,
-- aunque el árbol se viera hace menos de 7 días, y el sync vuelve a pedir el árbol en la siguiente hora. Las
-- subcategorías de casa entran con synced_at nulo y se copian en los primeros lotes (25 por hora).
create or replace function private.invoke_mercadona_sync() returns void
language plpgsql security definer set search_path = '' as $$
declare
  fn_url text;
  fn_secret text;
begin
  if exists (select 1 from public.mercadona_categories)
    and exists (select 1 from public.mercadona_categories c where c.root_id between 20 and 26)
    and not exists (
      select 1 from public.mercadona_categories c
      where c.synced_at is null or c.synced_at < now() - interval '7 days' or c.position is null
    )
    and (select max(c.seen_at) from public.mercadona_categories c) > now() - interval '7 days' then
    return;
  end if;
  select decrypted_secret into fn_url from vault.decrypted_secrets where name = 'mercadona_sync_url';
  select decrypted_secret into fn_secret from vault.decrypted_secrets where name = 'notifications_cron_secret';
  if fn_url is null or fn_secret is null then
    return;
  end if;
  perform net.http_post(
    url := fn_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', fn_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 5000
  );
end;
$$;

revoke execute on function private.invoke_mercadona_sync() from public, anon, authenticated;
