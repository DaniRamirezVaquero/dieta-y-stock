-- Fase 11: copia del surtido de Mercadona (sin precios) que mantiene un cron con la Edge Function
-- mercadona-sync. Sirve para proponer productos en la revisión del ticket, vincular alimentos a un producto
-- (formato de compra, EAN y macros de Open Food Facts) y enseñar la foto en la lista de la compra.

-- pg_trgm va en el esquema extensions: con search_path = '' hay que cualificar sus funciones y operadores.
create extension if not exists pg_trgm with schema extensions;

-- ATENCIÓN: estas dos tablas rompen a propósito la plantilla de RLS por hogar. Son un dato público y global
-- (el surtido de Mercadona), sin household_id: lo leen todos los usuarios autenticados y solo lo escribe el
-- sync (service_role, que salta la RLS). No guardan ningún dato de precio.
create table public.mercadona_categories (
  id integer primary key,                         -- id de subcategoría de la API
  name text not null check (length(name) between 1 and 120),
  root_id integer not null,
  synced_at timestamptz,                          -- null = nunca copiada
  seen_at timestamptz not null default now()      -- última vez que apareció en el árbol
);

create table public.mercadona_products (
  id text primary key check (id ~ '^[0-9]{1,10}$'),
  display_name text not null check (length(display_name) between 1 and 200),
  packaging text check (length(packaging) <= 60),
  thumbnail_url text check (thumbnail_url ~ '^https://prod-mercadona\.imgix\.net/'),
  category_id integer,
  size_format text check (size_format in ('kg', 'l', 'ud')),
  unit_size numeric(9,3) check (unit_size > 0),
  total_units integer check (total_units > 0),
  unit_name text check (length(unit_name) <= 30),
  pack_size numeric(9,3) check (pack_size > 0),
  drained_weight numeric(9,3) check (drained_weight > 0),
  approx_size boolean not null default false,
  is_pack boolean not null default false,
  ean text check (ean ~ '^[0-9]{8,14}$'),
  search_name text not null,                      -- normalizeName(display_name + ' ' + packaging)
  published boolean not null default true,
  seen_at timestamptz not null default now()
);
create index mercadona_products_search_idx
  on public.mercadona_products using gin (search_name extensions.gin_trgm_ops);

alter table public.mercadona_categories enable row level security;
alter table public.mercadona_products enable row level security;

create policy "Autenticados leen las categorías de Mercadona" on public.mercadona_categories
  for select to authenticated using (true);
create policy "Autenticados leen los productos de Mercadona" on public.mercadona_products
  for select to authenticated using (true);

-- Sin permisos de escritura: el sync usa service_role.
revoke all on public.mercadona_categories, public.mercadona_products from anon, authenticated;
grant select on public.mercadona_categories, public.mercadona_products to authenticated;

-- Vínculo alimento → producto. El sync nunca borra productos (los marca published = false), así que un
-- vínculo no se pierde; set null solo cubre un borrado manual.
alter table public.foods add column mercadona_product_id text
  references public.mercadona_products (id) on delete set null;
create index foods_mercadona_product_idx on public.foods (mercadona_product_id)
  where mercadona_product_id is not null;

-- ---------------------------------------------------------------------------------------------------------------
-- Búsqueda. El cliente manda q ya normalizada (normalizeSearch): sin acentos y en minúsculas.
create function public.search_mercadona_products(q text, lim int default 12)
returns setof public.mercadona_products
language sql stable security invoker set search_path = '' as $$
  select p.*
  from public.mercadona_products p
  where length(trim(coalesce(q, ''))) >= 2
    and lim between 1 and 20
    and p.published
    and (strpos(p.search_name, lower(trim(q))) > 0
      or extensions.word_similarity(lower(trim(q)), p.search_name) > 0.3)
  order by extensions.word_similarity(lower(trim(q)), p.search_name) desc, length(p.display_name)
  limit lim;
$$;

-- Hasta 3 propuestas por consulta, para todas las líneas nuevas de un ticket de una sola vez.
create function public.suggest_mercadona_products(queries text[])
returns table (query text, product_id text, rank int)
language plpgsql stable security invoker set search_path = '' as $$
begin
  if queries is null or coalesce(array_length(queries, 1), 0) > 200 then
    raise exception 'invalid_query';
  end if;
  return query
  select qs.q, s.id, s.n::int
  from (select distinct lower(trim(x)) as q from unnest(queries) x where length(trim(x)) >= 2) qs
  cross join lateral (
    select p.id, row_number() over (
      order by extensions.word_similarity(qs.q, p.search_name) desc, length(p.display_name)
    ) as n
    from public.mercadona_products p
    where p.published and extensions.word_similarity(qs.q, p.search_name) >= 0.3
    order by extensions.word_similarity(qs.q, p.search_name) desc, length(p.display_name)
    limit 3
  ) s;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- save_food v4: la v3 (stock) más el producto de Mercadona vinculado.
