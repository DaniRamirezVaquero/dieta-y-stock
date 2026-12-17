-- Fase 22: «fuera» recurrente. Una regla dice «esta persona hace esta comida fuera estos días de la semana, desde
-- starts_on y hasta ends_on (null = sin fin)». No se materializa en plan_away: el cliente la combina al leer
-- (src/lib/planAwayRules.ts), así que quitarla limpia el futuro sin tocar lo ya pasado.
-- Una anulación (plan_away_skips) dice «este día, esta comida, esta persona come en casa aunque haya regla».
--
-- Sin FK directa a households, como plan_away (20261102170000_meal_plan.sql): con ella PostgREST vería estas tablas
-- como puente entre households y household_members y `households(name)` daría PGRST201. La casa queda garantizada
-- por la FK compuesta a household_members y el borrado de la casa llega en cascada por ahí.
--
-- Permisos: la regla es un dato de la persona → la escribe ella o el admin (private.can_edit_person). La anulación es
-- el mismo interruptor del plan que plan_away → cualquier miembro, y solo por la RPC set_plan_away.

create table public.plan_away_rules (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  user_id uuid not null,
  meal public.meal_type not null,
  weekdays smallint[] not null, -- ISO: 1 = lunes … 7 = domingo
  starts_on date not null,
  ends_on date, -- incluido; null = sin fin
  created_at timestamptz not null default now(),
  constraint plan_away_rules_member_fkey foreign key (household_id, user_id)
    references public.household_members (household_id, user_id) on delete cascade,
  constraint plan_away_rules_weekdays_check
    check (cardinality(weekdays) between 1 and 7 and weekdays <@ '{1,2,3,4,5,6,7}'::smallint[]),
  constraint plan_away_rules_dates_check check (ends_on is null or ends_on >= starts_on)
);
create index plan_away_rules_member_idx on public.plan_away_rules (household_id, user_id);

create table public.plan_away_skips (
  household_id uuid not null,
  plan_date date not null,
  meal public.meal_type not null,
  user_id uuid not null,
  primary key (household_id, plan_date, meal, user_id),
  constraint plan_away_skips_member_fkey foreign key (household_id, user_id)
    references public.household_members (household_id, user_id) on delete cascade
);
create index plan_away_skips_member_idx on public.plan_away_skips (household_id, user_id);

alter table public.plan_away_rules enable row level security;
alter table public.plan_away_skips enable row level security;

-- «Hoy» es el de Madrid, como set_diet_week y resolve_meals.
create policy "Miembros ven las reglas de fuera" on public.plan_away_rules
  for select to authenticated using ((select private.is_household_member(household_id)));
-- Solo desde hoy: una regla nueva no reescribe comidas pasadas.
create policy "Cada persona crea sus reglas de fuera" on public.plan_away_rules
  for insert to authenticated
  with check ((select private.can_edit_person(household_id, user_id))
    and starts_on >= (now() at time zone 'Europe/Madrid')::date);
-- Terminar una regla activa (solo ends_on, por el grant de columna), como pronto ayer.
create policy "Cada persona termina sus reglas de fuera" on public.plan_away_rules
  for update to authenticated
  using ((select private.can_edit_person(household_id, user_id))
    and (ends_on is null or ends_on >= (now() at time zone 'Europe/Madrid')::date))
  with check ((select private.can_edit_person(household_id, user_id))
    and ends_on is not null and ends_on >= (now() at time zone 'Europe/Madrid')::date - 1);
-- Borrar solo si aún no ha empezado (o empieza hoy): las que ya empezaron se terminan.
create policy "Cada persona borra sus reglas de fuera sin empezar" on public.plan_away_rules
  for delete to authenticated
  using ((select private.can_edit_person(household_id, user_id))
    and starts_on >= (now() at time zone 'Europe/Madrid')::date);

create policy "Miembros ven las anulaciones de fuera" on public.plan_away_skips
  for select to authenticated using ((select private.is_household_member(household_id)));

revoke all on public.plan_away_rules from anon, authenticated;
revoke all on public.plan_away_skips from anon, authenticated;
grant select, delete on public.plan_away_rules to authenticated;
grant insert (household_id, user_id, meal, weekdays, starts_on, ends_on) on public.plan_away_rules to authenticated;
grant update (ends_on) on public.plan_away_rules to authenticated;
grant select on public.plan_away_skips to authenticated;

-- ¿Alguna regla de esa persona cubre esa comida ese día?
create function private.away_rule_covers(hid uuid, person uuid, on_date date, which_meal public.meal_type)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.plan_away_rules r
    where r.household_id = hid and r.user_id = person and r.meal = which_meal
      and extract(isodow from on_date)::smallint = any (r.weekdays)
      and r.starts_on <= on_date and (r.ends_on is null or on_date <= r.ends_on)
  );
$$;
revoke execute on function private.away_rule_covers(uuid, uuid, date, public.meal_type) from public, anon;

-- El interruptor «Fuera» de una comida y una persona en «Plan». Con regla ese día, quitarlo guarda una anulación
-- y ponerlo la borra; sin regla, pone o quita la fila de plan_away. Idempotente (un doble toque no es un error).
create function public.set_plan_away(hid uuid, on_date date, which_meal public.meal_type, person uuid, away boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  covered boolean;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if on_date is null or which_meal is null or person is null or away is null
    or not exists (select 1 from public.household_members m where m.household_id = hid and m.user_id = person) then
    raise exception 'invalid_away';
  end if;
  covered := private.away_rule_covers(hid, person, on_date, which_meal);

  if away then
    delete from public.plan_away_skips s
    where s.household_id = hid and s.plan_date = on_date and s.meal = which_meal and s.user_id = person;
    if not covered then
      insert into public.plan_away (household_id, plan_date, meal, user_id)
      values (hid, on_date, which_meal, person) on conflict do nothing;
    end if;
  else
    delete from public.plan_away p
    where p.household_id = hid and p.plan_date = on_date and p.meal = which_meal and p.user_id = person;
    if covered then
      insert into public.plan_away_skips (household_id, plan_date, meal, user_id)
      values (hid, on_date, which_meal, person) on conflict do nothing;
    end if;
  end if;
end;
$$;
revoke execute on function public.set_plan_away(uuid, date, public.meal_type, uuid, boolean) from public, anon;
grant execute on function public.set_plan_away(uuid, date, public.meal_type, uuid, boolean) to authenticated;
