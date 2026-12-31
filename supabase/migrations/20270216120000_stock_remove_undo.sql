-- Rediseño de Stock (#362): «Tirar», «Se acabó» y «Usar» al acabar un envase se pueden deshacer durante 10 minutos.
-- Un envase vacío no revive con `set_stock_quantity`: deshacer borra las salidas que se crearon.

-- parts = [{"item": uuid, "quantity": numeric}]: cuánto sale de cada envase. Todo o nada; nunca más de lo que queda.
-- Devuelve los ids de los movimientos, que es lo que se deshace.
create function public.remove_stock(hid uuid, parts jsonb, reason public.stock_movement_kind) returns uuid[]
language plpgsql security definer set search_path = '' as $$
declare
  part record;
  r public.stock_items;
  current_qty numeric;
  created uuid[] := '{}';
  movement uuid;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if reason is null or reason not in ('discard', 'consume') or parts is null or jsonb_typeof(parts) <> 'array'
     or jsonb_array_length(parts) not between 1 and 100 then
    raise exception 'invalid_stock';
  end if;
  if (select count(distinct p->>'item') from jsonb_array_elements(parts) p) <> jsonb_array_length(parts) then
    raise exception 'invalid_stock';
  end if;
  -- Siempre en el mismo orden, para que dos guardados a la vez no se bloqueen entre sí.
  for part in
    select (p->>'item')::uuid as item, round((p->>'quantity')::numeric, 2) as quantity
    from jsonb_array_elements(parts) p
    order by 1
  loop
    if part.quantity is null or part.quantity <= 0 then
      raise exception 'invalid_stock';
    end if;
    r := private.locked_stock_item(hid, part.item);
    current_qty := private.stock_quantity(hid, r.id);
    if part.quantity > current_qty or (r.dish_id is not null and part.quantity <> trunc(part.quantity)) then
      raise exception 'invalid_stock';
    end if;
    -- clock_timestamp y no now(): lo que venga después, aunque sea en la misma transacción, es posterior.
    insert into public.stock_movements (household_id, item_id, kind, delta, user_id, created_at)
    values (hid, r.id, reason, -part.quantity, (select auth.uid()), clock_timestamp())
    returning id into movement;
    created := created || movement;
  end loop;
  return created;
end;
$$;
revoke execute on function public.remove_stock(uuid, jsonb, public.stock_movement_kind) from public, anon;
grant execute on function public.remove_stock(uuid, jsonb, public.stock_movement_kind) to authenticated;

-- Solo salidas manuales (sin comida ni comida puntual) de los últimos 10 minutos y sin nada posterior en su envase.
-- Si algo no cumple, no se toca ninguna.
create function public.undo_remove_stock(hid uuid, movements uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if movements is null or cardinality(movements) not between 1 and 100 then
    raise exception 'invalid_stock';
  end if;
  perform 1 from public.stock_items s
  where s.household_id = hid
    and s.id in (select m.item_id from public.stock_movements m where m.household_id = hid and m.id = any(movements))
  order by s.id
  for update;
  if (
    select count(*) from public.stock_movements m
    where m.household_id = hid and m.id = any(movements)
      and m.kind in ('discard', 'consume')
      and m.plan_date is null and m.extra_meal_id is null
      and m.created_at > now() - interval '10 minutes'
      and not exists (
        select 1 from public.stock_movements later
        where later.household_id = hid and later.item_id = m.item_id
          and later.id <> all(movements) and later.created_at > m.created_at
      )
  ) <> cardinality(movements) then
    raise exception 'stock_changed';
  end if;
  delete from public.stock_movements m where m.household_id = hid and m.id = any(movements);
end;
$$;
revoke execute on function public.undo_remove_stock(uuid, uuid[]) from public, anon;
grant execute on function public.undo_remove_stock(uuid, uuid[]) to authenticated;
