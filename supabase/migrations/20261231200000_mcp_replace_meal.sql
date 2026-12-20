-- Fase 26 (issue 69): corregir una comida del plan ya confirmada por el MCP. Caso real: la app autoconfirma el
-- almuerzo según el plan y avisa «tócala si no fue así»; en vez de tocar la app, la persona le dice al agente lo
-- que realmente fue («fue fuera, un costillar y un burrito») y el agente lo corrige con propuesta previa y
-- confirmación en la conversación. Por defecto solo el dueño del token; la otra persona solo si se dice
-- expresamente. Si no estaba confirmada no crea nada: para eso está confirmar_comida (not_found).
--
-- La construcción y validación de people (quién es quién, estados, límites de estimación «agente») se extrae de
-- mcp_confirm_meal a private.mcp_build_meal_people y la comparten confirmar y corregir, para que no diverjan.
-- mcp_replace_meal actúa como la persona del token (private.mcp_as pone auth.uid) y llama a
-- public.replace_meal_confirmation, la misma RPC de editar en la app: deshace el registro anterior devolviendo su
-- stock y reconfirma con lo nuevo, todo o nada (confirmation_changed si lo salido ya se tocó a mano). Fecha: hoy o
-- hasta 7 días atrás (Madrid); futura: future, más atrás: too_old. Auditoría sin texto libre.

create function private.mcp_build_meal_people(
  person uuid, hid uuid, estado text, people jsonb, lines jsonb, cooked jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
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
begin
  if estado is null or estado not in ('comida', 'saltada', 'fuera')
    or jsonb_typeof(people) is distinct from 'array' or jsonb_array_length(people) not between 1 and 2
    or jsonb_typeof(coalesce(lines, '[]')) is distinct from 'array' then
    raise exception 'invalid_confirmation';
  end if;
  -- Solo «comida» saca del stock; saltada y fuera no llevan líneas ni tanda.
  if estado <> 'comida' and (jsonb_array_length(coalesce(lines, '[]')) > 0 or cooked is not null) then
    raise exception 'invalid_confirmation';
  end if;

  begin
    for p in select * from jsonb_array_elements(people) loop
      if jsonb_typeof(p) is distinct from 'object' then
        raise exception 'invalid_confirmation';
      end if;
      who := p->>'quien';
      if who is null or who not in ('yo', 'otra') or who = any(seen) then
        raise exception 'invalid_confirmation';
      end if;
      seen := seen || who;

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

      k := round(nullif(p->>'kcal', '')::numeric, 1);
      pr := round(nullif(p->>'protein', '')::numeric, 1);
      ca := round(nullif(p->>'carbs', '')::numeric, 1);
      fa := round(nullif(p->>'fat', '')::numeric, 1);
      txt := nullif(trim(p->>'texto'), '');

      if estado = 'fuera' then
        if txt is null or char_length(txt) > 500
          or jsonb_typeof(p->'kcal') is distinct from 'number'
          or jsonb_typeof(p->'protein') is distinct from 'number'
          or jsonb_typeof(p->'carbs') is distinct from 'number'
          or jsonb_typeof(p->'fat') is distinct from 'number'
          or k <= 0 or k > 5000 or pr < 0 or pr > 400 or ca < 0 or ca > 700 or fa < 0 or fa > 400 then
          raise exception 'invalid_confirmation';
        end if;
        built := built || jsonb_build_array(jsonb_build_object(
          'user_id', pid, 'status', 'away', 'away_size', 'normal', 'from_pot', false,
          'kcal', k, 'protein', pr, 'carbs', ca, 'fat', fa,
          'estimate_text', txt, 'estimate_source', 'agente'));
      elsif estado = 'saltada' then
        built := built || jsonb_build_array(jsonb_build_object(
          'user_id', pid, 'status', 'skipped', 'from_pot', false,
          'kcal', 0, 'protein', 0, 'carbs', 0, 'fat', 0));
      else
        -- Los cuatro macros juntos o ninguno (sin objetivo no hay macros que apuntar), en rango amplio: son los del
        -- plan, calculados por el mismo motor que la app.
        if (k is null) <> (pr is null) or (k is null) <> (ca is null) or (k is null) <> (fa is null)
          or k < 0 or k > 20000 or pr < 0 or pr > 20000 or ca < 0 or ca > 20000 or fa < 0 or fa > 20000
          or (p ? 'detail' and jsonb_typeof(p->'detail') is distinct from 'object') then
          raise exception 'invalid_confirmation';
        end if;
        built := built || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
          'user_id', pid, 'status', 'eaten',
          'from_pot', coalesce((p->>'from_pot')::boolean, false),
          'kcal', k, 'protein', pr, 'carbs', ca, 'fat', fa,
          'detail', case when jsonb_typeof(p->'detail') = 'object' then p->'detail' end)));
      end if;
      audit_people := audit_people || jsonb_build_array(who);
    end loop;
  exception
    when raise_exception then raise;
    when others then raise exception 'invalid_confirmation';
  end;

  return jsonb_build_object('built', built, 'audit_people', audit_people);
