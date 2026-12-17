-- Fase 7a: stock por envase y formato de compra. El stock es un libro de movimientos: stock_items guarda el
-- envase (de un alimento o de un plato preparado) con su estado (sitio, abierto, semana de la lista) y
-- stock_movements las entradas y salidas, que no se editan. La cantidad es la suma de los movimientos
-- (vista stock_levels).
--
-- Regla de permisos: dato compartido de la casa → cualquier miembro, y siempre por RPC security definer:
-- nadie escribe directamente en stock_items ni en stock_movements.

create type public.stock_movement_kind as enum
  ('purchase', 'entry', 'cooked', 'consume', 'discard', 'adjust', 'move', 'open');

-- Formato de compra: un múltiplo en gramos (carnicería) o una unidad casera (lata, bandeja…), excluyentes.
alter table public.foods
  add column purchase_step_g numeric(6,1) check (purchase_step_g > 0 and purchase_step_g <= 5000),
  add column purchase_unit_id uuid,
  add constraint foods_purchase_unit_fkey foreign key (id, purchase_unit_id)
    references public.food_units (food_id, id) on delete set null (purchase_unit_id),
  add constraint foods_purchase_step_or_unit check (purchase_step_g is null or purchase_unit_id is null);

create table public.stock_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  food_id uuid,
  dish_id uuid,
  location public.storage_location not null,
  opened_on date,
  -- Lunes de la lista de la compra en la que se compró; null si no viene de la lista.
  list_week date check (list_week is null or extract(isodow from list_week) = 1),
  created_at timestamptz not null default now(),
  constraint stock_items_household_id_key unique (household_id, id),
  -- En cascada: un envase vacío no debe impedir borrar el alimento o el plato.
  constraint stock_items_food_fkey foreign key (household_id, food_id)
    references public.foods (household_id, id) on delete cascade,
  constraint stock_items_dish_fkey foreign key (household_id, dish_id)
    references public.dishes (household_id, id) on delete cascade,
  constraint stock_items_target check ((food_id is null) <> (dish_id is null)),
  constraint stock_items_dish_closed check (dish_id is null or (opened_on is null and list_week is null))
);
create index stock_items_food_idx on public.stock_items (household_id, food_id) where food_id is not null;
create index stock_items_dish_idx on public.stock_items (household_id, dish_id) where dish_id is not null;
create index stock_items_list_week_idx on public.stock_items (household_id, list_week) where list_week is not null;

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  item_id uuid not null,
  kind public.stock_movement_kind not null,
  -- Gramos si el envase es de un alimento; raciones si es un plato preparado.
  delta numeric(9,2) not null,
  from_location public.storage_location,
  to_location public.storage_location,
  -- Sin FK a auth.users: quien se va de la casa no rompe el historial.
  user_id uuid,
  created_at timestamptz not null default now(),
  constraint stock_movements_item_fkey foreign key (household_id, item_id)
    references public.stock_items (household_id, id) on delete cascade,
  constraint stock_movements_delta_by_kind check (
    (kind in ('purchase', 'entry', 'cooked') and delta > 0)
    or (kind in ('consume', 'discard') and delta < 0)
    or (kind = 'adjust' and delta <> 0)
    or (kind = 'move' and delta = 0 and from_location is not null and to_location is not null
        and from_location <> to_location)
    -- open admite los tres signos: 0 (se abre el lote entero), -pack (envase original al separar) y +pack
    -- (el envase abierto nuevo). No se acota más: lo escribe solo open_stock.
    or kind = 'open'
  )
);
create index stock_movements_item_idx on public.stock_movements (household_id, item_id);

-- security_invoker: la vista aplica la RLS de quien consulta, no la de su dueño.
create view public.stock_levels with (security_invoker = true) as
select i.id, i.household_id, i.food_id, i.dish_id, i.location, i.opened_on, i.list_week, i.created_at,
  sum(m.delta) as quantity
from public.stock_items i
join public.stock_movements m on m.household_id = i.household_id and m.item_id = i.id
group by i.id
having sum(m.delta) > 0;

alter table public.stock_items enable row level security;
alter table public.stock_movements enable row level security;

create policy "Miembros ven el stock" on public.stock_items
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros ven los movimientos" on public.stock_movements
  for select to authenticated using ((select private.is_household_member(household_id)));

-- Sin políticas ni permisos de escritura: el libro solo crece por las RPC de abajo.
revoke all on public.stock_items, public.stock_movements, public.stock_levels from anon, authenticated;
grant select on public.stock_items, public.stock_movements, public.stock_levels to authenticated;

create function private.stock_quantity(hid uuid, item uuid) returns numeric
language sql stable set search_path = '' as $$
  select coalesce(sum(m.delta), 0) from public.stock_movements m
  where m.household_id = hid and m.item_id = item;
$$;

-- Bloquea el envase (for update) para que dos personas no calculen sobre la misma cantidad a la vez.
create function private.locked_stock_item(hid uuid, item uuid) returns public.stock_items
language plpgsql set search_path = '' as $$
declare
  r public.stock_items;
begin
  select * into r from public.stock_items s where s.household_id = hid and s.id = item for update;
  if not found then
    raise exception 'not_found';
  end if;
  return r;
end;
$$;

