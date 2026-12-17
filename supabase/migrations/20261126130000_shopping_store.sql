-- Fase 19: guardar la compra en su sitio (move) no impide desmarcarla. Solo un envase abierto o con otros
-- movimientos (consumo, ajuste, descarte…) deja de ser la compra intacta.
create or replace function public.undo_purchase(hid uuid, item uuid) returns void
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
    where m.household_id = hid and m.item_id = item and m.kind not in ('purchase', 'move')
  ) then
    raise exception 'stock_changed';
  end if;
  delete from public.stock_items s where s.household_id = hid and s.id = item;
end;
$$;

revoke execute on function public.undo_purchase(uuid, uuid) from public, anon;
grant execute on function public.undo_purchase(uuid, uuid) to authenticated;
