-- Fase 26 A5: comida puntual estimada por el agente externo por el MCP. Dani le dice al agente (Muse/Claude) qué ha
-- comido; el agente estima él mismo los macros (sin llamar a Gemini), crea el título y lo mete ya confirmado con
-- `anadir_comida_puntual`. Solo para el dueño del token por defecto; la otra persona de la casa solo si Dani lo dice
-- expresamente, con sus macros si difieren. Solo estimación: no hay alimentos del catálogo y no sale nada del stock.
--
-- Nueva fuente de estimación `agente` (antes: google, gemini_app, manual, sizes) en extra_meal_people y, por
-- coherencia del tipo, en meal_logs. save_extra_meal se reemplaza copiando su definición vigente
-- (20261229120000_extra_meals.sql) con `agente` añadido a la lista cerrada; lo demás, igual.

-- Los check de estimate_source nacieron en línea (sin nombre): se buscan por su definición y se recrean con nombre.
do $$
declare
  c record;
begin
  for c in
    select con.conname, rel.relname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname in ('extra_meal_people', 'meal_logs')
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) like '%estimate_source%google%'
  loop
    execute format('alter table public.%I drop constraint %I', c.relname, c.conname);
  end loop;
end;
$$;

alter table public.extra_meal_people
  add constraint extra_meal_people_estimate_source_check
  check (estimate_source is null or estimate_source in ('google', 'gemini_app', 'manual', 'sizes', 'agente'));
alter table public.meal_logs
  add constraint meal_logs_estimate_source_check
  check (estimate_source is null or estimate_source in ('google', 'gemini_app', 'manual', 'sizes', 'agente'));

