-- Productos de la casa (papel higiénico, detergente…): no son comida, pero se apuntan desde la lista de la compra y
-- viven en «Stock» como «hay / no hay». Son filas de `foods` con is_household = true, siempre en modo 'presence'
-- (su «hay / no hay» está en food_presence). Las pantallas de dietas y platos no los ven: fetchFoods los deja fuera
-- salvo que se pidan. En la lista de la compra salen mientras no «haya»; marcarlos comprados apunta que hay, y
-- «Se acabó» en Stock los devuelve a la lista.
alter table public.foods add column is_household boolean not null default false;
alter table public.foods add constraint foods_household_presence_check
  check (not is_household or stock_mode = 'presence');

-- Apunta un producto de Mercadona en la lista de la casa: crea el producto de casa si no existía (con el nombre del
-- producto) y lo deja en «no hay», que es lo que lo pone en la lista. Si ya estaba en «hay», pasa a «no hay».
-- security definer: food_presence solo la escribe una RPC (como set_food_presence).
create or replace function public.add_household_item(hid uuid, product text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  item public.mercadona_products%rowtype;
  fid uuid;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  select * into item from public.mercadona_products p where p.id = product;
  if not found then
    raise exception 'product_not_found';
  end if;

  select f.id into fid from public.foods f
  where f.household_id = hid and f.is_household and f.mercadona_product_id = product;
  if fid is null then
    insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g,
      default_store, default_location, keeping, stock_mode, is_household, mercadona_product_id)
    values (hid, left(item.display_name, 80), 'other', 0, 0, 0, 0,
      'mercadona', 'pantry', 'keeps', 'presence', true, product)
    returning id into fid;
  end if;

  insert into public.food_presence (household_id, food_id, in_stock, list_week, changed_at, changed_by)
  values (hid, fid, false, null, now(), (select auth.uid()))
  on conflict (household_id, food_id) do update
    set in_stock = false, list_week = null, changed_at = excluded.changed_at, changed_by = excluded.changed_by;
  return fid;
end;
$$;
revoke execute on function public.add_household_item(uuid, text) from public, anon;
grant execute on function public.add_household_item(uuid, text) to authenticated;
