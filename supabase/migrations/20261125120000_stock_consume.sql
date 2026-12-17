-- Fase 18: «Revisar la despensa». El gasto manual de un envase se apunta como 'consume' (consumido), no como
-- 'discard' (tirado). 'consume' solo baja la cantidad, como exige el CHECK de stock_movements (delta < 0).
-- Un 'consume' manual no lleva plan_date/meal (los de una confirmación sí).

create or replace function public.set_stock_quantity(hid uuid, item uuid, quantity numeric, reason public.stock_movement_kind)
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
  if reason is null or reason not in ('adjust', 'discard', 'consume') or quantity is null or quantity < 0 then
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
  -- 'discard' (tirado) y 'consume' (consumido) solo bajan.
  if reason in ('discard', 'consume') and diff > 0 then
    raise exception 'invalid_stock';
  end if;
  insert into public.stock_movements (household_id, item_id, kind, delta, user_id)
  values (hid, item, reason, diff, (select auth.uid()));
end;
$$;

-- undo_meal_confirmation: como antes, pero un 'consume' manual (sin plan_date) posterior a la confirmación
-- también bloquea el deshacer: devolver la cantidad de la comida crearía stock fantasma, igual que con un
-- 'adjust' o un 'discard'.
create or replace function public.undo_meal_confirmation(hid uuid, on_date date, which_meal public.meal_type)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  leftovers uuid[];
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  perform 1 from public.meal_confirmations c
  where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal for update;
  if not found then
    raise exception 'not_found';
  end if;

  perform 1 from public.stock_items s
  where s.household_id = hid and s.id in (
    select m.item_id from public.stock_movements m
    where m.household_id = hid and m.plan_date = on_date and m.meal = which_meal and m.kind = 'cooked'
  ) for update;
  select coalesce(array_agg(m.item_id), '{}') into leftovers
  from public.stock_movements m
  where m.household_id = hid and m.plan_date = on_date and m.meal = which_meal and m.kind = 'cooked';

  if exists (
    select 1 from public.stock_movements m
    where m.household_id = hid and m.item_id = any(leftovers)
      and (m.plan_date is distinct from on_date or m.meal is distinct from which_meal)
  ) then
    raise exception 'confirmation_changed';
  end if;

  if exists (
    select 1 from public.stock_movements m
    where m.household_id = hid
      and (m.kind in ('adjust', 'discard') or (m.kind = 'consume' and m.plan_date is null))
      and m.item_id in (
        select c.item_id from public.stock_movements c
        where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal and c.kind = 'consume'
      )
      and m.created_at >= (
        select min(c.created_at) from public.stock_movements c
        where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal and c.kind = 'consume'
      )
  ) then
    raise exception 'confirmation_changed';
  end if;

  delete from public.stock_items s where s.household_id = hid and s.id = any(leftovers);
  delete from public.meal_confirmations c
  where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal;
end;
$$;

revoke execute on function public.set_stock_quantity(uuid, uuid, numeric, public.stock_movement_kind) from public, anon;
revoke execute on function public.undo_meal_confirmation(uuid, date, public.meal_type) from public, anon;
grant execute on function public.set_stock_quantity(uuid, uuid, numeric, public.stock_movement_kind) to authenticated;
grant execute on function public.undo_meal_confirmation(uuid, date, public.meal_type) to authenticated;