end;
$$;
revoke execute on function private.mcp_build_meal_people(uuid, uuid, text, jsonb, jsonb, jsonb)
  from public, anon, authenticated;

-- mcp_confirm_meal pasa a usar el helper; mismo contrato y errores que en la A6.
create or replace function public.mcp_confirm_meal(
  person uuid, hid uuid, on_date date, which_meal public.meal_type, estado text,
  people jsonb, lines jsonb default '[]', cooked jsonb default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Madrid')::date;
  built jsonb;
  audit_people jsonb;
  gaps jsonb;
begin
  perform private.mcp_as(person, hid);
  if on_date is null or which_meal is null then
    raise exception 'invalid_confirmation';
  end if;
  if on_date > today then
    raise exception 'future';
  end if;
  if on_date < today - 7 then
    raise exception 'too_old';
  end if;
  select b->'built', b->'audit_people' into built, audit_people
  from private.mcp_build_meal_people(person, hid, estado, people, lines, cooked) b;
  gaps := private.confirm_meal_core(hid, on_date, which_meal, built, coalesce(lines, '[]'), cooked, '[]', person);
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'confirmar_comida', jsonb_build_object(
    'date', on_date, 'meal', which_meal, 'estado', estado, 'people', audit_people));
  return jsonb_build_object(
    'fecha', on_date, 'comida', which_meal, 'estado', estado,
    'personas', audit_people, 'faltas', gaps);
end;
$$;

create function public.mcp_replace_meal(
  person uuid, hid uuid, on_date date, which_meal public.meal_type, estado text,
  people jsonb, lines jsonb default '[]', cooked jsonb default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Madrid')::date;
  built jsonb;
  audit_people jsonb;
  gaps jsonb;
begin
  perform private.mcp_as(person, hid);
  if on_date is null or which_meal is null then
    raise exception 'invalid_confirmation';
  end if;
  if on_date > today then
    raise exception 'future';
  end if;
  if on_date < today - 7 then
    raise exception 'too_old';
  end if;
  select b->'built', b->'audit_people' into built, audit_people
  from private.mcp_build_meal_people(person, hid, estado, people, lines, cooked) b;
  -- La RPC de la app exige registro previo de cada persona (not_found si no) y deshace/reconfirma todo o nada.
  gaps := public.replace_meal_confirmation(hid, on_date, which_meal, built, coalesce(lines, '[]'), cooked, '[]');
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'corregir_comida', jsonb_build_object(
    'date', on_date, 'meal', which_meal, 'estado', estado, 'people', audit_people));
  return jsonb_build_object(
    'fecha', on_date, 'comida', which_meal, 'estado', estado,
    'personas', audit_people, 'faltas', gaps);
end;
$$;

revoke execute on function public.mcp_replace_meal(uuid, uuid, date, public.meal_type, text, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.mcp_replace_meal(uuid, uuid, date, public.meal_type, text, jsonb, jsonb, jsonb)
  to service_role;
