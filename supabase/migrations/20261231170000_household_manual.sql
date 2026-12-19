-- Fase 55b (parte A): productos de casa a mano y con cantidad.
--
-- Un texto libre crea siempre un producto de casa (foods con is_household, modo 'presence'), sin macros y fuera de
-- dietas y platos; vive en Stock como «hay / no hay». Se reutiliza todo lo existente (household_items): solo hacen falta
-- dos datos nuevos y dos RPC.
--   · foods.household_unit: la unidad que se eligió al crearlo (ud, pack, botella…); solo para productos de casa.
--   · food_presence.want_qty: la cantidad que se quiere comprar («2» packs). Vive en la fila de «hay / no hay», que
--     persiste al comprar, así que la lista recuerda la cantidad de la semana anterior sin tabla nueva. «No hay» en
--     Stock (set_food_presence) ya devuelve el producto a la lista y no toca la cantidad.
--   · create_household_item: crea (o reutiliza por nombre / producto de Mercadona) y deja en «no hay».
--   · set_household_quantity: cambia la cantidad a comprar de un producto de casa (null la borra).

alter table public.foods add column household_unit text;
alter table public.foods add constraint foods_household_unit_check
  check (household_unit is null or (is_household and char_length(household_unit) between 1 and 20));

alter table public.food_presence add column want_qty numeric(9, 2);
alter table public.food_presence add constraint food_presence_want_qty_check
  check (want_qty is null or (want_qty > 0 and want_qty <= 10000));

-- Crea un producto de casa a mano y lo deja en «no hay» (en la lista). product (opcional) lo vincula a Mercadona;
-- sin nombre, toma el del producto. Si ya existe uno de casa con ese producto o ese nombre, lo reutiliza y solo
-- actualiza lo que se pasa. Un nombre ya usado por comida del catálogo no vale (name_taken).
create or replace function public.create_household_item(
  hid uuid, item_name text default null, unit text default null, store text default 'other',
  product text default null, qty numeric default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  p public.mercadona_products%rowtype;
  clean text;
  fid uuid;
  fhouse boolean;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if store is null or store not in ('mercadona', 'other') then
    raise exception 'invalid_item';
  end if;
  if product is not null then
    select * into p from public.mercadona_products m where m.id = product;
    if not found then
      raise exception 'product_not_found';
    end if;
  end if;
  clean := left(btrim(coalesce(nullif(btrim(item_name), ''), p.display_name, '')), 80);
  if clean = '' or (unit is not null and char_length(unit) not between 1 and 20)
     or (qty is not null and (qty <= 0 or qty > 10000)) then
    raise exception 'invalid_item';
  end if;

  select f.id, f.is_household into fid, fhouse from public.foods f
  where f.household_id = hid
    and ((product is not null and f.is_household and f.mercadona_product_id = product)
         or lower(f.name) = lower(clean))
  order by (f.mercadona_product_id = product) desc nulls last
  limit 1;
  if fid is not null and not fhouse then
    raise exception 'name_taken';
  end if;

  if fid is null then
    insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g,
      default_store, default_location, keeping, stock_mode, is_household, mercadona_product_id, household_unit)
    values (hid, clean, 'other', 0, 0, 0, 0, store::public.store_kind, 'pantry', 'keeps', 'presence', true,
      product, unit)
    returning id into fid;
  else
    update public.foods f set household_unit = coalesce(unit, f.household_unit),
      mercadona_product_id = coalesce(product, f.mercadona_product_id)
    where f.id = fid and f.household_id = hid;
  end if;

  insert into public.food_presence (household_id, food_id, in_stock, list_week, want_qty, changed_at, changed_by)
  values (hid, fid, false, null, qty, now(), (select auth.uid()))
  on conflict (household_id, food_id) do update
    set in_stock = false, list_week = null, want_qty = coalesce(excluded.want_qty, public.food_presence.want_qty),
        changed_at = excluded.changed_at, changed_by = excluded.changed_by;
  return fid;
end;
$$;
revoke execute on function public.create_household_item(uuid, text, text, text, text, numeric) from public, anon;
grant execute on function public.create_household_item(uuid, text, text, text, text, numeric) to authenticated;

-- Cantidad a comprar de un producto de casa (null = sin cantidad). No cambia si «hay» o «no hay».
create or replace function public.set_household_quantity(hid uuid, food uuid, qty numeric default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if qty is not null and (qty <= 0 or qty > 10000) then
    raise exception 'invalid_item';
  end if;
  perform 1 from public.foods f where f.id = food and f.household_id = hid and f.is_household;
  if not found then
    raise exception 'invalid_item';
  end if;
  -- Sin fila de presencia aún, el producto está «no hay» (como lo deja create_household_item).
  insert into public.food_presence (household_id, food_id, in_stock, list_week, want_qty, changed_at, changed_by)
  values (hid, food, false, null, qty, now(), (select auth.uid()))
  on conflict (household_id, food_id) do update set want_qty = excluded.want_qty;
end;
$$;
revoke execute on function public.set_household_quantity(uuid, uuid, numeric) from public, anon;
grant execute on function public.set_household_quantity(uuid, uuid, numeric) to authenticated;
