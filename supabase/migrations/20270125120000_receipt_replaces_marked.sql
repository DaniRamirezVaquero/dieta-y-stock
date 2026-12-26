-- Cohesión, lote 1: dos caminos que podían duplicar el stock.

-- import_receipt v4: la v3 íntegra (20261212130000_stock_packs.sql) más `replaces` por línea: el ticket sustituye a lo
-- que se marcó a mano en la lista.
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
  place public.storage_location;
  marked record;
  surplus jsonb := '{}';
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
        -- replaces: ids de envases marcados a mano en la lista que esta línea sustituye.
        if line ? 'replaces' then
          if jsonb_typeof(line->'replaces') <> 'array' or jsonb_array_length(line->'replaces') > 200 then
            raise exception 'invalid_receipt';
          end if;
          perform value::uuid from jsonb_array_elements_text(line->'replaces');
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
      place := (select f.default_location from public.foods f where f.id = food and f.household_id = hid);
      -- Lo ya marcado en la lista es la misma compra: manda el ticket. Un envase intacto se quita (y lo del ticket
      -- va a donde se había guardado); de uno ya abierto o gastado se conserva y solo entra la diferencia.
      -- Lo de otro ticket (mismo instante que su fila en receipts) no se toca.
      -- Lo gastado de lo marcado que no cupo en una línea anterior del mismo alimento se resta de esta.
      qty := qty - coalesce((surplus->>food::text)::numeric, 0);
      surplus := surplus - food::text;
      for marked in
        select s.id, s.location,
          s.opened_on is null and not exists (
            select 1 from public.stock_movements m
            where m.household_id = hid and m.item_id = s.id and m.kind not in ('purchase', 'move')
          ) as intact,
          coalesce((
            select sum(m.delta) from public.stock_movements m
            where m.household_id = hid and m.item_id = s.id and m.kind = 'purchase'
          ), 0) as bought
        from public.stock_items s
        where s.household_id = hid and s.food_id = food and s.list_week is not null and s.pack_no is null
          and s.id in (select value::uuid from jsonb_array_elements_text(coalesce(line->'replaces', '[]'::jsonb)))
          and not exists (
            select 1 from public.receipts r where r.household_id = hid and r.created_at = s.created_at
          )
        order by s.created_at
        for update of s
      loop
        if marked.intact then
          place := marked.location;
          delete from public.stock_items s where s.household_id = hid and s.id = marked.id;
        else
          qty := qty - marked.bought;
        end if;
      end loop;
      if qty <= 0 then
        surplus := surplus || jsonb_build_object(food::text, -qty);
        continue;
      end if;
      -- add_stock valida la cantidad y la semana; la compra entra como hecha de la lista de esa semana.
      perform public.add_stock(hid, jsonb_build_object(
        'food_id', food,
        'quantity', qty,
        'location', place,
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

-- «Dónde guardar» con paquetes: meter los paquetes y quitar el envase marcado, todo o nada. Antes eran dos llamadas y
-- reintentar tras un fallo de la segunda duplicaba los paquetes. Cada función interna comprueba la casa.
create function public.repack_purchase(hid uuid, item uuid, entry jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform public.add_stock(hid, entry);
  perform public.undo_purchase(hid, item);
end;
$$;

revoke execute on function public.repack_purchase(uuid, uuid, jsonb) from public, anon;
grant execute on function public.repack_purchase(uuid, uuid, jsonb) to authenticated;
