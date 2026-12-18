-- Fase 43 C: revisión cada 2 semanas. Perímetros nuevos en body_measurements, fecha de la próxima revisión por persona,
-- metadatos de las fotos de progreso y el bucket privado `progress-photos`. Todo aditivo e idempotente: el cliente
-- anterior ignora las columnas y la tabla nuevas, así que es compatible hacia atrás (puede llegar unos minutos tarde).

-- 1. Perímetros (lista cerrada: pecho, bíceps, cuádriceps, glúteo, cadera y cintura). Todos opcionales; rangos anchos
-- por segmento (un bíceps no mide como un pecho).
alter table public.body_measurements
  add column if not exists chest_cm numeric(4,1) check (chest_cm between 40 and 250),
  add column if not exists biceps_right_cm numeric(4,1) check (biceps_right_cm between 15 and 100),
  add column if not exists biceps_left_cm numeric(4,1) check (biceps_left_cm between 15 and 100),
  add column if not exists quad_right_cm numeric(4,1) check (quad_right_cm between 25 and 150),
  add column if not exists quad_left_cm numeric(4,1) check (quad_left_cm between 25 and 150),
  add column if not exists glute_cm numeric(4,1) check (glute_cm between 40 and 250);

grant update (chest_cm, biceps_right_cm, biceps_left_cm, quad_right_cm, quad_left_cm, glute_cm)
  on public.body_measurements to authenticated;

-- Destino de la FK compuesta de las fotos (que nada cruce de hogar).
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.body_measurements'::regclass and conname = 'body_measurements_household_id_id_key'
  ) then
    alter table public.body_measurements
      add constraint body_measurements_household_id_id_key unique (household_id, id);
  end if;
end;
$$;

-- 2. Fecha de la próxima revisión, por persona (vive en el perfil: dato personal, edita la persona o el admin).
alter table public.person_profiles add column if not exists next_review_on date
  check (next_review_on is null or next_review_on >= '2000-01-01');
grant update (next_review_on) on public.person_profiles to authenticated;

-- 3. Metadatos de las fotos. SOLO la propia persona las ve, sube y borra (ni el admin ni la pareja).
create table if not exists public.progress_photos (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null,
  taken_on date not null check (taken_on >= '2000-01-01'),
  pose text not null check (pose in ('front', 'side', 'back')),
  -- {household}/{user}/{fecha}/{postura}.jpg dentro del bucket `progress-photos`.
  storage_path text not null check (char_length(storage_path) <= 200),
  -- Las medidas a las que está vinculada (opcional). Si se borran, la foto se queda sin vincular.
  measurement_id uuid,
  created_at timestamptz not null default now(),
  unique (household_id, user_id, taken_on, pose),
  foreign key (household_id, user_id) references public.household_members (household_id, user_id) on delete cascade,
  -- NO ACTION hacia el hogar (el borrado en cascada del hogar lo resuelve igual); al borrar la medida solo se anula
  -- measurement_id (PostgreSQL 15+), sin tocar household_id.
  foreign key (household_id, measurement_id) references public.body_measurements (household_id, id) on delete set null (measurement_id)
);
create index if not exists progress_photos_household_idx on public.progress_photos (household_id);
create index if not exists progress_photos_person_idx on public.progress_photos (household_id, user_id, taken_on desc);
create index if not exists progress_photos_measurement_idx on public.progress_photos (household_id, measurement_id);

alter table public.progress_photos enable row level security;
drop policy if exists "Cada persona ve sus fotos" on public.progress_photos;
create policy "Cada persona ve sus fotos" on public.progress_photos
  for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_household_member(household_id)));
drop policy if exists "Cada persona sube sus fotos" on public.progress_photos;
create policy "Cada persona sube sus fotos" on public.progress_photos
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_household_member(household_id)));
drop policy if exists "Cada persona vincula sus fotos" on public.progress_photos;
create policy "Cada persona vincula sus fotos" on public.progress_photos
  for update to authenticated
  using (user_id = (select auth.uid()) and (select private.is_household_member(household_id)))
  with check (user_id = (select auth.uid()) and (select private.is_household_member(household_id)));
drop policy if exists "Cada persona borra sus fotos" on public.progress_photos;
create policy "Cada persona borra sus fotos" on public.progress_photos
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select private.is_household_member(household_id)));

revoke all on public.progress_photos from anon, authenticated;
grant select, insert, delete on public.progress_photos to authenticated;
-- Solo se puede cambiar la vinculación; la foto no cambia de dueña ni de día.
grant update (measurement_id) on public.progress_photos to authenticated;

-- 4. Bucket privado y su RLS: la ruta es {household}/{user}/{fecha}/{postura}.jpg y solo entra quien es esa persona.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('progress-photos', 'progress-photos', false, 5242880, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg'];

create or replace function private.owns_progress_photo_path(object_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when (storage.foldername(object_name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then (storage.foldername(object_name))[2] = (select auth.uid())::text
      and (select private.is_household_member(((storage.foldername(object_name))[1])::uuid))
    else false
  end
$$;
revoke all on function private.owns_progress_photo_path(text) from public, anon;
grant execute on function private.owns_progress_photo_path(text) to authenticated;

drop policy if exists "Cada persona ve sus fotos de progreso" on storage.objects;
create policy "Cada persona ve sus fotos de progreso" on storage.objects
  for select to authenticated
  using (bucket_id = 'progress-photos' and (select private.owns_progress_photo_path(name)));
drop policy if exists "Cada persona sube sus fotos de progreso" on storage.objects;
create policy "Cada persona sube sus fotos de progreso" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'progress-photos' and (select private.owns_progress_photo_path(name)));
drop policy if exists "Cada persona reemplaza sus fotos de progreso" on storage.objects;
create policy "Cada persona reemplaza sus fotos de progreso" on storage.objects
  for update to authenticated
  using (bucket_id = 'progress-photos' and (select private.owns_progress_photo_path(name)))
  with check (bucket_id = 'progress-photos' and (select private.owns_progress_photo_path(name)));
drop policy if exists "Cada persona borra sus fotos de progreso" on storage.objects;
create policy "Cada persona borra sus fotos de progreso" on storage.objects
  for delete to authenticated
  using (bucket_id = 'progress-photos' and (select private.owns_progress_photo_path(name)));
