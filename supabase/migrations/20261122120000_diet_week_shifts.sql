-- Salirse del plan, fase 1: cambios de semana de la rotación. «Desde el lunes from_monday, la dieta va por la
-- semana week»; las semanas siguientes siguen el orden desde ahí, hasta el siguiente cambio. Sin filas, la
-- semana sale de starts_on como antes. La semana del cliente (rotationWeekOn en src/lib/diets.ts) es la única
-- que la calcula: ningún SQL repite la rotación.
--
-- Regla de permisos: dato compartido de la casa → cualquier miembro, y solo por la RPC set_diet_week
-- (security definer, valida lunes y semana); nadie escribe directamente en la tabla.
create table public.diet_week_shifts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  diet_id uuid not null,
  from_monday date not null check (extract(isodow from from_monday) = 1),
  week smallint not null check (week between 1 and 4),
  created_at timestamptz not null default now(),
  constraint diet_week_shifts_diet_fkey foreign key (household_id, diet_id)
    references public.diets (household_id, id) on delete cascade,
  constraint diet_week_shifts_key unique (household_id, diet_id, from_monday)
);
-- El unique (household_id, diet_id, …) ya cubre las búsquedas por household_id.

alter table public.diet_week_shifts enable row level security;
create policy "Miembros ven los cambios de semana" on public.diet_week_shifts
  for select to authenticated using ((select private.is_household_member(household_id)));
revoke all on public.diet_week_shifts from anon, authenticated;
grant select on public.diet_week_shifts to authenticated;

-- week null = quitar el cambio de ese lunes. Errores: not_member, not_found (la dieta no es de la casa),
-- invalid_week (no es lunes, es anterior a la semana en curso o a la semana de inicio de la dieta, o la
-- semana no existe en la rotación).
create function public.set_diet_week(hid uuid, diet uuid, from_monday date, week smallint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d record;
  today date;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  select dt.starts_on, dt.rotation_weeks into d from public.diets dt where dt.id = diet and dt.household_id = hid;
  if not found then
    raise exception 'not_found';
  end if;
  -- Las semanas pasadas no se reescriben: el lunes de hoy (fecha de Madrid) es el más antiguo que vale.
  today := (now() at time zone 'Europe/Madrid')::date;
  if from_monday is null or extract(isodow from from_monday) <> 1
    or from_monday < today - (extract(isodow from today)::int - 1)
    or from_monday < d.starts_on - (extract(isodow from d.starts_on)::int - 1) then
    raise exception 'invalid_week';
  end if;
  if week is null then
    delete from public.diet_week_shifts s
    where s.household_id = hid and s.diet_id = diet and s.from_monday = set_diet_week.from_monday;
    return;
  end if;
  if week < 1 or week > d.rotation_weeks then
    raise exception 'invalid_week';
  end if;
  insert into public.diet_week_shifts (household_id, diet_id, from_monday, week)
  values (hid, diet, from_monday, week)
  on conflict on constraint diet_week_shifts_key do update set week = excluded.week;
end;
$$;
revoke execute on function public.set_diet_week(uuid, uuid, date, smallint) from public, anon;
grant execute on function public.set_diet_week(uuid, uuid, date, smallint) to authenticated;
