-- Issue 108: compensar un exceso aligerando lo que queda del día. Estado por persona y día (aviso mostrado, respuesta y
-- cantidades aceptadas). Es estrictamente propio: ni la otra persona ni el admin lo leen o cambian. De una comida
-- compartida, las demás personas solo reciben comida y gramos (`lightened_meals`), para que la olla cuadre.
-- Compatible hacia atrás: solo añade una tabla y una función; el cliente viejo no las usa.

create table public.day_compensations (
  -- Sin FK directa a households (como meal_logs): con ella PostgREST vería la tabla como puente entre households y
  -- household_members y `households(name)` sería ambiguo (PGRST201). El borrado de la casa llega en cascada por la compuesta.
  household_id uuid not null,
  user_id uuid not null,
  plan_date date not null,
  shown_at timestamptz not null default now(),
  choice text constraint day_compensations_choice check (choice in ('accepted', 'rejected')),
  compensation jsonb constraint day_compensations_data check (
    compensation is null or (jsonb_typeof(compensation) = 'object' and octet_length(compensation::text) <= 16384)),
  primary key (household_id, user_id, plan_date),
  constraint day_compensations_member_fkey foreign key (household_id, user_id)
    references public.household_members (household_id, user_id) on delete cascade
);
create index day_compensations_day_idx on public.day_compensations (household_id, plan_date);

alter table public.day_compensations enable row level security;
create policy "Cada persona ve su compensación" on public.day_compensations
  for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_household_member(household_id)));
create policy "Cada persona crea su compensación" on public.day_compensations
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_household_member(household_id)));
create policy "Cada persona cambia su compensación" on public.day_compensations
  for update to authenticated
  using (user_id = (select auth.uid()) and (select private.is_household_member(household_id)))
  with check (user_id = (select auth.uid()) and (select private.is_household_member(household_id)));
create policy "Cada persona borra su compensación" on public.day_compensations
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select private.is_household_member(household_id)));
revoke all on public.day_compensations from anon, authenticated;
-- El upsert del cliente nombra también las columnas de la clave en el `do update`.
grant select, insert, update, delete on public.day_compensations to authenticated;
grant select on public.day_compensations to service_role;

-- Lo aligerado de las demás personas de la casa: comida, persona y gramos. Ni cifras ni motivo (se copian solo esas
-- claves del jsonb). `security definer` porque la RLS de la tabla no deja leer filas ajenas. El MCP lee la tabla con
-- service_role, así que a él le sale vacía.
create function public.lightened_meals(hid uuid, from_date date, to_date date)
returns table (user_id uuid, plan_date date, meal text, option_id text, dropped boolean, lines jsonb)
language sql stable security definer set search_path = '' as $$
  select c.user_id, c.plan_date, m.value->>'meal', m.value->>'optionId', coalesce(m.value->'dropped' = 'true'::jsonb, false),
    coalesce((
      select jsonb_agg(jsonb_build_object('ingredientId', l.value->'ingredientId', 'foodId', l.value->'foodId',
        'grams', l.value->'grams', 'units', l.value->'units'))
      from jsonb_array_elements(case when jsonb_typeof(m.value->'lines') = 'array' then m.value->'lines' else '[]' end) l
    ), '[]')
  from public.day_compensations c
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(c.compensation->'meals') = 'array' then c.compensation->'meals' else '[]' end) m
  where private.is_household_member(hid)
    and c.household_id = hid
    and c.user_id <> (select auth.uid())
    and c.plan_date between from_date and to_date;
$$;
revoke execute on function public.lightened_meals(uuid, date, date) from public, anon;
grant execute on function public.lightened_meals(uuid, date, date) to authenticated, service_role;