-- Entrada de stock. entry: {food_id | dish_id, quantity, location, kind, opened?, list_week?}.
create function public.add_stock(hid uuid, entry jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  fid uuid;
  did uuid;
  qty numeric;
  loc public.storage_location;
  k public.stock_movement_kind;
  is_open boolean;
  week date;
  item uuid;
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

  insert into public.stock_items (household_id, food_id, dish_id, location, opened_on, list_week)
  values (hid, fid, did, loc, case when is_open then current_date end, week)
  returning id into item;

  insert into public.stock_movements (household_id, item_id, kind, delta, to_location, user_id)
  values (hid, item, k, qty, loc, (select auth.uid()));

  return item;
end;
$$;

-- Deshace una compra de la lista: solo si el envase sigue intacto (sin más movimientos que su compra).
create function public.undo_purchase(hid uuid, item uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.stock_items;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  r := private.locked_stock_item(hid, item);
  if r.list_week is null or r.opened_on is not null or exists (
    select 1 from public.stock_movements m
    where m.household_id = hid and m.item_id = item and m.kind <> 'purchase'
  ) then
    raise exception 'stock_changed';
  end if;
  delete from public.stock_items s where s.household_id = hid and s.id = item;
end;
$$;

create function public.move_stock(hid uuid, item uuid, to_location public.storage_location) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.stock_items;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  r := private.locked_stock_item(hid, item);
  if private.stock_quantity(hid, item) <= 0 then
    raise exception 'invalid_stock';
  end if;
  if r.location = to_location then
    return;
  end if;
  update public.stock_items s set location = to_location where s.household_id = hid and s.id = item;
  insert into public.stock_movements (household_id, item_id, kind, delta, from_location, to_location, user_id)
  values (hid, item, 'move', 0, r.location, to_location, (select auth.uid()));
end;
$$;

-- Marca un envase como abierto. Si el alimento tiene unidad de compra y queda más de una, separa un envase
-- abierto del lote (y devuelve su id); si no, abre el lote entero (y devuelve el mismo id).
create function public.open_stock(hid uuid, item uuid) returns uuid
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
    insert into public.stock_items (household_id, food_id, location, opened_on)
    values (hid, r.food_id, r.location, current_date)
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

-- Deja el envase con la cantidad indicada (gramos, o raciones en un plato): 'adjust' corrige, 'discard' tira.
create function public.set_stock_quantity(hid uuid, item uuid, quantity numeric, reason public.stock_movement_kind)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.stock_items;
  diff numeric;
  current_qty numeric;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  quantity := round(quantity, 2);
  if reason is null or reason not in ('adjust', 'discard') or quantity is null or quantity < 0 then
    raise exception 'invalid_stock';
  end if;
  r := private.locked_stock_item(hid, item);
  if r.dish_id is not null and (quantity <> trunc(quantity) or quantity > 100) then
    raise exception 'invalid_stock';
  end if;
  if r.food_id is not null and quantity > 100000 then
    raise exception 'invalid_stock';
  end if;

  current_qty := private.stock_quantity(hid, item);
  -- Un envase vacío no revive: si vuelve a haber, se añade otro.
  if reason = 'adjust' and current_qty <= 0 then
    raise exception 'invalid_stock';
  end if;
  diff := round(quantity - current_qty, 2);
  if diff = 0 then
    return;
  end if;
  if reason = 'discard' and diff > 0 then
    raise exception 'invalid_stock';
  end if;
  insert into public.stock_movements (household_id, item_id, kind, delta, user_id)
  values (hid, item, reason, diff, (select auth.uid()));
end;
$$;

-- Auxiliares internos: solo las RPC security definer (dueño postgres) las llaman.
revoke execute on function private.stock_quantity(uuid, uuid) from public, anon, authenticated;
revoke execute on function private.locked_stock_item(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.add_stock(uuid, jsonb) from public, anon;
revoke execute on function public.undo_purchase(uuid, uuid) from public, anon;
revoke execute on function public.move_stock(uuid, uuid, public.storage_location) from public, anon;
revoke execute on function public.open_stock(uuid, uuid) from public, anon;
revoke execute on function public.set_stock_quantity(uuid, uuid, numeric, public.stock_movement_kind) from public, anon;
grant execute on function public.add_stock(uuid, jsonb) to authenticated;
grant execute on function public.undo_purchase(uuid, uuid) to authenticated;
grant execute on function public.move_stock(uuid, uuid, public.storage_location) to authenticated;
grant execute on function public.open_stock(uuid, uuid) to authenticated;
grant execute on function public.set_stock_quantity(uuid, uuid, numeric, public.stock_movement_kind) to authenticated;

-- save_food v3: la de la fase 5 (ración) más el formato de compra, con el mismo patrón: la unidad llega por
-- nombre y se enlaza tras guardar las unidades.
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

  if food->>'id' is null then
    insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g,
      fat_100g, default_store, default_location, is_pantry_staple, max_serving_g, portion_step_g,
      purchase_step_g)
    values (hid, trim(food->>'name'), (food->>'category')::public.food_category,
      (food->>'kcal_100g')::numeric, (food->>'protein_100g')::numeric,
      (food->>'carbs_100g')::numeric, (food->>'fat_100g')::numeric,
      (food->>'default_store')::public.store_kind,
      (food->>'default_location')::public.storage_location,
      coalesce((food->>'is_pantry_staple')::boolean, false),
      nullif(food->>'max_serving_g', '')::numeric,
      case when unit_name is null then nullif(food->>'portion_step_g', '')::numeric end,
      case when buy_unit_name is null then nullif(food->>'purchase_step_g', '')::numeric end)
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
      purchase_unit_id = null
    where f.id = (food->>'id')::uuid and f.household_id = hid
    returning f.id into fid;
    if fid is null then
      raise exception 'not_found';
    end if;
  end if;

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

revoke execute on function public.save_food(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_food(uuid, jsonb, jsonb) to authenticated;
