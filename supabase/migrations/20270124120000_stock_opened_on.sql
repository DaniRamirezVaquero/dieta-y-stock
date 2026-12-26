-- Corregir desde cuándo lleva abierto un envase (la fecha que puso «Marcar abierto» o el consumo estaba mal).
-- Solo cambia la fecha de un envase ya abierto. El margen de un día cubre la diferencia entre la fecha del móvil y UTC.
create or replace function public.set_stock_opened_on(hid uuid, item uuid, on_date date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if on_date is null or on_date > current_date + 1 or on_date < current_date - 3660 then
    raise exception 'invalid_stock';
  end if;
  update public.stock_items s set opened_on = on_date
  where s.id = item and s.household_id = hid and s.opened_on is not null;
  if not found then
    raise exception 'not_found';
  end if;
end;
$$;
revoke execute on function public.set_stock_opened_on(uuid, uuid, date) from public, anon;
grant execute on function public.set_stock_opened_on(uuid, uuid, date) to authenticated;
