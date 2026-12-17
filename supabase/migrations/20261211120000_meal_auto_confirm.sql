-- Fase 32 (parte 3): la comida del plan se apunta sola 2 h después de la hora de cada persona.
-- El servidor no sabe calcular raciones: la app calcula «lo que se apuntaría solo» de hoy y mañana y lo sube
-- (meal_defaults, como meal_needs); un pg_cron cada 15 min lo aplica con private.confirm_meal_core cuando toca.
-- · meal_logs.auto_confirmed: el registro lo apuntó el servidor (≠ MealLog.auto del cliente, que es «fuera» derivado).
-- · private.auto_confirm_config.since: día (Madrid) en que se aplica esta migración; nada anterior se apunta solo
--   (lo anterior sigue en «Pendientes», Decisions Log 03-12-2026). En producción se aplica el mismo día de fusionar.
alter table public.meal_logs add column auto_confirmed boolean not null default false;

create table private.auto_confirm_config (
  id boolean primary key default true check (id),
  since date not null
);
insert into private.auto_confirm_config (id, since) values (true, (now() at time zone 'Europe/Madrid')::date);

-- Quién deshizo su comida: queda pendiente y no se vuelve a apuntar sola (ni por el cron ni porque la app resuba la
-- foto). Solo «Confirmar» o «Editar» (replace, que no pasa por aquí) la vuelven a apuntar. Lo escribe
-- undo_meal_confirmation y lo lee auto_confirm_meals; se limpia al sincronizar (nada de hace más de 2 días).
create table private.auto_confirm_skips (
  household_id uuid not null references public.households (id) on delete cascade,
  plan_date date not null,
  meal public.meal_type not null,
  user_id uuid not null,
  primary key (household_id, plan_date, meal, user_id)
);