create or replace function public.save_food(hid uuid, food jsonb, units jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  fid uuid;
  unit_name text := nullif(trim(food->>'portion_unit'), '');
  buy_unit_name text := nullif(trim(food->>'purchase_unit'), '');
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;

  begin
    if food->>'id' is null then
      insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g,
        fat_100g, default_store, default_location, is_pantry_staple, max_serving_g, portion_step_g,
        purchase_step_g, mercadona_product_id)
      values (hid, trim(food->>'name'), (food->>'category')::public.food_category,
        (food->>'kcal_100g')::numeric, (food->>'protein_100g')::numeric,
        (food->>'carbs_100g')::numeric, (food->>'fat_100g')::numeric,
        (food->>'default_store')::public.store_kind,
        (food->>'default_location')::public.storage_location,
        coalesce((food->>'is_pantry_staple')::boolean, false),
        nullif(food->>'max_serving_g', '')::numeric,
        case when unit_name is null then nullif(food->>'portion_step_g', '')::numeric end,
        case when buy_unit_name is null then nullif(food->>'purchase_step_g', '')::numeric end,
        nullif(food->>'mercadona_product_id', ''))
      returning id into fid;
    else
      update public.foods f set
        name = trim(food->>'name'),
        category = (food->>'category')::public.food_category,
        kcal_100g = (food->>'kcal_100g')::numeric,
        protein_100g = (food->>'protein_100g')::numeric,
        carbs_100g = (food->>'carbs_100g')::numeric,
        fat_100g = (food->>'fat_100g')::numeric,
        default_store = (food->>'default_store')::public.store_kind,
        default_location = (food->>'default_location')::public.storage_location,
        is_pantry_staple = coalesce((food->>'is_pantry_staple')::boolean, false),
        max_serving_g = nullif(food->>'max_serving_g', '')::numeric,
        portion_step_g = case when unit_name is null then nullif(food->>'portion_step_g', '')::numeric end,
        portion_unit_id = null,
        purchase_step_g = case when buy_unit_name is null then nullif(food->>'purchase_step_g', '')::numeric end,
        purchase_unit_id = null,
        mercadona_product_id = nullif(food->>'mercadona_product_id', '')
      where f.id = (food->>'id')::uuid and f.household_id = hid
      returning f.id into fid;
      if fid is null then
        raise exception 'not_found';
      end if;
    end if;
  exception when foreign_key_violation then
    raise exception 'product_not_found';
  end;

  delete from public.food_units fu
  where fu.food_id = fid
    and not exists (
      select 1 from jsonb_array_elements(units) u where (u->>'id')::uuid = fu.id
    );

  -- Un id de unidad que no es de este alimento no se acepta: el upsert de abajo
  -- pisaría la unidad de otro alimento de la casa.
  if exists (
    select 1 from jsonb_array_elements(units) u
    where u->>'id' is not null
      and not exists (
        select 1 from public.food_units fu where fu.id = (u->>'id')::uuid and fu.food_id = fid
      )
  ) then
    raise exception 'not_found';
  end if;

  insert into public.food_units (id, household_id, food_id, name, grams)
  select coalesce((u->>'id')::uuid, gen_random_uuid()), hid, fid, trim(u->>'name'), (u->>'grams')::numeric
  from jsonb_array_elements(units) u
  on conflict (id) do update set name = excluded.name, grams = excluded.grams;

  if unit_name is not null then
    update public.foods f set portion_unit_id = (
      select fu.id from public.food_units fu
      where fu.food_id = fid and lower(fu.name) = lower(unit_name)
    ) where f.id = fid;
    if (select f.portion_unit_id from public.foods f where f.id = fid) is null then
      raise exception 'portion_unit_missing';
    end if;
  end if;

  if buy_unit_name is not null then
    update public.foods f set purchase_unit_id = (
      select fu.id from public.food_units fu
      where fu.food_id = fid and lower(fu.name) = lower(buy_unit_name)
    ) where f.id = fid;
    if (select f.purchase_unit_id from public.foods f where f.id = fid) is null then
      raise exception 'purchase_unit_missing';
    end if;
  end if;

  return fid;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- import_receipt v2: la v1 (fase 8) más product_id por línea. Vincula el alimento con el producto elegido solo
