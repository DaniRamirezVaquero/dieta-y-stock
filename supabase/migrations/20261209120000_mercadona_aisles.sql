-- Pasillos de Mercadona (fase 31): la lista de la compra agrupa lo de Mercadona por sección, en el orden de la tienda
-- online. El sync guarda el nombre de la categoría raíz y la posición de cada subcategoría en el árbol de la API
-- (contador creciente: raíz y luego subcategoría). Nulables hasta la siguiente sincronización del árbol; el cliente
-- ordena con nulls last. Sin RLS nueva: la lectura de authenticated ya cubre la tabla entera.
alter table public.mercadona_categories
  add column root_name text check (root_name is null or length(root_name) between 1 and 120),
  add column position integer check (position is null or position >= 0);

-- El árbol se vuelve a pedir cada 7 días; sin esto, las columnas nuevas tardarían hasta una semana en rellenarse. Con
-- alguna categoría sin posición el cron llama al sync, y este vuelve a leer el árbol (index.ts: treeIsStale o
-- categorías sin posición).
create or replace function private.invoke_mercadona_sync() returns void
language plpgsql security definer set search_path = '' as $$
declare
  fn_url text;
  fn_secret text;
begin
  if exists (select 1 from public.mercadona_categories)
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
