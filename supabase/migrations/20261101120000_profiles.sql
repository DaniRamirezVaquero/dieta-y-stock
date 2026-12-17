-- Fase 2: perfil por persona y histórico de medidas. El objetivo diario no se guarda:
-- se calcula en el cliente (src/lib/targets.ts) a partir del perfil y de la última medida.
create type public.sex as enum ('female', 'male');
create type public.activity_level as enum ('sedentary', 'light', 'moderate', 'high');
create type public.body_goal as enum ('lose_fat', 'maintain', 'gain_muscle');
create type public.measurement_source as enum ('tanita', 'renpho', 'manual');

-- Un perfil pertenece a un miembro del hogar (FK compuesta): garantiza que es de alguien de esa casa.
create table public.person_profiles (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null,
  sex public.sex not null,
  -- «La fecha no puede ser futura» se valida en el cliente: current_date no es inmutable en un CHECK.
  birth_date date not null check (birth_date >= '1900-01-01'),
  height_cm numeric(4,1) not null check (height_cm between 100 and 250),
  activity_level public.activity_level not null default 'light',
  goal public.body_goal not null default 'maintain',
  goal_adjustment_pct numeric(4,1) not null default 0 check (goal_adjustment_pct between -40 and 40),
  protein_g_per_kg numeric(3,1) not null default 2.0 check (protein_g_per_kg between 0.8 and 3.5),
  fat_g_per_kg numeric(3,1) not null default 0.8 check (fat_g_per_kg between 0.3 and 2.0),
  updated_at timestamptz not null default now(),
  primary key (household_id, user_id),
  foreign key (household_id, user_id) references public.household_members (household_id, user_id) on delete cascade
);

-- Una medida por persona y día.
create table public.body_measurements (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null,
  measured_on date not null,
  source public.measurement_source not null default 'manual',
  weight_kg numeric(5,2) not null check (weight_kg between 20 and 350),
  body_fat_pct numeric(4,1) check (body_fat_pct between 2 and 75),
  muscle_mass_kg numeric(5,2) check (muscle_mass_kg between 5 and 200),
  bone_mass_kg numeric(4,2) check (bone_mass_kg between 0.5 and 10),
  water_pct numeric(4,1) check (water_pct between 20 and 85),
  visceral_fat numeric(3,1) check (visceral_fat between 1 and 59),
  device_bmr_kcal integer check (device_bmr_kcal between 500 and 6000),
  waist_cm numeric(4,1) check (waist_cm between 30 and 250),
  hip_cm numeric(4,1) check (hip_cm between 30 and 250),
  notes text check (char_length(notes) <= 200),
  created_at timestamptz not null default now(),
  unique (household_id, user_id, measured_on),
  foreign key (household_id, user_id) references public.household_members (household_id, user_id) on delete cascade
);
create index body_measurements_household_id_idx on public.body_measurements (household_id);
create index body_measurements_member_date_idx on public.body_measurements (household_id, user_id, measured_on desc);

-- La propia persona edita sus datos; el admin, los de cualquiera del hogar.
create function private.can_edit_person(hid uuid, uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = hid and m.user_id = (select auth.uid())
      and (m.role = 'admin' or uid = (select auth.uid()))
  );
$$;
revoke execute on function private.can_edit_person(uuid, uuid) from public, anon;
grant execute on function private.can_edit_person(uuid, uuid) to authenticated;

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke execute on function private.touch_updated_at() from public, anon;
create trigger person_profiles_touch before update on public.person_profiles
  for each row execute function private.touch_updated_at();

alter table public.person_profiles enable row level security;
create policy "Miembros ven los perfiles de su hogar" on public.person_profiles
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Cada persona o el admin crea el perfil" on public.person_profiles
  for insert to authenticated with check ((select private.can_edit_person(household_id, user_id)));
create policy "Cada persona o el admin edita el perfil" on public.person_profiles
  for update to authenticated
  using ((select private.can_edit_person(household_id, user_id)))
  with check ((select private.can_edit_person(household_id, user_id)));
create policy "Cada persona o el admin borra el perfil" on public.person_profiles
  for delete to authenticated using ((select private.can_edit_person(household_id, user_id)));

alter table public.body_measurements enable row level security;
create policy "Miembros ven las medidas de su hogar" on public.body_measurements
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Cada persona o el admin crea medidas" on public.body_measurements
  for insert to authenticated with check ((select private.can_edit_person(household_id, user_id)));
create policy "Cada persona o el admin edita medidas" on public.body_measurements
  for update to authenticated
  using ((select private.can_edit_person(household_id, user_id)))
  with check ((select private.can_edit_person(household_id, user_id)));
create policy "Cada persona o el admin borra medidas" on public.body_measurements
  for delete to authenticated using ((select private.can_edit_person(household_id, user_id)));

-- Sin UPDATE sobre household_id ni user_id: nadie «mueve» una fila a otra persona u otro hogar.
revoke all on public.person_profiles from anon, authenticated;
revoke all on public.body_measurements from anon, authenticated;
grant select, insert, delete on public.person_profiles to authenticated;
grant select, insert, delete on public.body_measurements to authenticated;
grant update (sex, birth_date, height_cm, activity_level, goal, goal_adjustment_pct, protein_g_per_kg, fat_g_per_kg)
  on public.person_profiles to authenticated;
grant update (measured_on, source, weight_kg, body_fat_pct, muscle_mass_kg, bone_mass_kg, water_pct, visceral_fat,
  device_bmr_kcal, waist_cm, hip_cm, notes) on public.body_measurements to authenticated;
