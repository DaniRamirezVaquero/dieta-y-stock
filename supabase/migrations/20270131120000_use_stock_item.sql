-- «He usado 100 g» de un envase concreto, desde la ficha del alimento: se sabe de cuál se ha cogido, así que no hay
-- que elegir con el orden de consumo. Solo alimentos `weighed`. Misma regla que private.consume_food para un envase:
-- de un cerrado casi entero (≤ 0,5 g de resto) se saca todo; de un lote salen primero las unidades enteras sin abrir
-- nada y, para el resto, se abre (private.open_stock_item, que separa una unidad del lote). La unidad es la que usa
-- open_stock_item (suelta o `food_pack`), para no sacar de lo abierto más de lo que se ha separado.
-- Devuelve los gramos que salieron (como mucho, lo que había en ese envase).
create function public.use_stock_item(hid uuid, item uuid, grams numeric) returns numeric
language plpgsql security definer set search_path = '' as $$
declare
  r public.stock_items;
  qty numeric;
  take numeric;
  whole numeric;
  pack numeric;
  target uuid;
  taken numeric := 0;
  uid uuid := (select auth.uid());
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if grams is null or grams <= 0 or grams > 100000 then
    raise exception 'invalid_stock';
  end if;
  select s.* into r from public.stock_items s
  where s.id = item and s.household_id = hid and s.food_id is not null
  for update;
  if not found then
    raise exception 'not_found';
  end if;
  perform 1 from public.foods f where f.id = r.food_id and f.household_id = hid and f.stock_mode = 'weighed';
  if not found then
    raise exception 'invalid_stock';
  end if;

  qty := private.stock_quantity(hid, r.id);
  take := round(least(qty, grams), 2);
  if take <= 0 then
    return 0;
  end if;
  if r.opened_on is null and qty - take <= 0.5 then
    take := qty;
  end if;
  target := r.id;

  if r.opened_on is null and take < qty - 0.5 then
    pack := coalesce(
      (select ou.grams from public.foods f join public.food_units ou on ou.id = f.open_unit_id and ou.food_id = f.id
        where f.id = r.food_id and f.household_id = hid),
      (private.food_pack(hid, r.food_id)->>'grams')::numeric
    );
    if pack is not null and take >= pack - 0.5 then
      whole := floor((take + 0.5) / pack) * pack;
      insert into public.stock_movements (household_id, item_id, kind, delta, user_id)
      values (hid, r.id, 'consume', -whole, uid);
      take := round(take - whole, 2);
      taken := whole;
    end if;
    if take <= 0.5 then
      -- Resto despreciable: no se abre un envase por medio gramo.
      return taken + take;
    end if;
    target := private.open_stock_item(hid, r);
  end if;

  insert into public.stock_movements (household_id, item_id, kind, delta, user_id)
  values (hid, target, 'consume', -take, uid);
  return taken + take;
end;
$$;
revoke execute on function public.use_stock_item(uuid, uuid, numeric) from public, anon;
grant execute on function public.use_stock_item(uuid, uuid, numeric) to authenticated;
