-- Permisos una vez por consulta. Las políticas de lectura llamaban a private.is_household_member(household_id), que
-- depende de la fila: Postgres la repetía en cada una (200 ms para leer los platos). my_household_ids() no depende de
-- ninguna fila, así que se calcula una sola vez y la fila solo compara su household_id. Quién ve qué no cambia.
-- Solo SELECT: INSERT, UPDATE y DELETE tocan pocas filas y se quedan como estaban.

-- Si algo tiene cogida una tabla, la migración falla (y se relanza) en vez de dejar la app esperando.
set local lock_timeout = '5s';

create function private.my_household_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(m.household_id), '{}'::uuid[])
  from public.household_members m
  where m.user_id = (select auth.uid());
$$;
revoke execute on function private.my_household_ids() from public, anon;
grant execute on function private.my_household_ids() to authenticated;

alter policy "Miembros ven las medidas de su hogar" on public.body_measurements
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven las comidas de tanda" on public.cooking_batch_meals
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven las tandas" on public.cooking_batches
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven la actividad de su hogar" on public.daily_activity
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Cada persona ve su compensación" on public.day_compensations
  using (user_id = (select auth.uid()) and household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven el inicio del día de su hogar" on public.day_cutoffs
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven los trozos" on public.diet_import_chunks
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "diet_import_drafts: miembros leen" on public.diet_import_drafts
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven sus importaciones" on public.diet_import_jobs
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven los elementos" on public.diet_option_items
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven las opciones" on public.diet_options
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven los bloques" on public.diet_slots
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven los cambios de semana" on public.diet_week_shifts
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven las dietas" on public.diets
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven los ingredientes" on public.dish_ingredients
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven los platos" on public.dishes
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven los alimentos de las puntuales" on public.extra_meal_items
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven las personas de las puntuales" on public.extra_meal_people
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven las comidas puntuales" on public.extra_meals
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "food_presence: miembros leen" on public.food_presence
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven los productos de un alimento" on public.food_products
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven las sustituciones" on public.food_swaps
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven las unidades" on public.food_units
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven los alimentos" on public.foods
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven a los miembros de su hogar" on public.household_members
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven su hogar" on public.households
  using (id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven lo añadido a las comidas" on public.meal_additions
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven las confirmaciones" on public.meal_confirmations
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven lo que se apunta solo" on public.meal_defaults
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven los registros de comida" on public.meal_logs
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven las necesidades" on public.meal_needs
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven los horarios de su hogar" on public.meal_times
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven los avisos de su hogar" on public.notification_settings
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven los elementos propios" on public.own_option_items
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven las opciones propias" on public.own_options
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven los perfiles de su hogar" on public.person_profiles
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven las ausencias" on public.plan_away
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven las reglas de fuera" on public.plan_away_rules
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven las anulaciones de fuera" on public.plan_away_skips
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven las elecciones" on public.plan_choices
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven las elecciones por persona" on public.plan_person_choices
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Cada persona ve sus fotos" on public.progress_photos
  using (user_id = (select auth.uid()) and household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Cada cual ve su propuesta pendiente" on public.progress_review_pending
  using (user_id = (select auth.uid()) and household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Cada persona ve sus revisiones" on public.progress_reviews
  using (user_id = (select auth.uid()) and household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Cada persona ve su lector" on public.reader_links
  using (user_id = (select auth.uid()) and household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven las equivalencias" on public.receipt_aliases
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven los tickets" on public.receipts
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven las dosis del batido" on public.shake_doses
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven los batidos marcados" on public.shake_marks
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven lo añadido a la lista" on public.shopping_extras
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven lo que no se compra" on public.shopping_skips
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven el stock" on public.stock_items
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven los movimientos" on public.stock_movements
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "Miembros ven las etapas de su hogar" on public.target_periods
  using (household_id = any ((select private.my_household_ids())::uuid[]));
