-- Fase 32 (parte 1): editar lo confirmado sin deshacerlo (D) y «Se acabó» guardado con la confirmación (F).
-- · meal_logs.detail: lo que la persona escribió (principales, líneas, «otra cosa», añadidos), para volver a cargarlo
--   al editar. Lo valida el cliente con zod; aquí solo se exige objeto y tamaño.
-- · meal_logs.finished: los alimentos «a ojo» que esta confirmación pasó a «no hay», con su estado anterior, para
--   devolverlos a «hay» al deshacer o editar (Decisiones de producto 2). Se guarda en el registro de quien come
--   primero en la llamada.
-- · El cuerpo de confirm_meal y de undo_meal_confirmation (4 args) pasa a funciones privadas sin comprobación de
--   miembro (private.confirm_meal_core, private.undo_person) para que replace_meal_confirmation las encadene todo o nada.
alter table public.meal_logs
  add column detail jsonb,
  add column finished jsonb not null default '[]',
  add constraint meal_logs_detail_check
    check (detail is null or (jsonb_typeof(detail) = 'object' and pg_column_size(detail) <= 16384)),
  add constraint meal_logs_finished_check
    check (jsonb_typeof(finished) = 'array' and pg_column_size(finished) <= 8192);

-- Devuelve a «hay» lo que una confirmación marcó «no hay», solo si sigue como ella lo dejó (mismo changed_at): si
-- alguien lo tocó después (compró, lo marcó a mano), no se pisa.
create function private.restore_finished(hid uuid, entries jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  e jsonb;
  fid uuid;
  stamp timestamptz;
begin
  for e in select * from jsonb_array_elements(entries) loop
    fid := (e->>'food_id')::uuid;
    stamp := (e->>'changed_at')::timestamptz;
    if not exists (
      select 1 from public.food_presence fp
      where fp.household_id = hid and fp.food_id = fid and not fp.in_stock and fp.changed_at = stamp
    ) then
      continue;
    end if;
    if (e->>'had_row')::boolean then
      update public.food_presence fp
      set in_stock = true, list_week = nullif(e->>'list_week', '')::date, changed_at = now(), changed_by = null
      where fp.household_id = hid and fp.food_id = fid;
    else
      delete from public.food_presence fp where fp.household_id = hid and fp.food_id = fid;
    end if;
  end loop;
end;
$$;

-- Núcleo de confirm_meal (cuerpo de 20261205130000 sin la comprobación de miembro): actor = quien queda en
-- confirmed_by y en las salidas (null: lo apunta el servidor). detail va dentro de cada persona; finished = [food_id].

create function private.confirm_meal_core(
  hid uuid, on_date date, which_meal public.meal_type, people jsonb,
  lines jsonb, cooked jsonb, finished jsonb, actor uuid
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p jsonb;
  l jsonb;
  pid uuid;
  seen uuid[] := '{}';
  eaters uuid[] := '{}';
  st public.meal_status;
  asz public.away_size;
  k numeric;
  pr numeric;
  ca numeric;
  fa numeric;
  eats boolean;
  pot_taken boolean;
  fid uuid;
  did uuid;
  owner uuid;
  qty numeric;
  got numeric;
  gaps jsonb := '[]';
  cook_dish uuid;
  cook_n numeric;
  cook_loc public.storage_location;
  item uuid;
  fin jsonb := '[]';
  fid_p uuid;
  prev public.food_presence;
  stamp timestamptz := clock_timestamp();
begin
  lines := coalesce(lines, '[]');
  cooked := case when cooked = 'null'::jsonb then null else cooked end;
  finished := coalesce(finished, '[]');
  -- Plazo de 7 días hacia atrás: igual que CONFIRM_MAX_DAYS_BACK en src/lib/pendingMeals.ts (si cambias uno, cambia el otro).
  if on_date is null or which_meal is null or on_date < current_date - 7 or on_date > current_date + 1
    or jsonb_typeof(people) is distinct from 'array' or jsonb_array_length(people) not between 1 and 2
    or jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) > 100
    or jsonb_typeof(finished) is distinct from 'array' or jsonb_array_length(finished) > 50 then
    raise exception 'invalid_confirmation';
  end if;

  -- La fila de la comida ordena a dos móviles que confirman a la vez. Si un «deshacer» la borra entre medias, se
  -- vuelve a crear.
  loop
    insert into public.meal_confirmations (household_id, plan_date, meal, confirmed_by)
    values (hid, on_date, which_meal, actor) on conflict do nothing;
    perform 1 from public.meal_confirmations c
    where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal for update;
    exit when found;
  end loop;

  pot_taken := exists (
    select 1 from public.meal_logs ml
    where ml.household_id = hid and ml.plan_date = on_date and ml.meal = which_meal and ml.from_pot
  );

  begin
    for p in select * from jsonb_array_elements(people) loop
      pid := (p->>'user_id')::uuid;
      st := (p->>'status')::public.meal_status;
      asz := nullif(p->>'away_size', '')::public.away_size;
      k := round(nullif(p->>'kcal', '')::numeric, 1);
      pr := round(nullif(p->>'protein', '')::numeric, 1);
      ca := round(nullif(p->>'carbs', '')::numeric, 1);
      fa := round(nullif(p->>'fat', '')::numeric, 1);
      if pid is null or st is null or pid = any(seen) or not exists (
        select 1 from public.household_members hm where hm.household_id = hid and hm.user_id = pid
      ) then
        raise exception 'invalid_confirmation';
      end if;
      seen := seen || pid;
      if exists (
        select 1 from public.meal_logs ml
        where ml.household_id = hid and ml.plan_date = on_date and ml.meal = which_meal and ml.user_id = pid
      ) then
        raise exception 'already_confirmed';
      end if;
      eats := st::text in ('eaten', 'adjusted', 'other');
      if eats then
        eaters := eaters || pid;
      end if;
      insert into public.meal_logs (household_id, plan_date, meal, user_id, status, away_size,
        kcal, protein_g, carbs_g, fat_g, from_pot, detail)
      values (hid, on_date, which_meal, pid, st, asz, k, pr, ca, fa,
        eats and coalesce((p->>'from_pot')::boolean, true),
        case when jsonb_typeof(p->'detail') = 'object' then p->'detail' end);
    end loop;
  exception
    when raise_exception then raise;
    when others then raise exception 'invalid_confirmation';
  end;

  if (jsonb_array_length(lines) > 0 or cooked is not null or jsonb_array_length(finished) > 0)
    and cardinality(eaters) = 0 then
    raise exception 'invalid_confirmation';
  end if;

  -- Primero la tanda: las líneas pueden sacar de ella.
  if cooked is not null then
    if pot_taken then
      raise exception 'already_confirmed';
    end if;
    begin
      cook_dish := (cooked->>'dish_id')::uuid;
      cook_n := (cooked->>'servings')::numeric;
      cook_loc := (cooked->>'location')::public.storage_location;
    exception when others then
      raise exception 'invalid_confirmation';
    end;
    if cook_dish is null or cook_n is null or cook_loc is null or cook_n <> trunc(cook_n)
      or cook_n < 1 or cook_n > 100 or cook_loc not in ('fridge', 'freezer') then
      raise exception 'invalid_confirmation';
    end if;
    if not exists (
      select 1 from public.dishes d where d.id = cook_dish and d.household_id = hid and d.batch_friendly
    ) then
      raise exception 'not_found';
    end if;
    insert into public.stock_items (household_id, dish_id, location)
    values (hid, cook_dish, cook_loc) returning id into item;
    insert into public.stock_movements (household_id, item_id, kind, delta, to_location, user_id, plan_date, meal)
    values (hid, item, 'cooked', cook_n, cook_loc, actor, on_date, which_meal);
  end if;

  for l in select * from jsonb_array_elements(lines) loop
    begin
      fid := nullif(l->>'food_id', '')::uuid;
      did := nullif(l->>'dish_id', '')::uuid;
      owner := nullif(l->>'user_id', '')::uuid;
      qty := round((l->>'quantity')::numeric, 2);
    exception when others then
      raise exception 'invalid_confirmation';
    end;
    if (fid is null) = (did is null) or qty is null or qty <= 0 then
      raise exception 'invalid_confirmation';
    end if;
    if owner is null then
      if pot_taken then
        raise exception 'already_confirmed';
      end if;
    elsif not owner = any(eaters) then
      raise exception 'invalid_confirmation';
    end if;
    if fid is not null then
      if qty > 100000 then
        raise exception 'invalid_confirmation';
      end if;
      if not exists (select 1 from public.foods f where f.id = fid and f.household_id = hid) then
        raise exception 'not_found';
      end if;
      got := private.consume_food(hid, fid, qty, on_date, which_meal, actor, owner);
    else
      if qty <> trunc(qty) or qty > 100 then
        raise exception 'invalid_confirmation';
      end if;
      if not exists (select 1 from public.dishes d where d.id = did and d.household_id = hid) then
        raise exception 'not_found';
      end if;
      got := private.consume_dish(hid, did, qty, on_date, which_meal, actor, owner);
    end if;
    if got < qty - 0.005 then
      gaps := gaps || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'food_id', fid, 'dish_id', did, 'quantity', round(qty - got, 2), 'user_id', owner)));
    end if;
  end loop;

  -- «Se acabó» de lo «a ojo»: pasa a «no hay» y se guarda cómo estaba, en el registro de quien come primero, para
  -- que deshacer o editar lo devuelva a «hay».
  for fid_p in select distinct x::uuid from jsonb_array_elements_text(finished) as t(x) loop
    perform 1 from public.foods f where f.id = fid_p and f.household_id = hid and f.stock_mode = 'presence';
    if not found then
      raise exception 'invalid_presence';
    end if;
    select * into prev from public.food_presence fp where fp.household_id = hid and fp.food_id = fid_p;
    -- Ya estaba en «no hay»: no hay nada que devolver.
    continue when found and not prev.in_stock;
    fin := fin || jsonb_build_array(jsonb_build_object('food_id', fid_p, 'had_row', found,
      'list_week', prev.list_week, 'changed_at', stamp));
    insert into public.food_presence (household_id, food_id, in_stock, list_week, changed_at, changed_by)
    values (hid, fid_p, false, null, stamp, actor)
    on conflict (household_id, food_id) do update
      set in_stock = false, list_week = null, changed_at = excluded.changed_at, changed_by = excluded.changed_by;
  end loop;
  if jsonb_array_length(fin) > 0 then
    update public.meal_logs ml set finished = fin
    where ml.household_id = hid and ml.plan_date = on_date and ml.meal = which_meal and ml.user_id = eaters[1];
  end if;

  update public.meal_confirmations c set missing = c.missing || gaps
  where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal;
  return gaps;