-- save_extra_meal: la vigente con `agente` en la lista de fuentes de estimación. Nada más cambia.
create or replace function public.save_extra_meal(
  hid uuid, extra_id uuid, on_date date, at_time time, extra_name text, is_away boolean, people jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  eid uuid := extra_id;
  today date := (now() at time zone 'Europe/Madrid')::date;
  nm text := nullif(trim(extra_name), '');
  p jsonb;
  it jsonb;
  est jsonb;
  pid uuid;
  src text;
  fid uuid;
  g numeric;
  k numeric;
  pr numeric;
  ca numeric;
  fa numeric;
  etext text;
  esrc text;
  seen uuid[] := '{}';
  seen_foods uuid[];
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if on_date is null or at_time is null or is_away is null
    or on_date < today - 3650 or on_date > today + 365
    or (nm is not null and char_length(nm) > 80)
    or jsonb_typeof(people) is distinct from 'array' or jsonb_array_length(people) not between 1 and 10 then
    raise exception 'invalid_extra';
  end if;

  if eid is null then
    insert into public.extra_meals (household_id, plan_date, meal_time, name, away, created_by)
    values (hid, on_date, at_time, nm, is_away, (select auth.uid()))
    returning id into eid;
  else
    perform 1 from public.extra_meals e where e.household_id = hid and e.id = eid for update;
    if not found then
      raise exception 'not_found';
    end if;
    if exists (
      select 1 from public.extra_meal_people x
      where x.household_id = hid and x.extra_meal_id = eid and x.confirmed_at is not null
    ) then
      raise exception 'already_confirmed';
    end if;
    update public.extra_meals e
    set plan_date = on_date, meal_time = at_time, name = nm, away = is_away
    where e.household_id = hid and e.id = eid;
    -- Sus líneas caen en cascada; se vuelven a escribir enteras.
    delete from public.extra_meal_people x where x.household_id = hid and x.extra_meal_id = eid;
  end if;

  begin
    for p in select * from jsonb_array_elements(people) loop
      if jsonb_typeof(p) is distinct from 'object' then
        raise exception 'invalid_extra';
      end if;
      pid := (p->>'user_id')::uuid;
      src := p->>'source';
      if pid is null or pid = any(seen) or src is null or src not in ('foods', 'estimate') or not exists (
        select 1 from public.household_members hm where hm.household_id = hid and hm.user_id = pid
      ) then
        raise exception 'invalid_extra';
      end if;
      seen := seen || pid;

      if src = 'foods' then
        -- Fuera de casa solo admite estimación; y no se mezclan fuentes en la misma persona.
        if is_away or coalesce(jsonb_typeof(p->'estimate'), 'null') <> 'null'
          or jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') not between 1 and 50 then
          raise exception 'invalid_extra';
        end if;
        k := round(nullif(p->>'kcal', '')::numeric, 1);
        pr := round(nullif(p->>'protein_g', '')::numeric, 1);
        ca := round(nullif(p->>'carbs_g', '')::numeric, 1);
        fa := round(nullif(p->>'fat_g', '')::numeric, 1);
        etext := null;
        esrc := null;
      else
        est := p->'estimate';
        if jsonb_typeof(est) is distinct from 'object'
          or coalesce(jsonb_typeof(p->'items'), 'null') not in ('null', 'array')
          or (jsonb_typeof(p->'items') = 'array' and jsonb_array_length(p->'items') > 0)
          or coalesce(jsonb_typeof(p->'kcal'), 'null') <> 'null' or coalesce(jsonb_typeof(p->'protein_g'), 'null') <> 'null'
          or coalesce(jsonb_typeof(p->'carbs_g'), 'null') <> 'null' or coalesce(jsonb_typeof(p->'fat_g'), 'null') <> 'null' then
          raise exception 'invalid_extra';
        end if;
        etext := nullif(trim(est->>'text'), '');
        esrc := est->>'source';
        if esrc is null or esrc not in ('google', 'gemini_app', 'manual', 'sizes', 'agente')
          or (etext is not null and char_length(etext) > 500) then
          raise exception 'invalid_extra';
        end if;
        k := round(nullif(est->>'kcal', '')::numeric, 1);
        pr := round(nullif(est->>'protein_g', '')::numeric, 1);
        ca := round(nullif(est->>'carbs_g', '')::numeric, 1);
        fa := round(nullif(est->>'fat_g', '')::numeric, 1);
      end if;

      -- Los cuatro macros juntos o ninguno, y en rango (los mismos límites que meal_logs).
      if (k is null) <> (pr is null) or (k is null) <> (ca is null) or (k is null) <> (fa is null)
        or k < 0 or k > 20000 or pr < 0 or pr > 20000 or ca < 0 or ca > 20000 or fa < 0 or fa > 20000 then
        raise exception 'invalid_extra';
      end if;

      insert into public.extra_meal_people (household_id, extra_meal_id, user_id, source, kcal, protein_g, carbs_g,
        fat_g, estimate_text, estimate_source)
      values (hid, eid, pid, src, k, pr, ca, fa, etext, esrc);

      if src = 'foods' then
        seen_foods := '{}';
        for it in select * from jsonb_array_elements(p->'items') loop
          if jsonb_typeof(it) is distinct from 'object' then
            raise exception 'invalid_extra';
          end if;
          fid := (it->>'food_id')::uuid;
          g := round((it->>'grams')::numeric, 2);
          if fid is null or fid = any(seen_foods) or g is null or g <= 0 or g > 20000 then
            raise exception 'invalid_extra';
          end if;
          seen_foods := seen_foods || fid;
          if not exists (select 1 from public.foods f where f.id = fid and f.household_id = hid) then
            raise exception 'not_found';
          end if;
          insert into public.extra_meal_items (household_id, extra_meal_id, user_id, food_id, grams)
          values (hid, eid, pid, fid, g);
        end loop;
      end if;
    end loop;
  exception
    when raise_exception then raise;
    when others then raise exception 'invalid_extra';
  end;

  return eid;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- mcp_add_extra_meal: lo único que el MCP puede llamar para meter una puntual. Solo service_role, actúa como la
-- persona del token (private.mcp_as) y reutiliza save_extra_meal + confirm_extra_meal en la misma transacción, así
-- que queda confirmada y con las mismas reglas que la app. people = [{quien: 'yo' | 'otra', texto, kcal,
-- proteina_g, hidratos_g, grasa_g}]: 'yo' es la persona del token y 'otra' la otra de la casa (si no hay exactamente
-- una, no_other_person). Límites de estimación, los de la app (LIMITS en _shared/mealEstimate.ts): kcal (0, 5000],
-- proteína [0, 400], hidratos [0, 700], grasa [0, 400]. Fecha futura: future (es «he comido», no se crean
-- pendientes). Errores: not_member, future, invalid_extra, no_other_person. Auditoría sin texto libre.
-- ---------------------------------------------------------------------------------------------------------------

create function public.mcp_add_extra_meal(
  person uuid, hid uuid, on_date date, at_time time, extra_name text, is_away boolean, people jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Madrid')::date;
  nm text := nullif(trim(extra_name), '');
  p jsonb;
  who text;
  pid uuid;
  other uuid;
  others int;
  txt text;
  k numeric;
  pr numeric;
  ca numeric;
  fa numeric;
  seen text[] := '{}';
  built jsonb := '[]';
  audit_people jsonb := '[]';
  eid uuid;
begin
  perform private.mcp_as(person, hid);
  if on_date is null or at_time is null or is_away is null
    or nm is null or char_length(nm) > 80
    or jsonb_typeof(people) is distinct from 'array' or jsonb_array_length(people) not between 1 and 2 then
    raise exception 'invalid_extra';
  end if;
  if on_date > today then
    raise exception 'future';
  end if;
  if on_date < today - 3650 then
    raise exception 'invalid_extra';
  end if;

  begin
    for p in select * from jsonb_array_elements(people) loop
      if jsonb_typeof(p) is distinct from 'object' then
        raise exception 'invalid_extra';
      end if;
      who := p->>'quien';
      txt := nullif(trim(p->>'texto'), '');
      if who is null or who not in ('yo', 'otra') or who = any(seen)
        or txt is null or char_length(txt) > 500
        or jsonb_typeof(p->'kcal') is distinct from 'number'
        or jsonb_typeof(p->'proteina_g') is distinct from 'number'
        or jsonb_typeof(p->'hidratos_g') is distinct from 'number'
        or jsonb_typeof(p->'grasa_g') is distinct from 'number' then
        raise exception 'invalid_extra';
      end if;
      seen := seen || who;
      k := round((p->>'kcal')::numeric, 1);
      pr := round((p->>'proteina_g')::numeric, 1);
      ca := round((p->>'hidratos_g')::numeric, 1);
      fa := round((p->>'grasa_g')::numeric, 1);
      if k <= 0 or k > 5000 or pr < 0 or pr > 400 or ca < 0 or ca > 700 or fa < 0 or fa > 400 then
        raise exception 'invalid_extra';
      end if;

      if who = 'yo' then
        pid := person;
      else
        select count(*), min(m.user_id::text)::uuid into others, other
        from public.household_members m
        where m.household_id = hid and m.user_id <> person;
        if others <> 1 then
          raise exception 'no_other_person';
        end if;
        pid := other;
      end if;

      built := built || jsonb_build_array(jsonb_build_object(
        'user_id', pid,
        'source', 'estimate',
        'estimate', jsonb_build_object(
          'text', txt, 'source', 'agente',
          'kcal', k, 'protein_g', pr, 'carbs_g', ca, 'fat_g', fa)));
      audit_people := audit_people || jsonb_build_array(jsonb_build_object(
        'quien', who, 'kcal', k, 'protein_g', pr, 'carbs_g', ca, 'fat_g', fa));
    end loop;
  exception
    when raise_exception then raise;
    when others then raise exception 'invalid_extra';
  end;

  eid := public.save_extra_meal(hid, null, on_date, at_time, nm, is_away, built);
  perform public.confirm_extra_meal(hid, eid, null);

  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'anadir_comida_puntual', jsonb_build_object(
    'extra_meal_id', eid, 'date', on_date, 'time', to_char(at_time, 'HH24:MI'), 'away', is_away,
    'people', audit_people));

  return jsonb_build_object(
    'id', eid, 'fecha', on_date, 'hora', to_char(at_time, 'HH24:MI'), 'fuera', is_away,
    'personas', (select jsonb_agg(item->>'quien') from jsonb_array_elements(audit_people) item));
end;
$$;

revoke execute on function public.mcp_add_extra_meal(uuid, uuid, date, time, text, boolean, jsonb)
  from public, anon, authenticated;
grant execute on function public.mcp_add_extra_meal(uuid, uuid, date, time, text, boolean, jsonb) to service_role;
