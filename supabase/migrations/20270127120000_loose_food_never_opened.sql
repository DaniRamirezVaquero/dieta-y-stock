-- Lo que va suelto (al peso o por piezas) y no caduca al abrirse no tiene envase: nunca queda «abierto».

-- Espejo de isLooseFood (src/lib/foodPack.ts).
create function private.food_is_loose(hid uuid, fid uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.foods f
    left join public.food_units pu on pu.id = f.purchase_unit_id and pu.food_id = f.id
    where f.id = fid and f.household_id = hid and f.open_days is null and f.open_unit_id is null
      and ((f.purchase_step_g is not null and f.purchase_unit_id is null)
        or pu.name ~* '^(ud|uds|unidad|pieza)\M')
  )
$$;
revoke execute on function private.food_is_loose(uuid, uuid) from public, anon, authenticated;

-- Cubre todos los caminos (abrir, consumir, mover una parte, añadir ya abierto) sin repetir la regla en cada RPC.
create function private.keep_loose_closed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.food_is_loose(new.household_id, new.food_id) then
    new.opened_on := null;
  end if;
  return new;
end;
$$;
revoke execute on function private.keep_loose_closed() from public, anon, authenticated;

create trigger stock_items_loose_closed
before insert or update of opened_on on public.stock_items
for each row when (new.opened_on is not null and new.food_id is not null)
execute function private.keep_loose_closed();

-- Igual que en food_open_unit, salvo que lo suelto no parte en unidades.
create or replace function private.open_stock_item(hid uuid, r public.stock_items) returns uuid
language plpgsql set search_path = '' as $$
declare
  pack numeric;
  qty numeric;
  new_item uuid;
  dest public.storage_location; -- 35b
  uid uuid := (select auth.uid());
begin
  -- 49 B: se separa una unidad suelta (si el alimento la tiene) en vez del envase entero.
  pack := coalesce(
    (select ou.grams from public.foods f join public.food_units ou on ou.id = f.open_unit_id and ou.food_id = f.id
      where f.id = r.food_id and f.household_id = hid),
    (private.food_pack(hid, r.food_id)->>'grams')::numeric -- 35b
  );
  -- De lo suelto no se separa nada: no hay unidad que dejar abierta.
  if private.food_is_loose(hid, r.food_id) then
    pack := null;
  end if;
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

-- Lo que ya quedó marcado como abierto sin tener envase (las patatas, el boniato…).
update public.stock_items s set opened_on = null
where s.opened_on is not null and s.food_id is not null and private.food_is_loose(s.household_id, s.food_id);
