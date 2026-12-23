-- Mejora 102: cada persona elige a qué hora empieza su día. Antes de esa hora, «hoy» sigue siendo el día anterior.
-- Sin fila, las 04:00 (DEFAULT_DAY_CUTOFF en el cliente). Solo decide qué día es «hoy»: no reescribe registros.
create table public.day_cutoffs (
  -- PK sustituta por lo mismo que meal_times: que PostgREST no la vea como puente entre households y sus miembros.
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null,
  starts_at time not null default '04:00' check (starts_at <= '06:00'),
  unique (household_id, user_id),
  foreign key (household_id, user_id) references public.household_members (household_id, user_id) on delete cascade
);
create index day_cutoffs_household_id_idx on public.day_cutoffs (household_id);

alter table public.day_cutoffs enable row level security;
create policy "Miembros ven el inicio del día de su hogar" on public.day_cutoffs
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Cada persona o el admin crea su inicio del día" on public.day_cutoffs
  for insert to authenticated with check ((select private.can_edit_person(household_id, user_id)));
create policy "Cada persona o el admin edita su inicio del día" on public.day_cutoffs
  for update to authenticated
  using ((select private.can_edit_person(household_id, user_id)))
  with check ((select private.can_edit_person(household_id, user_id)));
create policy "Cada persona o el admin borra su inicio del día" on public.day_cutoffs
  for delete to authenticated using ((select private.can_edit_person(household_id, user_id)));
revoke all on public.day_cutoffs from anon, authenticated;
grant select, insert, delete on public.day_cutoffs to authenticated;
grant update (starts_at) on public.day_cutoffs to authenticated;

-- RPC y no upsert de supabase-js: este intentaría actualizar también household_id y user_id, sin permiso de UPDATE.
-- security invoker: la RLS decide.
create function public.save_day_cutoff(hid uuid, uid uuid, starts time) returns void
language sql security invoker set search_path = '' as $$
  insert into public.day_cutoffs (household_id, user_id, starts_at) values (hid, uid, starts)
  on conflict (household_id, user_id) do update set starts_at = excluded.starts_at;
$$;
revoke all on function public.save_day_cutoff(uuid, uuid, time) from public, anon;
grant execute on function public.save_day_cutoff(uuid, uuid, time) to authenticated;
