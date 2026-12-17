-- Arreglos de la fase 11 tras la revisión (la migración 20261115120000 ya está aplicada y no se toca).
--  · C3: la búsqueda y las propuestas filtran con el operador <% (usa el índice GIN) y el umbral va dentro de la
--    función; las propuestas suben a 0.5 para no ofrecer productos que no se parecen.
--  · C8: la consulta se recorta a 100 caracteres.
--  · C9: save_food v5 no cambia mercadona_product_id si la clave no llega (un ticket pudo vincularlo mientras
--    la ficha estaba abierta).

-- Búsqueda. El cliente manda q ya normalizada. Coincidencia literal (LIKE, también con el índice) o parecida.
create or replace function public.search_mercadona_products(q text, lim int default 12)
returns setof public.mercadona_products
language plpgsql stable security invoker
set search_path = ''
set pg_trgm.word_similarity_threshold = '0.3' as $$
declare
  needle text := left(lower(trim(coalesce(q, ''))), 100);
  pattern text := '%' || replace(replace(replace(left(lower(trim(coalesce(q, ''))), 100), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  if length(needle) < 2 or lim not between 1 and 20 then
    return;
  end if;
  return query
  select p.*
  from public.mercadona_products p
  where p.published
    and (p.search_name like pattern or needle operator(extensions.<%) p.search_name)
  order by extensions.word_similarity(needle, p.search_name) desc, length(p.display_name)
  limit lim;
end;
$$;

-- Hasta 3 propuestas por consulta, para todas las líneas nuevas de un ticket de una sola vez.
create or replace function public.suggest_mercadona_products(queries text[])
returns table (query text, product_id text, rank int)
language plpgsql stable security invoker
set search_path = ''
set pg_trgm.word_similarity_threshold = '0.5' as $$
begin
  if queries is null or coalesce(array_length(queries, 1), 0) > 200 then
    raise exception 'invalid_query';
  end if;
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
    where p.published and qs.q operator(extensions.<%) p.search_name
    order by extensions.word_similarity(qs.q, p.search_name) desc, length(p.display_name)
    limit 3
  ) s;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- save_food v5: la v4 íntegra, salvo que al actualizar solo toca mercadona_product_id si la clave llega.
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
        -- Clave ausente = no tocar; presente y vacía = quitar el vínculo.
        mercadona_product_id = case
          when food ? 'mercadona_product_id' then nullif(food->>'mercadona_product_id', '')
          else f.mercadona_product_id
        end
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

-- create or replace conserva los permisos, pero se repiten para que la migración se lea sola.
revoke execute on function public.search_mercadona_products(text, int) from public, anon;
revoke execute on function public.suggest_mercadona_products(text[]) from public, anon;
revoke execute on function public.save_food(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.search_mercadona_products(text, int) to authenticated;
grant execute on function public.suggest_mercadona_products(text[]) to authenticated;
grant execute on function public.save_food(uuid, jsonb, jsonb) to authenticated;
