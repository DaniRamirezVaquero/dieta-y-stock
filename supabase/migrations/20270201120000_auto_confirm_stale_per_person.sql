-- Confirmar a mano la comida de una persona ya no deja sin apuntar sola la de las demás cuando la foto no lleva olla
-- ni tanda. El resto de la función, como estaba.
create or replace function private.auto_confirm_meals(at_time timestamptz default now()) returns int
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

    pot_taken := exists (
      select 1 from public.meal_logs ml
      where ml.household_id = md.household_id and ml.plan_date = md.plan_date and ml.meal = md.meal and ml.from_pot
    );
    takes_pot := exists (
      select 1 from jsonb_array_elements(md.people) p
      where (p->>'user_id')::uuid = any(due) and coalesce((p->>'from_pot')::boolean, true)
    );
    -- Obsoleta: alguien confirmó a mano después de calcular la foto. Solo importa si de la foto saldría la olla o la
    -- tanda, calculadas contando con quien confirmó; lo de cada persona no depende de las demás. Antes se saltaba
    -- siempre, y la comida de la otra persona seguía pendiente (y pidiendo compra) hasta que alguien abría la app.
    if takes_pot and not pot_taken
      and (md.cooked is not null
        or exists (select 1 from jsonb_array_elements(md.lines) l where nullif(l->>'user_id', '') is null))
      and exists (
        select 1 from public.meal_logs ml
        where ml.household_id = md.household_id and ml.plan_date = md.plan_date and ml.meal = md.meal
          and not ml.auto_confirmed and not (ml.user_id = any(md.basis))
      ) then
      continue;
    end if;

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