end;
$$;

-- Confirma lo de una o dos personas de una comida (ver el núcleo). El séptimo argumento tiene valor por defecto: un
-- cliente anterior a esta fase sigue funcionando.
drop function public.confirm_meal(uuid, date, public.meal_type, jsonb, jsonb, jsonb);
create function public.confirm_meal(
  hid uuid, on_date date, which_meal public.meal_type, people jsonb,
  lines jsonb default '[]', cooked jsonb default null, finished jsonb default '[]'
) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  return private.confirm_meal_core(hid, on_date, which_meal, people, lines, cooked, finished, (select auth.uid()));
end;
$$;

-- Deshace lo de una persona (cuerpo de undo_meal_confirmation de 20261205130000 sin la comprobación de miembro; ahora
-- también devuelve a «hay» lo que esa persona marcó «Se acabó»).

create function private.undo_person(hid uuid, on_date date, which_meal public.meal_type, person uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  pot_stays boolean;
  leftovers uuid[] := '{}';
begin
  perform 1 from public.meal_confirmations c
  where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal for update;
  if not found or not exists (
    select 1 from public.meal_logs ml
    where ml.household_id = hid and ml.plan_date = on_date and ml.meal = which_meal and ml.user_id = person
  ) then
    raise exception 'not_found';
  end if;

  pot_stays := exists (
    select 1 from public.meal_logs ml
    where ml.household_id = hid and ml.plan_date = on_date and ml.meal = which_meal and ml.user_id <> person
      and ml.from_pot
  );

  if not pot_stays then
    perform 1 from public.stock_items s
    where s.household_id = hid and s.id in (
      select m.item_id from public.stock_movements m
      where m.household_id = hid and m.plan_date = on_date and m.meal = which_meal and m.kind = 'cooked'
    ) for update;
    select coalesce(array_agg(m.item_id), '{}') into leftovers
    from public.stock_movements m
    where m.household_id = hid and m.plan_date = on_date and m.meal = which_meal and m.kind = 'cooked';

    if exists (
      select 1 from public.stock_movements m
      where m.household_id = hid and m.item_id = any(leftovers)
        and (m.plan_date is distinct from on_date or m.meal is distinct from which_meal or m.for_user <> person)
    ) then
      raise exception 'confirmation_changed';
    end if;
  end if;

  if exists (
    with back as (
      select c.item_id, min(c.created_at) as since from public.stock_movements c
      where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal and c.kind = 'consume'
        and (c.for_user = person or (not pot_stays and c.for_user is null))
      group by c.item_id
    )
    select 1 from back b
    join public.stock_movements m on m.household_id = hid and m.item_id = b.item_id and m.created_at >= b.since
    where m.kind in ('adjust', 'discard') or (m.kind = 'consume' and m.plan_date is null)
  ) then
    raise exception 'confirmation_changed';
  end if;

  -- Lo que esta persona marcó «Se acabó» vuelve a «hay», salvo que alguien lo haya tocado después.
  perform private.restore_finished(hid, ml.finished) from public.meal_logs ml
  where ml.household_id = hid and ml.plan_date = on_date and ml.meal = which_meal and ml.user_id = person;

  delete from public.stock_movements m
  where m.household_id = hid and m.plan_date = on_date and m.meal = which_meal
    and (m.for_user = person or (not pot_stays and m.for_user is null));
  delete from public.stock_items s where s.household_id = hid and s.id = any(leftovers);
  delete from public.meal_logs ml
  where ml.household_id = hid and ml.plan_date = on_date and ml.meal = which_meal and ml.user_id = person;

  -- Las faltas de lo que ha vuelto dejan de avisarse.
  update public.meal_confirmations c set missing = (
    select coalesce(jsonb_agg(g.gap order by g.n), '[]')
    from jsonb_array_elements(c.missing) with ordinality as g(gap, n)
    where not (coalesce(g.gap->>'user_id' = person::text, false) or (not pot_stays and g.gap->>'user_id' is null))
  )
  where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal;

  delete from public.meal_confirmations c
  where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal and not exists (
    select 1 from public.meal_logs ml
    where ml.household_id = hid and ml.plan_date = on_date and ml.meal = which_meal
  );
end;
$$;

create or replace function public.undo_meal_confirmation(hid uuid, on_date date, which_meal public.meal_type, person uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  perform private.undo_person(hid, on_date, which_meal, person);
end;
$$;

-- La de tres argumentos (compatibilidad con el cliente anterior a la 25B) ya no hace falta.
drop function public.undo_meal_confirmation(uuid, date, public.meal_type);

-- Edita lo confirmado de una o dos personas: deshace su registro y vuelve a confirmar con lo nuevo, todo en la misma
-- transacción. Si algo falla (confirmation_changed: lo salido ya se ajustó a mano; not_found: alguien lo deshizo;
-- already_confirmed…), nada cambia. Mismos errores y plazo que confirm_meal.
create function public.replace_meal_confirmation(
  hid uuid, on_date date, which_meal public.meal_type, people jsonb,
  lines jsonb default '[]', cooked jsonb default null, finished jsonb default '[]'
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p jsonb;
  pid uuid;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  -- Plazo de 7 días hacia atrás: igual que confirm_meal.
  if on_date is null or which_meal is null or on_date < current_date - 7 or on_date > current_date + 1
    or jsonb_typeof(people) is distinct from 'array' or jsonb_array_length(people) not between 1 and 2 then
    raise exception 'invalid_confirmation';
  end if;

  perform 1 from public.meal_confirmations c
  where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal for update;
  if not found then
    raise exception 'not_found';
  end if;

  for p in select * from jsonb_array_elements(people) loop
    begin
      pid := (p->>'user_id')::uuid;
    exception when others then
      raise exception 'invalid_confirmation';
    end;
    if pid is null or not exists (
      select 1 from public.meal_logs ml
      where ml.household_id = hid and ml.plan_date = on_date and ml.meal = which_meal and ml.user_id = pid
    ) then
      raise exception 'not_found';
    end if;
    perform private.undo_person(hid, on_date, which_meal, pid);
  end loop;

  return private.confirm_meal_core(hid, on_date, which_meal, people, lines, cooked, finished, (select auth.uid()));
end;
$$;

revoke execute on function private.restore_finished(uuid, jsonb) from public, anon, authenticated;
revoke execute on function private.confirm_meal_core(uuid, date, public.meal_type, jsonb, jsonb, jsonb, jsonb, uuid) from public, anon, authenticated;
revoke execute on function private.undo_person(uuid, date, public.meal_type, uuid) from public, anon, authenticated;
revoke execute on function public.confirm_meal(uuid, date, public.meal_type, jsonb, jsonb, jsonb, jsonb) from public, anon;
revoke execute on function public.undo_meal_confirmation(uuid, date, public.meal_type, uuid) from public, anon;
revoke execute on function public.replace_meal_confirmation(uuid, date, public.meal_type, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.confirm_meal(uuid, date, public.meal_type, jsonb, jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.undo_meal_confirmation(uuid, date, public.meal_type, uuid) to authenticated;
grant execute on function public.replace_meal_confirmation(uuid, date, public.meal_type, jsonb, jsonb, jsonb, jsonb) to authenticated;