-- Deshacer lo de una persona (cuerpo en meal_edit) y, además, descartarla del auto-apunte de esa comida.
create or replace function public.undo_meal_confirmation(hid uuid, on_date date, which_meal public.meal_type, person uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  perform private.undo_person(hid, on_date, which_meal, person);
  insert into private.auto_confirm_skips (household_id, plan_date, meal, user_id)
  values (hid, on_date, which_meal, person) on conflict do nothing;
end;
$$;

-- Foto de lo que se apuntaría solo. people = objetos de persona de confirm_meal (status 'eaten', macros, from_pot);
-- lines/cooked = lo mismo que confirm_meal; basis = quién tenía registro real al calcularla (si después alguien
-- confirma a mano a otra persona, la foto está obsoleta y no se aplica).
create table public.meal_defaults (
  household_id uuid not null references public.households (id) on delete cascade,
  plan_date date not null,
  meal public.meal_type not null,
  people jsonb not null,
  lines jsonb not null default '[]',
  cooked jsonb,
  basis uuid[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (household_id, plan_date, meal)
);

alter table public.meal_defaults enable row level security;
create policy "Miembros ven lo que se apunta solo" on public.meal_defaults
  for select to authenticated using ((select private.is_household_member(household_id)));
revoke all on public.meal_defaults from anon, authenticated;
grant select on public.meal_defaults to authenticated;

-- defaults: [{date, meal, people[], lines[], cooked, basis[]}]. Reemplaza todo el rango from_date..to_date (hoy y mañana).
create function public.sync_meal_defaults(hid uuid, from_date date, to_date date, defaults jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  e jsonb;
  d date;
  m public.meal_type;
  ppl jsonb;
  lns jsonb;
  ck jsonb;
  bs uuid[];
  who jsonb;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  if from_date is null or to_date is null or to_date < from_date or to_date - from_date > 1
    or from_date < current_date - 1 or coalesce(jsonb_typeof(defaults), '') <> 'array'
    or jsonb_array_length(defaults) > 10 then
    raise exception 'invalid_defaults';
  end if;

  delete from public.meal_defaults where household_id = hid and plan_date between from_date and to_date;
  delete from public.meal_defaults where household_id = hid and plan_date < current_date - 2;
  delete from private.auto_confirm_skips where household_id = hid and plan_date < current_date - 2;

  begin
    for e in select * from jsonb_array_elements(defaults) loop
      d := (e->>'date')::date;
      m := (e->>'meal')::public.meal_type;
      ppl := e->'people';
      lns := coalesce(e->'lines', '[]');
      ck := case when e->'cooked' = 'null'::jsonb then null else e->'cooked' end;
      bs := array(select jsonb_array_elements_text(coalesce(e->'basis', '[]'))::uuid);
      if d is null or d < from_date or d > to_date
        or jsonb_typeof(ppl) is distinct from 'array' or jsonb_array_length(ppl) not between 1 and 2
        or jsonb_typeof(lns) is distinct from 'array' or jsonb_array_length(lns) > 100
        or (ck is not null and jsonb_typeof(ck) <> 'object') then
        raise exception 'invalid_defaults';
      end if;
      for who in select * from jsonb_array_elements(ppl) loop
        if who->>'status' is distinct from 'eaten' or not exists (
          select 1 from public.household_members hm
          where hm.household_id = hid and hm.user_id = (who->>'user_id')::uuid
        ) then
          raise exception 'invalid_defaults';
        end if;
      end loop;
      insert into public.meal_defaults (household_id, plan_date, meal, people, lines, cooked, basis)
      values (hid, d, m, ppl, lns, ck, bs)
      on conflict (household_id, plan_date, meal) do update
        set people = excluded.people, lines = excluded.lines, cooked = excluded.cooked, basis = excluded.basis,
            updated_at = now();
    end loop;
  exception
    when raise_exception then raise;
    when others then raise exception 'invalid_defaults';
  end;
end;
$$;
revoke execute on function public.sync_meal_defaults(uuid, date, date, jsonb) from public, anon;
grant execute on function public.sync_meal_defaults(uuid, date, date, jsonb) to authenticated;

-- Cuándo se apunta sola la comida de una persona: su hora (meal_times según día laborable/fin de semana, o la de
-- por defecto) en su zona horaria + 2 h. timestamptz: el cambio de hora no la descuadra.
create function private.meal_due_at(hid uuid, uid uuid, d date, m public.meal_type) returns timestamptz
language sql stable set search_path = '' as $$
  select ((d + coalesce(
      (select mt.at from public.meal_times mt
       where mt.household_id = hid and mt.user_id = uid and mt.meal = m
         and mt.day_kind = (case when extract(isodow from d) >= 6 then 'weekend' else 'workday' end)::public.day_kind),
      private.default_meal_time(m)
    )) at time zone coalesce(
      (select s.time_zone from public.notification_settings s where s.household_id = hid and s.user_id = uid),
      'Europe/Madrid'
    )) + interval '2 hours';
$$;

-- Apunta las comidas cuya hora (+2 h) ya pasó, con la foto que subió la app. Devuelve cuántos registros apuntó.
-- Recupera ayer y hoy (por si el cron no corrió) y nunca antes de auto_confirm_config.since. at_time es un
-- parámetro para poder probarla.
create function private.auto_confirm_meals(at_time timestamptz default now()) returns int
language plpgsql security definer set search_path = '' as $$
declare
  md public.meal_defaults;
  first_day date;
  today_madrid date := (at_time at time zone 'Europe/Madrid')::date;
  due uuid[];
  people_due jsonb;
  lines_due jsonb;
  cooked_due jsonb;
  pot_taken boolean;
  takes_pot boolean;
  n int := 0;
begin
  select greatest(c.since, today_madrid - 1) into first_day from private.auto_confirm_config c;
  if first_day is null then
    return 0;
  end if;

  for md in
    select * from public.meal_defaults x
    where x.plan_date between first_day and today_madrid
    order by x.plan_date, x.meal
  loop
    due := array(
      select (p->>'user_id')::uuid from jsonb_array_elements(md.people) p
      where not exists (
          select 1 from public.meal_logs ml
          where ml.household_id = md.household_id and ml.plan_date = md.plan_date and ml.meal = md.meal
            and ml.user_id = (p->>'user_id')::uuid)
        and not exists (
          select 1 from private.auto_confirm_skips s
          where s.household_id = md.household_id and s.plan_date = md.plan_date and s.meal = md.meal
            and s.user_id = (p->>'user_id')::uuid)
        and private.meal_due_at(md.household_id, (p->>'user_id')::uuid, md.plan_date, md.meal) <= at_time
    );
    if cardinality(due) = 0 then
      continue;
    end if;

    -- Obsoleta: alguien confirmó a mano después de calcular la foto.
    if exists (
      select 1 from public.meal_logs ml
      where ml.household_id = md.household_id and ml.plan_date = md.plan_date and ml.meal = md.meal
        and not ml.auto_confirmed and not (ml.user_id = any(md.basis))
    ) then
      continue;
    end if;

    pot_taken := exists (
      select 1 from public.meal_logs ml
      where ml.household_id = md.household_id and ml.plan_date = md.plan_date and ml.meal = md.meal and ml.from_pot
    );
    takes_pot := exists (
      select 1 from jsonb_array_elements(md.people) p
      where (p->>'user_id')::uuid = any(due) and coalesce((p->>'from_pot')::boolean, true)
    );
    people_due := coalesce((
      select jsonb_agg(p) from jsonb_array_elements(md.people) p where (p->>'user_id')::uuid = any(due)
    ), '[]');
    -- La olla (líneas sin dueño) y la tanda salen una sola vez: solo si nadie la ha empezado y quien se apunta ahora
    -- come de ella. Con horas distintas, la segunda persona ya no las lleva.
    lines_due := coalesce((
      select jsonb_agg(l) from jsonb_array_elements(md.lines) l
      where case when nullif(l->>'user_id', '') is null then (not pot_taken and takes_pot)
                 else (l->>'user_id')::uuid = any(due) end
    ), '[]');
    cooked_due := case when md.cooked is not null and not pot_taken and takes_pot then md.cooked end;

    begin
      perform private.confirm_meal_core(md.household_id, md.plan_date, md.meal, people_due, lines_due, cooked_due, '[]', null);
      update public.meal_logs ml set auto_confirmed = true
      where ml.household_id = md.household_id and ml.plan_date = md.plan_date and ml.meal = md.meal
        and ml.user_id = any(due);
      n := n + cardinality(due);
    exception when others then
      -- Esa comida se queda en «Pendientes» y las demás siguen.
      raise warning 'auto_confirm_meals %/%/%: %', md.household_id, md.plan_date, md.meal, sqlerrm;
    end;
  end loop;
  return n;
end;
$$;

revoke execute on function public.undo_meal_confirmation(uuid, date, public.meal_type, uuid) from public, anon;
grant execute on function public.undo_meal_confirmation(uuid, date, public.meal_type, uuid) to authenticated;
revoke execute on function private.meal_due_at(uuid, uuid, date, public.meal_type) from public, anon, authenticated;
revoke execute on function private.auto_confirm_meals(timestamptz) from public, anon, authenticated;

-- Sin Vault ni Edge Function: el cron llama a SQL directo.
select cron.unschedule('auto-confirm-meals') where exists (select 1 from cron.job where jobname = 'auto-confirm-meals');
select cron.schedule('auto-confirm-meals', '*/15 * * * *', 'select private.auto_confirm_meals()');
