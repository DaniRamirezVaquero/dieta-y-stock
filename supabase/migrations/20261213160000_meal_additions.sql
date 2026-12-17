-- Fase 36 (parte C): lo que se añade a una comida aún sin confirmar, por persona y día (PRD 36 B, C y G): el batido
-- (propuesto por el aviso o añadido a mano) y los alimentos de proteína sugeridos. Es plan de esa persona: la app lo
-- suma a sus macros y lo saca del stock al confirmar como cualquier línea con dueño; no entra en el motor de
-- cantidades. Dato compartido de la casa (cualquier miembro, como la confirmación). Sin FK directa a households
-- (como plan_person_choices y meal_logs: evita PGRST201); la casa llega por las compuestas.
create type public.meal_addition_kind as enum ('shake', 'protein');

create table public.meal_additions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  plan_date date not null,
  meal public.meal_type not null,
  user_id uuid not null,
  food_id uuid not null,
  grams numeric(6,1) not null constraint meal_additions_grams_range check (grams > 0 and grams <= 2000),
  kind public.meal_addition_kind not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  constraint meal_additions_member_fkey foreign key (household_id, user_id)
    references public.household_members (household_id, user_id) on delete cascade,
  -- Borrar el alimento quita lo añadido (es plan de un día, no historial).
  constraint meal_additions_food_fkey foreign key (household_id, food_id)
    references public.foods (household_id, id) on delete cascade
);
create index meal_additions_day_idx on public.meal_additions (household_id, plan_date);
create index meal_additions_member_idx on public.meal_additions (household_id, user_id);
create index meal_additions_food_idx on public.meal_additions (household_id, food_id);
-- Máximo 1 batido por persona y día (PRD 36B; el del comodín lo cuida el cliente).
create unique index meal_additions_one_shake on public.meal_additions (household_id, plan_date, user_id)
  where kind = 'shake';
-- Un alimento una sola vez por comida y persona: volver a añadirlo cambia los gramos.
create unique index meal_additions_one_food on public.meal_additions (household_id, plan_date, meal, user_id, food_id);

alter table public.meal_additions enable row level security;
create policy "Miembros ven lo añadido a las comidas" on public.meal_additions
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros añaden a las comidas" on public.meal_additions
  for insert to authenticated with check ((select private.is_household_member(household_id)));
create policy "Miembros cambian lo añadido" on public.meal_additions
  for update to authenticated using ((select private.is_household_member(household_id)))
  with check ((select private.is_household_member(household_id)));
create policy "Miembros quitan lo añadido" on public.meal_additions
  for delete to authenticated using ((select private.is_household_member(household_id)));
revoke all on public.meal_additions from anon, authenticated;
grant select, insert, delete on public.meal_additions to authenticated;
grant update (grams) on public.meal_additions to authenticated;
