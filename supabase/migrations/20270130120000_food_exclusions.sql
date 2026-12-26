-- Issue 244: lo que una persona de la casa no come, con sustituto opcional. La dieta sigue siendo común: la app cambia
-- solo el plato de esa persona (cantidades, compra, stock y macros).
-- Compatible hacia atrás: solo añade una tabla; el cliente viejo no la usa.

create table public.food_exclusions (
  -- Sin FK directa a households (como day_compensations): con ella PostgREST vería la tabla como puente entre households
  -- y household_members. El borrado de la casa llega en cascada por las compuestas.
  household_id uuid not null,
  user_id uuid not null,
  food_id uuid not null,
  substitute_food_id uuid,
  created_at timestamptz not null default now(),
  primary key (household_id, user_id, food_id),
  constraint food_exclusions_other_food check (substitute_food_id <> food_id),
  constraint food_exclusions_member_fkey foreign key (household_id, user_id)
    references public.household_members (household_id, user_id) on delete cascade,
  constraint food_exclusions_food_fkey foreign key (household_id, food_id)
    references public.foods (household_id, id) on delete cascade,
  -- NO ACTION: un alimento que es el sustituto de alguien no se borra sin más.
  constraint food_exclusions_substitute_fkey foreign key (household_id, substitute_food_id)
    references public.foods (household_id, id)
);
create index food_exclusions_food_idx on public.food_exclusions (household_id, food_id);
create index food_exclusions_substitute_idx on public.food_exclusions (household_id, substitute_food_id);

alter table public.food_exclusions enable row level security;
create policy "La casa ve lo que no come cada persona" on public.food_exclusions
  for select to authenticated
  using (household_id = any ((select private.my_household_ids())::uuid[]));
create policy "Cada persona apunta lo suyo (o el admin)" on public.food_exclusions
  for insert to authenticated
  with check ((select private.can_edit_person(household_id, user_id)));
create policy "Cada persona cambia lo suyo (o el admin)" on public.food_exclusions
  for update to authenticated
  using ((select private.can_edit_person(household_id, user_id)))
  with check ((select private.can_edit_person(household_id, user_id)));
create policy "Cada persona borra lo suyo (o el admin)" on public.food_exclusions
  for delete to authenticated
  using ((select private.can_edit_person(household_id, user_id)));
revoke all on public.food_exclusions from anon, authenticated;
-- El upsert del cliente nombra también las columnas de la clave en el `do update`.
grant select, insert, update, delete on public.food_exclusions to authenticated;
grant select on public.food_exclusions to service_role;