-- si el alimento aún no tenía uno; un producto inexistente no rompe la importación, simplemente no vincula.
create or replace function public.import_receipt(hid uuid, receipt jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  rcode text;
  bought date;
  week date;
  lines jsonb;
  line jsonb;
  aliases text[] := '{}';
  a text;
  act text;
  food uuid;
  grams numeric;
  qty numeric;
  rid uuid;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;

  begin
    rcode := nullif(trim(receipt->>'code'), '');
    bought := nullif(receipt->>'purchased_on', '')::date;
    week := nullif(receipt->>'list_week', '')::date;
    lines := receipt->'lines';
    -- coalesce: con lines ausente o null jsonb_typeof da NULL y el if no saltaría.
    if coalesce(jsonb_typeof(lines), '') <> 'array' or jsonb_array_length(lines) = 0 or jsonb_array_length(lines) > 200 then
      raise exception 'invalid_receipt';
    end if;
  exception when others then
    raise exception 'invalid_receipt';
  end;
  if rcode is null or length(rcode) > 40 or bought is null or week is null or extract(isodow from week) <> 1 then
    raise exception 'invalid_receipt';
  end if;

  -- Validación completa antes de escribir nada.
  for line in select * from jsonb_array_elements(lines) loop
    begin
      a := line->>'alias';
      act := line->>'action';
      if a is null or length(a) < 1 or length(a) > 60 or a = any(aliases)
        or act is null or act not in ('stock', 'ignore', 'skip') then
        raise exception 'invalid_receipt';
      end if;
      aliases := aliases || a;
      if act = 'stock' then
        food := (line->>'food_id')::uuid;
        qty := (line->>'quantity')::numeric;
        grams := nullif(line->>'unit_grams', '')::numeric;
        if food is null or qty is null or qty <= 0 or (grams is not null and (grams <= 0 or grams > 50000)) then
          raise exception 'invalid_receipt';
        end if;
        if line ? 'product_id' and (line->>'product_id') is distinct from null
          and (line->>'product_id') !~ '^[0-9]{1,10}$' then
          raise exception 'invalid_receipt';
        end if;
      end if;
    exception when others then
      raise exception 'invalid_receipt';
    end;
  end loop;

  insert into public.receipts (household_id, code, purchased_on, user_id)
  values (hid, rcode, bought, (select auth.uid()))
  on conflict (household_id, code) do nothing
  returning id into rid;
  if rid is null then
    raise exception 'receipt_already_imported';
  end if;

  for line in select * from jsonb_array_elements(lines) loop
    a := line->>'alias';
    act := line->>'action';
    if act = 'ignore' then
      insert into public.receipt_aliases (household_id, alias, food_id, unit_grams, ignored)
      values (hid, a, null, null, true)
      on conflict (household_id, alias) do update
        set food_id = null, unit_grams = null, ignored = true, updated_at = now();
    elsif act = 'stock' then
      food := (line->>'food_id')::uuid;
      qty := (line->>'quantity')::numeric;
      grams := nullif(line->>'unit_grams', '')::numeric;
      if not exists (select 1 from public.foods f where f.id = food and f.household_id = hid) then
        raise exception 'not_found';
      end if;
      insert into public.receipt_aliases (household_id, alias, food_id, unit_grams, ignored)
      values (hid, a, food, grams, false)
      on conflict (household_id, alias) do update
        set food_id = excluded.food_id, unit_grams = excluded.unit_grams, ignored = false, updated_at = now();
      -- Producto elegido: solo vincula si el alimento no tenía ninguno y el producto existe.
      if line->>'product_id' is not null then
        update public.foods f set mercadona_product_id = line->>'product_id'
        where f.id = food and f.household_id = hid and f.mercadona_product_id is null
          and exists (select 1 from public.mercadona_products p where p.id = line->>'product_id');
      end if;
      -- add_stock valida la cantidad y la semana; la compra entra como hecha de la lista de esa semana.
      perform public.add_stock(hid, jsonb_build_object(
        'food_id', food,
        'quantity', qty,
        'location', (select f.default_location from public.foods f where f.id = food and f.household_id = hid),
        'kind', 'purchase',
        'list_week', week
      ));
    end if;
  end loop;

  return rid;
end;
$$;

-- Grants de las 4 RPC.
revoke execute on function public.search_mercadona_products(text, int) from public, anon;
revoke execute on function public.suggest_mercadona_products(text[]) from public, anon;
revoke execute on function public.save_food(uuid, jsonb, jsonb) from public, anon;
revoke execute on function public.import_receipt(uuid, jsonb) from public, anon;
grant execute on function public.search_mercadona_products(text, int) to authenticated;
grant execute on function public.suggest_mercadona_products(text[]) to authenticated;
grant execute on function public.save_food(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.import_receipt(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Disparo: pg_cron → pg_net → Edge Function mercadona-sync. URL en Vault (mercadona_sync_url); el secreto es el
-- mismo de los avisos (notifications_cron_secret), que ya existe. Si faltan, no hace nada.
-- Sale antes de llamar si no queda nada pendiente: el árbol se vio hace menos de 7 días y todas las categorías
-- están copiadas y al día.
create function private.invoke_mercadona_sync() returns void
language plpgsql security definer set search_path = '' as $$
declare
  fn_url text;
  fn_secret text;
begin
  if exists (select 1 from public.mercadona_categories)
    and not exists (
      select 1 from public.mercadona_categories c
      where c.synced_at is null or c.synced_at < now() - interval '7 days'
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

select cron.unschedule('mercadona-sync') where exists (select 1 from cron.job where jobname = 'mercadona-sync');
select cron.schedule('mercadona-sync', '7 * * * *', 'select private.invoke_mercadona_sync()');
