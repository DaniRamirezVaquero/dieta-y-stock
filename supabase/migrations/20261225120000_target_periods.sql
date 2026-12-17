-- Fase 62: etapas del objetivo. Periodos por persona con nombre y fechas que sustituyen, mientras duran, el ajuste % (y,
-- opcionalmente, la proteína y la grasa por kilo) del perfil. El objetivo de un día se calcula en el cliente con la etapa
-- activa ese día (src/lib/targetPeriods.ts); fuera de ellas vale el perfil. Tabla nueva: no toca datos existentes y el
-- cliente anterior la ignora, así que es compatible hacia atrás.
create table public.target_periods (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  starts_on date not null check (starts_on >= '2000-01-01'),
  -- Incluido; null = sin fin hasta que se cierre.
  ends_on date,
  goal_adjustment_pct numeric(4,1) not null check (goal_adjustment_pct between -40 and 40),
  -- null = hereda del perfil.
  protein_g_per_kg numeric(3,1) check (protein_g_per_kg between 0.8 and 3.5),
  fat_g_per_kg numeric(3,1) check (fat_g_per_kg between 0.3 and 2.0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on),
  foreign key (household_id, user_id) references public.household_members (household_id, user_id) on delete cascade
);
create index target_periods_household_idx on public.target_periods (household_id);
create index target_periods_person_idx on public.target_periods (household_id, user_id, starts_on);

create trigger target_periods_touch before update on public.target_periods
  for each row execute function private.touch_updated_at();

-- Sin solapes por persona (dos etapas no pueden cubrir el mismo día). Un trigger y no una exclusión GiST para no
-- depender de btree_gist.
create function private.target_periods_no_overlap() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.target_periods p
    where p.household_id = new.household_id
      and p.user_id = new.user_id
      and p.id <> new.id
      and p.starts_on <= coalesce(new.ends_on, 'infinity'::date)
      and coalesce(p.ends_on, 'infinity'::date) >= new.starts_on
  ) then
    raise exception 'overlapping_period' using errcode = '23P01';
  end if;
  return new;
end;
$$;
revoke all on function private.target_periods_no_overlap() from public, anon, authenticated;

create trigger target_periods_no_overlap before insert or update on public.target_periods
  for each row execute function private.target_periods_no_overlap();

alter table public.target_periods enable row level security;
create policy "Miembros ven las etapas de su hogar" on public.target_periods
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Cada persona o el admin crea etapas" on public.target_periods
  for insert to authenticated with check ((select private.can_edit_person(household_id, user_id)));
create policy "Cada persona o el admin edita etapas" on public.target_periods
  for update to authenticated
  using ((select private.can_edit_person(household_id, user_id)))
  with check ((select private.can_edit_person(household_id, user_id)));
create policy "Cada persona o el admin borra etapas" on public.target_periods
  for delete to authenticated using ((select private.can_edit_person(household_id, user_id)));

revoke all on public.target_periods from anon, authenticated;
grant select, insert, delete on public.target_periods to authenticated;
grant update (name, starts_on, ends_on, goal_adjustment_pct, protein_g_per_kg, fat_g_per_kg)
  on public.target_periods to authenticated;
