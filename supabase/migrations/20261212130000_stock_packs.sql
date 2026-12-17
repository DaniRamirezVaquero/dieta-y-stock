-- Fase 35b (B): envases por sitio.
-- add_stock v2: lo que entra cerrado al congelador con peso de paquete conocido entra como un envase por paquete.
-- private.open_stock_item v2: abrir lleva el envase a foods.opened_location y separa un paquete también si el paquete
-- es el envase del producto de Mercadona.
-- import_receipt v3: manda el peso de la línea del ticket como paquete.

-- add_stock v2: la v1 íntegra (20261111130000_stock.sql), más el reparto en paquetes. entry.pack_grams (opcional):
-- ausente = el paquete del alimento (private.food_pack); null = no partir; número = ese peso.
-- Devuelve el primer envase creado.
create or replace function public.add_stock(hid uuid, entry jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  pack_tolerance constant numeric := 0.5; -- 35b
  max_packs constant int := 50; -- 35b
  fid uuid;
  did uuid;
  qty numeric;
  loc public.storage_location;
  k public.stock_movement_kind;
  is_open boolean;
  week date;
  pack numeric; -- 35b
  packs int; -- 35b
  rest numeric; -- 35b
  amount numeric; -- 35b
  item uuid;
  first_item uuid; -- 35b
  uid uuid := (select auth.uid()); -- 35b
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;

  begin
    fid := nullif(entry->>'food_id', '')::uuid;
    did := nullif(entry->>'dish_id', '')::uuid;
    qty := round((entry->>'quantity')::numeric, 2);
    loc := (entry->>'location')::public.storage_location;
    k := (entry->>'kind')::public.stock_movement_kind;
    is_open := coalesce((entry->>'opened')::boolean, false);
    week := nullif(entry->>'list_week', '')::date;
    pack := round(nullif(entry->>'pack_grams', '')::numeric, 2); -- 35b
  exception when others then
    raise exception 'invalid_stock';
  end;

  if (fid is null) = (did is null) or qty is null or loc is null or k is null then
    raise exception 'invalid_stock';
  end if;
  if week is not null and (k <> 'purchase' or extract(isodow from week) <> 1) then
    raise exception 'invalid_stock';
  end if;
  -- Lo que viene de la lista llega cerrado: abrirlo es un paso posterior (y bloquea deshacer la compra).
  if week is not null and is_open then
    raise exception 'invalid_stock';
  end if;
  if pack is not null and (pack <= 0 or pack > 50000) then -- 35b
    raise exception 'invalid_stock';
  end if;

  if fid is not null then
    if k not in ('purchase', 'entry') or qty <= 0 or qty > 100000 then
      raise exception 'invalid_stock';
    end if;
    if not exists (select 1 from public.foods f where f.id = fid and f.household_id = hid) then
      raise exception 'not_found';
    end if;
  else
    if k <> 'cooked' or qty <> trunc(qty) or qty < 1 or qty > 100 or is_open or week is not null then
      raise exception 'invalid_stock';
    end if;
    if not exists (select 1 from public.dishes d where d.id = did and d.household_id = hid) then
      raise exception 'not_found';
    end if;
  end if;

  -- 35b: cerrado al congelador y con paquete conocido → un envase por paquete (el último con lo que sobre si se
  -- queda a menos de la holgura; si sobra más, un envase más con el resto).
  if fid is not null and loc = 'freezer' and not is_open then
    if not (entry ? 'pack_grams') then
      pack := (private.food_pack(hid, fid)->>'grams')::numeric;
    end if;
    if pack is not null and pack > 0 then
      packs := floor((qty + pack_tolerance) / pack);
      if packs >= 2 and packs <= max_packs then
        rest := round(qty - packs * pack, 2);
        for i in 1..packs loop
          amount := case when i = packs and rest <= pack_tolerance then round(qty - (packs - 1) * pack, 2) else pack end;
          insert into public.stock_items (household_id, food_id, location, list_week)
          values (hid, fid, loc, week)
          returning id into item;
          insert into public.stock_movements (household_id, item_id, kind, delta, to_location, user_id)
          values (hid, item, k, amount, loc, uid);
          first_item := coalesce(first_item, item);
        end loop;
        if rest > pack_tolerance then
          insert into public.stock_items (household_id, food_id, location, list_week)
          values (hid, fid, loc, week)
          returning id into item;
          insert into public.stock_movements (household_id, item_id, kind, delta, to_location, user_id)
          values (hid, item, k, rest, loc, uid);
        end if;
        return first_item;
      end if;
    end if;
  end if;

  insert into public.stock_items (household_id, food_id, dish_id, location, opened_on, list_week)
  values (hid, fid, did, loc, case when is_open then current_date end, week)
  returning id into item;

  insert into public.stock_movements (household_id, item_id, kind, delta, to_location, user_id)
  values (hid, item, k, qty, loc, uid);

  return item;
end;
$$;
revoke execute on function public.add_stock(uuid, jsonb) from public, anon;
grant execute on function public.add_stock(uuid, jsonb) to authenticated;

-- private.open_stock_item v2: la de 20261114130000_meal_confirmations.sql, con dos cambios: el paquete sale de
-- private.food_pack (también el envase del producto de Mercadona) y lo abierto va a foods.opened_location
-- (null = se queda donde está). Lo usan open_stock y consume_food.
create or replace function private.open_stock_item(hid uuid, r public.stock_items) returns uuid
language plpgsql set search_path = '' as $$
declare
  pack numeric;
  qty numeric;
  new_item uuid;
  dest public.storage_location; -- 35b
  uid uuid := (select auth.uid());
begin
  pack := (private.food_pack(hid, r.food_id)->>'grams')::numeric; -- 35b
  select coalesce(f.opened_location, r.location) into dest -- 35b
  from public.foods f where f.id = r.food_id and f.household_id = hid;
  dest := coalesce(dest, r.location);
  qty := private.stock_quantity(hid, r.id);
  if qty <= 0 then
    raise exception 'invalid_stock';
  end if;

  if pack is not null and qty > pack + 0.5 then
    insert into public.stock_items (household_id, food_id, location, opened_on, list_week)
    values (hid, r.food_id, dest, current_date, r.list_week) -- 35b: dest
    returning id into new_item;
    insert into public.stock_movements (household_id, item_id, kind, delta, user_id)
    values (hid, r.id, 'open', -pack, uid), (hid, new_item, 'open', pack, uid);
    return new_item;
  end if;

  update public.stock_items s set opened_on = current_date, location = dest -- 35b: location
  where s.household_id = hid and s.id = r.id;
  insert into public.stock_movements (household_id, item_id, kind, delta, user_id)
  values (hid, r.id, 'open', 0, uid);
  if dest <> r.location then -- 35b
    insert into public.stock_movements (household_id, item_id, kind, delta, from_location, to_location, user_id)
    values (hid, r.id, 'move', 0, r.location, dest, uid);
  end if;
  return r.id;
end;
$$;
revoke execute on function private.open_stock_item(uuid, public.stock_items) from public, anon, authenticated;

-- import_receipt v3: la v2 íntegra (20261115120000_mercadona.sql), más pack_grams = unit_grams de la línea: lo que
-- entra al congelador se guarda por paquetes; una línea al peso (unit_grams null) no se parte.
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
        'list_week', week,
        'pack_grams', grams -- 35b: null (al peso) = no partir
      ));
    end if;
  end loop;

  return rid;
end;
$$;


revoke execute on function public.import_receipt(uuid, jsonb) from public, anon;
grant execute on function public.import_receipt(uuid, jsonb) to authenticated;
