-- Fase 25A: opción por persona. Encima de la elección de la casa (plan_choices), cada persona puede comer otra
-- opción del mismo bloque ese día. Sin fila = come la de la casa. Dato compartido de la casa: cualquier miembro.
create table public.plan_person_choices (
  household_id uuid not null,
  plan_date date not null,
  meal public.meal_type not null,
  user_id uuid not null,
  option_id uuid not null,
  updated_at timestamptz not null default now(),
  primary key (household_id, plan_date, meal, user_id),
  -- Sin FK directa a households (como plan_away y meal_logs: evita PGRST201); la casa llega por las compuestas.
  constraint plan_person_choices_member_fkey foreign key (household_id, user_id)
    references public.household_members (household_id, user_id) on delete cascade,
  constraint plan_person_choices_option_fkey foreign key (household_id, option_id)
    references public.diet_options (household_id, id) on delete cascade
);
create index plan_person_choices_member_idx on public.plan_person_choices (household_id, user_id);
create index plan_person_choices_option_idx on public.plan_person_choices (household_id, option_id);

alter table public.plan_person_choices enable row level security;
create policy "Miembros ven las elecciones por persona" on public.plan_person_choices
  for select to authenticated using ((select private.is_household_member(household_id)));
revoke all on public.plan_person_choices from anon, authenticated;
-- Se escribe solo por la RPC set_person_choices, que valida las reglas.
grant select on public.plan_person_choices to authenticated;

-- choices: [{plan_date, meal, user_id, option_id|null}] (null = vuelve a la de la casa), de 1 a 100, sin repetir
-- (fecha, comida, persona). Todo o nada. Errores: not_member, invalid_choice. Que la opción sea distinta de la de la
-- casa lo cuida el cliente (solo él conoce la opción por defecto).
create function public.set_person_choices(hid uuid, choices jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if jsonb_typeof(choices) is distinct from 'array' then
    raise exception 'invalid_choice';
  end if;
  if jsonb_array_length(choices) not between 1 and 100 then
    raise exception 'invalid_choice';
  end if;
  if exists (
    select 1 from jsonb_array_elements(choices) c
    where (c->>'plan_date')::date is null or (c->>'meal')::public.meal_type is null
      or (c->>'user_id')::uuid is null
  ) then
    raise exception 'invalid_choice';
  end if;
  if (
    select count(*) <> count(distinct ((c->>'plan_date')::date, (c->>'meal')::public.meal_type, (c->>'user_id')::uuid))
    from jsonb_array_elements(choices) c
  ) then
    raise exception 'invalid_choice';
  end if;
  -- La persona es de la casa y la opción (si la hay) también, y de un bloque de esa comida.
  if exists (
    select 1 from jsonb_array_elements(choices) c
    where not exists (
        select 1 from public.household_members m
        where m.household_id = hid and m.user_id = (c->>'user_id')::uuid
      )
      or (
        nullif(c->>'option_id', '') is not null and not exists (
          select 1 from public.diet_options o
          join public.diet_slots s on s.household_id = o.household_id and s.id = o.slot_id
          where o.household_id = hid and o.id = (c->>'option_id')::uuid
            and s.meal = (c->>'meal')::public.meal_type
        )
      )
  ) then
    raise exception 'invalid_choice';
  end if;

  delete from public.plan_person_choices p
  using jsonb_array_elements(choices) c
  where p.household_id = hid and p.plan_date = (c->>'plan_date')::date
    and p.meal = (c->>'meal')::public.meal_type and p.user_id = (c->>'user_id')::uuid
    and nullif(c->>'option_id', '') is null;

  insert into public.plan_person_choices (household_id, plan_date, meal, user_id, option_id)
  select hid, (c->>'plan_date')::date, (c->>'meal')::public.meal_type, (c->>'user_id')::uuid, (c->>'option_id')::uuid
  from jsonb_array_elements(choices) c
  where nullif(c->>'option_id', '') is not null
  on conflict (household_id, plan_date, meal, user_id)
    do update set option_id = excluded.option_id, updated_at = now();
exception
  when raise_exception then raise;
  when others then raise exception 'invalid_choice';
end;
$$;
revoke execute on function public.set_person_choices(uuid, jsonb) from public, anon;
grant execute on function public.set_person_choices(uuid, jsonb) to authenticated;
