-- Fase 33D: lo que se añade a mano a la lista de la compra (un alimento del catálogo, con cantidad o «a ojo»), sin
-- pasar por la dieta. list_week = «desde qué semana»: el lunes de la lista en que se añadió. La lista cuenta los
-- extras con list_week <= su último lunes y se arrastran semana tras semana hasta que se compran o se quitan
-- (decisión del 04-12-2026). La app los suma a lo que pide el plan (src/lib/shoppingExtras.ts); no entran en meal_needs.
--
-- Sin FK directa a households, como plan_away (20261102170000_meal_plan.sql): con ella PostgREST vería esta tabla como
-- puente entre households y foods y los embeds darían PGRST201. La casa queda garantizada por la FK compuesta a foods,
-- y el borrado de la casa (o del alimento) llega en cascada por ahí.
--
-- Permisos: dato compartido de la casa → lo escribe cualquier miembro. Los productos de casa (is_household) tienen su
-- propio camino (add_household_item) y no se admiten aquí. Sin update: se quita y se vuelve a añadir.
--
-- Al comprar: comprar el alimento desde una lista (movimiento 'purchase' de un envase con list_week, que es lo que
-- registran add_stock e import_receipt, o «hay» marcado desde una lista en food_presence) borra sus extras de esa
-- semana y de las anteriores. Va en triggers de la base, no en el cliente, para que sea atómico con la compra y valga
-- también para el ticket de Mercadona. Deshacer la compra no los devuelve.

create table public.shopping_extras (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  food_id uuid not null,
  list_week date not null,
  grams numeric(9, 2), -- null = «a ojo»
  created_at timestamptz not null default now(),
  constraint shopping_extras_food_fkey foreign key (household_id, food_id)
    references public.foods (household_id, id) on delete cascade,
  constraint shopping_extras_list_week_check check (extract(isodow from list_week) = 1),
  constraint shopping_extras_grams_check check (grams is null or (grams > 0 and grams <= 100000))
);
create index shopping_extras_food_idx on public.shopping_extras (household_id, food_id);
create index shopping_extras_week_idx on public.shopping_extras (household_id, list_week);

alter table public.shopping_extras enable row level security;

create policy "Miembros ven lo añadido a la lista" on public.shopping_extras
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros añaden comida a la lista" on public.shopping_extras
  for insert to authenticated
  with check (
    (select private.is_household_member(household_id))
    and not exists (
      select 1 from public.foods f
      where f.household_id = shopping_extras.household_id and f.id = shopping_extras.food_id and f.is_household
    )
  );
create policy "Miembros quitan lo añadido a la lista" on public.shopping_extras
  for delete to authenticated using ((select private.is_household_member(household_id)));

revoke all on public.shopping_extras from anon, authenticated;
grant select, delete on public.shopping_extras to authenticated;
grant insert (household_id, food_id, list_week, grams) on public.shopping_extras to authenticated;

-- Borra los extras de un alimento hasta esa semana de compra (incluida).
create function private.clear_shopping_extras(hid uuid, food uuid, week date) returns void
language sql security definer set search_path = '' as $$
  delete from public.shopping_extras e
  where e.household_id = hid and e.food_id = food and e.list_week <= week;
$$;
revoke execute on function private.clear_shopping_extras(uuid, uuid, date) from public, anon, authenticated;

-- Compra desde una lista: el envase lleva list_week; abrir un envase lo copia pero no es 'purchase'.
create function private.stock_purchase_clears_extras() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'purchase' then
    perform private.clear_shopping_extras(s.household_id, s.food_id, s.list_week)
    from public.stock_items s
    where s.id = new.item_id and s.household_id = new.household_id and s.food_id is not null and s.list_week is not null;
  end if;
  return null;
end;
$$;
revoke execute on function private.stock_purchase_clears_extras() from public, anon, authenticated;
create trigger stock_purchase_clears_extras after insert on public.stock_movements
  for each row execute function private.stock_purchase_clears_extras();

-- «Hay» marcado desde una lista (los alimentos «hay / no hay» no tienen movimientos de stock).
create function private.presence_purchase_clears_extras() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.in_stock and new.list_week is not null then
    perform private.clear_shopping_extras(new.household_id, new.food_id, new.list_week);
  end if;
  return null;
end;
$$;
revoke execute on function private.presence_purchase_clears_extras() from public, anon, authenticated;
create trigger presence_purchase_clears_extras after insert or update on public.food_presence
  for each row execute function private.presence_purchase_clears_extras();
