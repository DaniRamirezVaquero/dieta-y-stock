-- Fase 26 A6: confirmar una comida del plan por el MCP. Dani le dice al agente «confírmame la cena», «sáltame la
-- merienda» o «el almuerzo lo he comido fuera, una pizza» y el agente lo registra igual que Dani en la app, con
-- propuesta previa y confirmación en la conversación. Por defecto solo el dueño del token; la otra persona solo si
-- Dani lo dice expresamente. Sin deshacer por MCP: si ya está confirmada no se pisa, se corrige desde la app.
--
-- mcp_confirm_meal: lo único que el MCP puede llamar para confirmar. Solo service_role, actúa como la persona del
-- token (private.mcp_as) y reutiliza private.confirm_meal_core (el núcleo de confirm_meal) en la misma transacción,
-- así que stock, olla/tanda, faltas y «ya confirmada» siguen las mismas reglas que la app. Las cantidades de «comida»
-- (people/lines/cooked) las calcula la función MCP con el mismo código de src/lib que la pantalla de confirmar; aquí
-- se resuelve quién es quién y se valida el estado, para que el cliente no pueda apuntar a otra persona que no sea
-- «yo» o la otra de la casa.
--
-- people = [{quien: 'yo' | 'otra', kcal, protein, carbs, fat, from_pot, detail, texto}]:
-- · estado 'comida': status eaten con los macros del plan (pueden venir nulos sin objetivo), from_pot y detail tal
--   cual los arma la función; lines/cooked descuentan stock como en la app.
-- · estado 'saltada': status skipped con macros a cero; sin lines ni cooked.
-- · estado 'fuera': status away, away_size normal, estimate_text = texto y estimate_source = 'agente' (los macros los
--   estima el agente, sin Gemini; límites de estimación de la app: kcal (0, 5000], proteína [0, 400],
--   hidratos [0, 700], grasa [0, 400]); sin lines ni cooked, no descuenta stock.
-- Fecha: hoy o hasta 7 días atrás (Madrid), el plazo de confirmación de la app; futura: future, más atrás: too_old.
-- Errores: not_member, future, too_old, invalid_confirmation, no_other_person, already_confirmed (del núcleo).
-- Auditoría sin texto libre: fecha, comida, estado y quiénes.

create function public.mcp_confirm_meal(
  person uuid, hid uuid, on_date date, which_meal public.meal_type, estado text,
  people jsonb, lines jsonb default '[]', cooked jsonb default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Madrid')::date;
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
  gaps jsonb;
begin
  perform private.mcp_as(person, hid);
  if on_date is null or which_meal is null or estado is null or estado not in ('comida', 'saltada', 'fuera')
    or jsonb_typeof(people) is distinct from 'array' or jsonb_array_length(people) not between 1 and 2
    or jsonb_typeof(coalesce(lines, '[]')) is distinct from 'array' then
    raise exception 'invalid_confirmation';
  end if;
  if on_date > today then
    raise exception 'future';
  end if;
  -- El plazo de la app: 7 días hacia atrás (CONFIRM_MAX_DAYS_BACK en src/lib/pendingMeals.ts).
  if on_date < today - 7 then
    raise exception 'too_old';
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

  gaps := private.confirm_meal_core(hid, on_date, which_meal, built, coalesce(lines, '[]'), cooked, '[]', person);

  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'confirmar_comida', jsonb_build_object(
    'date', on_date, 'meal', which_meal, 'estado', estado, 'people', audit_people));

  return jsonb_build_object(
    'fecha', on_date, 'comida', which_meal, 'estado', estado,
    'personas', audit_people, 'faltas', gaps);
end;
$$;

revoke execute on function public.mcp_confirm_meal(uuid, uuid, date, public.meal_type, text, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.mcp_confirm_meal(uuid, uuid, date, public.meal_type, text, jsonb, jsonb, jsonb)
  to service_role;
