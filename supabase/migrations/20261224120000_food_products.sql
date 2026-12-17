-- Fase 34 C: varios productos por alimento. `foods.mercadona_product_id` sigue siendo el producto preferido (el que se
-- enseña y el que fija el envase); esta tabla guarda los demás que también sirven («otro pimiento asado»), para que el
-- ticket los reconozca como ese alimento y una variante en casa cubra la necesidad.
--
-- Empieza vacía: no reescribe ni borra nada. Hija de foods con FK compuesta (household_id, food_id) para que nada cruce
-- de hogar, sin FK directa a households (como shopping_skips). Dato compartido de la casa → lo escribe cualquier
-- miembro. Sin update: se quita y se vuelve a poner. Si un producto sale del surtido de Mercadona se pierde su vínculo (cascada), como
-- `foods.mercadona_product_id` lo deja a null.

create table public.food_products (
  household_id uuid not null,
  food_id uuid not null,
  product_id text not null references public.mercadona_products (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (household_id, food_id, product_id),
  constraint food_products_food_fkey foreign key (household_id, food_id)
    references public.foods (household_id, id) on delete cascade
);
create index food_products_household_idx on public.food_products (household_id);
create index food_products_product_idx on public.food_products (product_id);

alter table public.food_products enable row level security;

create policy "Miembros ven los productos de un alimento" on public.food_products
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros añaden un producto a un alimento" on public.food_products
  for insert to authenticated with check ((select private.is_household_member(household_id)));
create policy "Miembros quitan un producto de un alimento" on public.food_products
  for delete to authenticated using ((select private.is_household_member(household_id)));

revoke all on public.food_products from anon, authenticated;
grant select, delete on public.food_products to authenticated;
grant insert (household_id, food_id, product_id) on public.food_products to authenticated;
