-- Cambiar el comercio de un alimento desde la fila de la lista de la compra (fase 31), sin reenviar la ficha entera
-- como hace save_food. security invoker: la RLS de foods ya deja a un miembro cambiar los alimentos de su casa.
create or replace function public.set_food_store(hid uuid, fid uuid, new_store public.store_kind) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  update public.foods set default_store = new_store where id = fid and household_id = hid;
  if not found then
    raise exception 'not_found';
  end if;
end;
$$;

revoke all on function public.set_food_store(uuid, uuid, public.store_kind) from public, anon;
grant execute on function public.set_food_store(uuid, uuid, public.store_kind) to authenticated;
