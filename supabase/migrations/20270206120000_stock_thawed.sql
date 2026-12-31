-- #313: lo que sale del congelador queda marcado como descongelado (`stock_items.thawed_on`) y tiene fecha para
-- gastarlo (thawed_on + 2 días; la regla, en src/lib/stockView.ts). Volver al congelador quita la marca. Lo que se usa
-- sin descongelar (`foods.thaw_needed = false`) no se marca. Todo aditivo: el cliente anterior sigue valiendo.

alter table public.stock_items add column thawed_on date;

-- Columna nueva al final para poder reemplazar la vista (security_invoker se conserva).
create or replace view public.stock_levels with (security_invoker = true) as
select i.id, i.household_id, i.food_id, i.dish_id, i.location, i.opened_on, i.list_week, i.created_at,
  sum(m.delta) as quantity, i.pack_no, i.pack_meal_date, i.pack_meal, i.pack_cut, i.refrozen, i.pack_leftover, i.thawed_on
from public.stock_items i
join public.stock_movements m on m.household_id = i.household_id and m.item_id = i.id
group by i.id
having sum(m.delta) > 0;

-- Todos los traslados pasan por un movimiento 'move' (app, aviso, MCP, abrir): aquí se marca o se quita. Al partir un
-- envase hay dos filas; la del destino es la de delta positivo (0 si se mueve entero).
create function private.mark_thawed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.stock_items s set thawed_on = case
    when new.from_location = 'freezer' and not exists (
      select 1 from public.foods f where f.id = s.food_id and not f.thaw_needed
    ) then current_date
  end
  where s.household_id = new.household_id and s.id = new.item_id;
  return new;
end;
$$;
revoke execute on function private.mark_thawed() from public, anon, authenticated;

create trigger stock_movements_mark_thawed
after insert on public.stock_movements
for each row when (new.kind = 'move' and new.delta >= 0 and 'freezer' in (new.from_location, new.to_location))
execute function private.mark_thawed();

-- Quitar la marca de algo que en realidad no estaba congelado (se movió por error, o una compra que se guarda fuera).
create function public.clear_stock_thawed(hid uuid, item uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  update public.stock_items s set thawed_on = null where s.id = item and s.household_id = hid;
  if not found then
    raise exception 'not_found';
  end if;
end;
$$;
revoke execute on function public.clear_stock_thawed(uuid, uuid) from public, anon;
grant execute on function public.clear_stock_thawed(uuid, uuid) to authenticated;

-- move_stock_part: la de 20261212120000_thaw_stock_part.sql; el trozo conserva recongelado y descongelado.
create or replace function public.move_stock_part(hid uuid, item uuid, quantity numeric, to_location public.storage_location)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  pack_tolerance constant numeric := 0.5;
  r public.stock_items;
  qty numeric;
  new_item uuid;
  uid uuid := (select auth.uid());
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  quantity := round(quantity, 2);
  if quantity is null or quantity <= 0 or quantity > 100000 or to_location is null then
    raise exception 'invalid_stock';
  end if;
  r := private.locked_stock_item(hid, item);
  qty := private.stock_quantity(hid, item);
  if r.food_id is null or qty <= 0 or r.location = to_location then
    raise exception 'invalid_stock';
  end if;

  if quantity >= qty - pack_tolerance then
    update public.stock_items s set location = to_location where s.household_id = hid and s.id = item;
    insert into public.stock_movements (household_id, item_id, kind, delta, from_location, to_location, user_id)
    values (hid, item, 'move', 0, r.location, to_location, uid);
    return item;
  end if;

  insert into public.stock_items (household_id, food_id, location, opened_on, list_week, created_at, refrozen, thawed_on)
  values (hid, r.food_id, to_location, r.opened_on, r.list_week, r.created_at, r.refrozen,
    case when to_location <> 'freezer' then r.thawed_on end)
  returning id into new_item;
  insert into public.stock_movements (household_id, item_id, kind, delta, from_location, to_location, user_id)
  values (hid, item, 'move', -quantity, r.location, to_location, uid),
    (hid, new_item, 'move', quantity, r.location, to_location, uid);
  return new_item;
end;
$$;
revoke execute on function public.move_stock_part(uuid, uuid, numeric, public.storage_location) from public, anon;
grant execute on function public.move_stock_part(uuid, uuid, numeric, public.storage_location) to authenticated;

-- open_stock_item: la de 20270127120000_loose_food_never_opened.sql, más thawed_on.
create or replace function private.open_stock_item(hid uuid, r public.stock_items) returns uuid
language plpgsql set search_path = '' as $$
declare
  pack numeric;
  qty numeric;
  new_item uuid;
  dest public.storage_location; -- 35b
  thawed date;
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
  -- El envase separado conserva la marca; si sale del congelador al abrirlo, se descongela hoy.
  thawed := case
    when dest = 'freezer' then null
    when r.location = 'freezer' then (select current_date from public.foods f where f.id = r.food_id and f.thaw_needed)
    else r.thawed_on
  end;
  qty := private.stock_quantity(hid, r.id);
  if qty <= 0 then
    raise exception 'invalid_stock';
  end if;

  if pack is not null and qty > pack + 0.5 then
    insert into public.stock_items (household_id, food_id, location, opened_on, list_week, thawed_on)
    values (hid, r.food_id, dest, current_date, r.list_week, thawed) -- 35b: dest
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

-- El aviso «Falta» tampoco cuenta lo descongelado que ya pasó su fecha (como `usableStock`).
do $migration$
declare
  old constant text := $a$and not coalesce(l.location <> 'freezer' and l.opened_on + f.open_days < current_date, false)$a$;
  new constant text := $b$and not coalesce(l.location <> 'freezer' and l.opened_on + f.open_days < current_date, false)
      and not coalesce(l.location <> 'freezer' and l.thawed_on + 2 < current_date, false)$b$;
  definition text := pg_get_functiondef('private.missing_items(uuid, public.meal_needs[], public.meal_needs[])'::regprocedure);
begin
  if strpos(definition, old) = 0 then
    raise exception 'no se encuentra el filtro de caducados en missing_items';
  end if;
  execute replace(definition, old, new);
end;
$migration$;
