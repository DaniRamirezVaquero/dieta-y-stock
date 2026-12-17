-- Margen de la compra ajustable por casa (antes constante del 15 %): 0-20 %, 5 % por defecto.
alter table public.households
  add column shopping_margin_pct smallint not null default 5
  check (shopping_margin_pct between 0 and 20);

-- Columnas explícitas: authenticated no tiene SELECT sobre toda la tabla (invite_code).
grant select (shopping_margin_pct) on public.households to authenticated;

-- Cualquier miembro puede cambiarlo (es un ajuste de la compra, no de la casa).
create or replace function public.set_shopping_margin(hid uuid, pct int) returns smallint
language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if pct is null or pct < 0 or pct > 20 then
    raise exception 'invalid_margin';
  end if;
  update public.households set shopping_margin_pct = pct where id = hid;
  return pct;
end;
$$;
revoke execute on function public.set_shopping_margin(uuid, int) from public, anon;
grant execute on function public.set_shopping_margin(uuid, int) to authenticated;
