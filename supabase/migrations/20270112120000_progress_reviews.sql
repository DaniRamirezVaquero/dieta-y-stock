-- Fase 99 (issue 115): revisión guiada «Cómo ha ido». Cómo se ha encontrado la persona (hambre, energía, digestión y una
-- nota) en cada revisión. Dato de salud: SOLO la propia persona la lee y escribe (ni el admin ni la pareja). El
-- nutricionista la recibe por la Edge Function `reader`, con la clave de servicio. Todo aditivo: compatible hacia atrás.
create table public.progress_reviews (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null,
  reviewed_on date not null check (reviewed_on >= '2000-01-01'),
  -- 1 poca, 2 normal, 3 mucha; null = sin contestar.
  hunger smallint check (hunger between 1 and 3),
  energy smallint check (energy between 1 and 3),
  digestion smallint check (digestion between 1 and 3),
  note text check (char_length(note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, user_id, reviewed_on),
  foreign key (household_id, user_id) references public.household_members (household_id, user_id) on delete cascade
);
create index progress_reviews_household_idx on public.progress_reviews (household_id);

create trigger progress_reviews_touch before update on public.progress_reviews
  for each row execute function private.touch_updated_at();

alter table public.progress_reviews enable row level security;
create policy "Cada persona ve sus revisiones" on public.progress_reviews
  for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_household_member(household_id)));
create policy "Cada persona crea sus revisiones" on public.progress_reviews
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_household_member(household_id)));
create policy "Cada persona edita sus revisiones" on public.progress_reviews
  for update to authenticated
  using (user_id = (select auth.uid()) and (select private.is_household_member(household_id)))
  with check (user_id = (select auth.uid()) and (select private.is_household_member(household_id)));
create policy "Cada persona borra sus revisiones" on public.progress_reviews
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select private.is_household_member(household_id)));
revoke all on public.progress_reviews from anon, authenticated;
-- El upsert de supabase-js reescribe también las columnas de la clave: hace falta UPDATE de toda la fila (la RLS la acota).
grant select, insert, update, delete on public.progress_reviews to authenticated;
