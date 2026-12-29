-- Issue 304: el resto sin numerar de un reparto en paquetes ya quedó guardado en el congelador, pero al reentrar
-- en «Dónde guardar» se proponía reempaquetarlo para la misma comida, porque era indistinguible de una compra
-- recién marcada. Se marca en el envase (`stock_items.pack_leftover`) y el cliente deja de proponerlo; sigue
-- contando como comprado de su semana y se puede desmarcar como el resto de la compra. Todo aditivo: el cliente
-- anterior sigue valiendo.
-- add_stock v5 = la v4 (20261231160000_stock_pack_free_label.sql) íntegra, con un cambio: el envase del resto
-- que no cubren los paquetes nace con `pack_leftover`.

alter table public.stock_items add column pack_leftover boolean not null default false;

-- Lo ya guardado así antes de esta migración: un envase sin número creado en la misma operación que un paquete
-- numerado del mismo alimento y semana es ese resto (los paquetes y el resto comparten el `created_at` de la
-- transacción que los creó).
update public.stock_items resto
set pack_leftover = true
where resto.pack_no is null
  and exists (
    select 1 from public.stock_items paquete
    where paquete.household_id = resto.household_id
      and paquete.food_id = resto.food_id
      and paquete.list_week is not distinct from resto.list_week
      and paquete.created_at = resto.created_at
      and paquete.pack_no is not null
  );

-- Columna nueva al final para poder reemplazar la vista (security_invoker se conserva).
create or replace view public.stock_levels with (security_invoker = true) as
select i.id, i.household_id, i.food_id, i.dish_id, i.location, i.opened_on, i.list_week, i.created_at,
  sum(m.delta) as quantity, i.pack_no, i.pack_meal_date, i.pack_meal, i.pack_cut, i.refrozen, i.pack_leftover
from public.stock_items i
join public.stock_movements m on m.household_id = i.household_id and m.item_id = i.id
group by i.id
having sum(m.delta) > 0;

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
  plist jsonb; -- 54
  p jsonb; -- 54
  used int[] := '{}'; -- 54
  label_no int; -- 54
  total numeric := 0; -- 54
  p_grams numeric; -- 54
  p_date date; -- 54
  p_meal public.meal_type; -- 54
  p_cut text; -- 54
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
    plist := entry->'packs'; -- 54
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

  -- 54: paquetes con etiqueta (peso real, número, comida y corte). Un envase por elemento; lo que no cubran va en un
  -- envase más sin etiqueta, así que el total siempre es lo entrado. El número es el menor libre entre los envases del
  -- hogar que aún tienen stock.
  if plist is not null and jsonb_typeof(plist) <> 'null' then
    if fid is null or is_open or jsonb_typeof(plist) <> 'array' or jsonb_array_length(plist) not between 1 and max_packs then
      raise exception 'invalid_stock';
    end if;
    for p in select * from jsonb_array_elements(plist) loop
      begin
        p_grams := round((p->>'grams')::numeric, 2);
        p_date := nullif(p->>'meal_date', '')::date;
        p_meal := nullif(p->>'meal', '')::public.meal_type;
        p_cut := nullif(trim(p->>'cut'), '');
      exception when others then
        raise exception 'invalid_stock';
      end;
      if p_grams is null or p_grams <= 0 or length(p_cut) > 40
       or (p_date is null) <> (p_meal is null) -- o comida completa, o ninguna
       or (p_date is null and (p_cut is null or length(p_cut) > 24)) then -- sin comida: etiqueta obligatoria (≤ 24)
        raise exception 'invalid_stock';
      end if;
      total := total + p_grams;
    end loop;
    if total > qty then
      raise exception 'invalid_stock';
    end if;

    select coalesce(array_agg(i.pack_no), '{}') into used
    from public.stock_items i
    where i.household_id = hid and i.pack_no is not null and private.stock_quantity(hid, i.id) > 0;

    for p in select * from jsonb_array_elements(plist) loop
      select min(g) into label_no from generate_series(1, coalesce(array_length(used, 1), 0) + 1) g where g <> all(used);
      used := used || label_no;
      insert into public.stock_items (household_id, food_id, location, list_week, pack_no, pack_meal_date, pack_meal, pack_cut)
      values (hid, fid, loc, week, label_no, nullif(p->>'meal_date', '')::date, nullif(p->>'meal', '')::public.meal_type, nullif(trim(p->>'cut'), ''))
      returning id into item;
      insert into public.stock_movements (household_id, item_id, kind, delta, to_location, user_id)
      values (hid, item, k, round((p->>'grams')::numeric, 2), loc, uid);
      first_item := coalesce(first_item, item);
    end loop;
    if round(qty - total, 2) > 0 then
      insert into public.stock_items (household_id, food_id, location, list_week, pack_leftover)
      values (hid, fid, loc, week, true)
      returning id into item;
      insert into public.stock_movements (household_id, item_id, kind, delta, to_location, user_id)
      values (hid, item, k, round(qty - total, 2), loc, uid);
    end if;
    return first_item;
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
