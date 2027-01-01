-- Issue 477 (PR 1): paridad de confirmar por el MCP. «otra_cosa» (comió otra cosa en casa, con stock) y «libre» (tamaño
-- o estimación del agente) en confirmar/corregir, y deshacer una confirmación sin poner otra. Compatible hacia atrás:
-- los estados anteriores se construyen igual.

create or replace function private.mcp_build_meal_people(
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
  asz public.away_size;
  built jsonb := '[]';
  audit_people jsonb := '[]';
begin
  if estado is null or estado not in ('comida', 'saltada', 'fuera', 'otra_cosa', 'libre')
    or jsonb_typeof(people) is distinct from 'array' or jsonb_array_length(people) not between 1 and 2
    or jsonb_typeof(coalesce(lines, '[]')) is distinct from 'array' then
    raise exception 'invalid_confirmation';
  end if;
  -- Solo «comida» y «otra_cosa» sacan del stock, y solo «comida» cocina tanda.
  if (estado not in ('comida', 'otra_cosa') and jsonb_array_length(coalesce(lines, '[]')) > 0)
    or (estado <> 'comida' and cooked is not null) then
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

      if estado = 'libre' and txt is null then
        -- Tamaño de una comida libre: «normal» no llega aquí (se deshace la marca).
        asz := nullif(p->>'away_size', '')::public.away_size;
        if asz is null or asz = 'normal'
          or (k is null) <> (pr is null) or (k is null) <> (ca is null) or (k is null) <> (fa is null)
          or k < 0 or k > 20000 or pr < 0 or pr > 20000 or ca < 0 or ca > 20000 or fa < 0 or fa > 20000 then
          raise exception 'invalid_confirmation';
        end if;
        built := built || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
          'user_id', pid, 'status', 'free', 'away_size', asz, 'from_pot', false,
          'kcal', k, 'protein', pr, 'carbs', ca, 'fat', fa)));
      elsif estado = 'otra_cosa' then
        if k is null or pr is null or ca is null or fa is null
          or k < 0 or k > 20000 or pr < 0 or pr > 20000 or ca < 0 or ca > 20000 or fa < 0 or fa > 20000
          or jsonb_typeof(p->'detail') is distinct from 'object' then
          raise exception 'invalid_confirmation';
        end if;
        built := built || jsonb_build_array(jsonb_build_object(
          'user_id', pid, 'status', 'other', 'from_pot', false,
          'kcal', k, 'protein', pr, 'carbs', ca, 'fat', fa, 'detail', p->'detail'));
      elsif estado in ('fuera', 'libre') then
        if txt is null or char_length(txt) > 500
          or jsonb_typeof(p->'kcal') is distinct from 'number'
          or jsonb_typeof(p->'protein') is distinct from 'number'
          or jsonb_typeof(p->'carbs') is distinct from 'number'
          or jsonb_typeof(p->'fat') is distinct from 'number'
          or k <= 0 or k > 5000 or pr < 0 or pr > 400 or ca < 0 or ca > 700 or fa < 0 or fa > 400 then
          raise exception 'invalid_confirmation';
        end if;
        built := built || jsonb_build_array(jsonb_build_object(
          'user_id', pid, 'status', case when estado = 'libre' then 'free' else 'away' end,
          'away_size', 'normal', 'from_pot', false,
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
          'user_id', pid,
          'status', case when (p->'adjusted') = 'true'::jsonb then 'adjusted' else 'eaten' end,
          'from_pot', coalesce((p->>'from_pot')::boolean, false),
          'kcal', k, 'protein', pr, 'carbs', ca, 'fat', fa,
          'detail', case when jsonb_typeof(p->'detail') = 'object' then p->'detail' end)));
      end if;
      audit_people := audit_people || jsonb_build_array(
        who || case when estado = 'comida' and (p->'adjusted') = 'true'::jsonb then ':ajustada' else '' end);
    end loop;
  exception
    when raise_exception then raise;
    when others then raise exception 'invalid_confirmation';
  end;

  return jsonb_build_object('built', built, 'audit_people', audit_people);
end;
$$;

-- Deshacer lo de una o las dos personas, todo o nada, con la RPC de la app (devuelve el stock y evita que la comida
-- se vuelva a apuntar sola). confirmation_changed si lo salido ya se tocó a mano; not_found si no estaba confirmada.
create function public.mcp_undo_meal(
  person uuid, hid uuid, on_date date, which_meal public.meal_type, people jsonb
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  who text;
  other uuid;
  others int;
  seen text[] := '{}';
begin
  perform private.mcp_as(person, hid);
  if on_date is null or which_meal is null
    or jsonb_typeof(people) is distinct from 'array' or jsonb_array_length(people) not between 1 and 2 then
    raise exception 'invalid_confirmation';
  end if;
  if on_date > (now() at time zone 'Europe/Madrid')::date then
    raise exception 'future';
  end if;
  for who in select * from jsonb_array_elements_text(people) loop
    if who not in ('yo', 'otra') or who = any(seen) then
      raise exception 'invalid_confirmation';
    end if;
    seen := seen || who;
    if who = 'yo' then
      perform public.undo_meal_confirmation(hid, on_date, which_meal, person);
    else
      select count(*), min(m.user_id::text)::uuid into others, other
      from public.household_members m
      where m.household_id = hid and m.user_id <> person;
      if others <> 1 then
        raise exception 'no_other_person';
      end if;
      perform public.undo_meal_confirmation(hid, on_date, which_meal, other);
    end if;
  end loop;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'deshacer_confirmacion', jsonb_build_object('date', on_date, 'meal', which_meal, 'people', people));
end;
$$;

revoke execute on function public.mcp_undo_meal(uuid, uuid, date, public.meal_type, jsonb) from public, anon, authenticated;
grant execute on function public.mcp_undo_meal(uuid, uuid, date, public.meal_type, jsonb) to service_role;
