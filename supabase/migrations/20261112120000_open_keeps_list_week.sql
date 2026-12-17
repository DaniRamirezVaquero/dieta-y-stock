-- open_stock: al separar un envase abierto de uno cerrado, el nuevo conserva la semana de la lista
-- (list_week) del original. Así sus gramos siguen contando como comprados esta semana y no también
-- como stock. Es la open_stock de 20261111130000_stock.sql (rechaza envases vacíos) más esa copia.
create or replace function public.open_stock(hid uuid, item uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  r public.stock_items;
  pack numeric;
  qty numeric;
  new_item uuid;
  uid uuid := (select auth.uid());
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  r := private.locked_stock_item(hid, item);
  if r.food_id is null or r.opened_on is not null then
    raise exception 'invalid_stock';
  end if;

  select fu.grams into pack
  from public.foods f
  join public.food_units fu on fu.id = f.purchase_unit_id and fu.food_id = f.id
  where f.id = r.food_id and f.household_id = hid;
  qty := private.stock_quantity(hid, item);
  if qty <= 0 then
    raise exception 'invalid_stock';
  end if;

  if pack is not null and qty > pack + 0.5 then
    insert into public.stock_items (household_id, food_id, location, opened_on, list_week)
    values (hid, r.food_id, r.location, current_date, r.list_week)
    returning id into new_item;
    insert into public.stock_movements (household_id, item_id, kind, delta, user_id)
    values (hid, item, 'open', -pack, uid), (hid, new_item, 'open', pack, uid);
    return new_item;
  end if;

  update public.stock_items s set opened_on = current_date where s.household_id = hid and s.id = item;
  insert into public.stock_movements (household_id, item_id, kind, delta, user_id)
  values (hid, item, 'open', 0, uid);
  return item;
end;
$$;

-- create or replace conserva los permisos, pero se repiten por si acaso.
revoke execute on function public.open_stock(uuid, uuid) from public, anon;
grant execute on function public.open_stock(uuid, uuid) to authenticated;
