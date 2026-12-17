-- Salirse del plan, fase 2: resolver varios días. «Sin registrar» cierra una comida sin inventar lo comido
-- (macros null). resolve_meals confirma muchas comidas de golpe, solo con estados que no tocan stock
-- (away, skipped, unrecorded), sin el plazo de 7 días de confirm_meal (que gasta stock y lo mantiene).
alter type public.meal_status add value if not exists 'unrecorded';

-- meals: [{date, meal, people: [{user_id, status, away_size?, kcal?, protein?, carbs?, fat?}]}] (1–200).
-- Se salta las comidas ya confirmadas. Devuelve {"resolved": n, "already": m}. Todo o nada.
create function public.resolve_meals(hid uuid, meals jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  m jsonb;
  p jsonb;
  d date;
  ml public.meal_type;
  pid uuid;
  seen uuid[];
  st public.meal_status;
  asz public.away_size;
  done int := 0;
  already int := 0;
  today date;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  today := (now() at time zone 'Europe/Madrid')::date;
  if jsonb_typeof(meals) is distinct from 'array' or jsonb_array_length(meals) not between 1 and 200 then
    raise exception 'invalid_range';
  end if;
  begin
    for m in select * from jsonb_array_elements(meals) loop
      d := (m->>'date')::date;
      ml := (m->>'meal')::public.meal_type;
      if d is null or ml is null or d > today or jsonb_typeof(m->'people') is distinct from 'array'
        or jsonb_array_length(m->'people') not between 1 and 2 then
        raise exception 'invalid_range';
      end if;
      insert into public.meal_confirmations (household_id, plan_date, meal, confirmed_by)
      values (hid, d, ml, uid) on conflict do nothing;
      if not found then
        already := already + 1;
        continue;
      end if;
      seen := '{}';
      for p in select * from jsonb_array_elements(m->'people') loop
        pid := (p->>'user_id')::uuid;
        st := (p->>'status')::public.meal_status;
        asz := nullif(p->>'away_size', '')::public.away_size;
        if pid is null or pid = any(seen) or st is null or st::text not in ('away', 'skipped', 'unrecorded')
          or not exists (select 1 from public.household_members hm where hm.household_id = hid and hm.user_id = pid) then
          raise exception 'invalid_range';
        end if;
        seen := seen || pid;
        insert into public.meal_logs (household_id, plan_date, meal, user_id, status, away_size, kcal, protein_g, carbs_g, fat_g)
        values (hid, d, ml, pid, st, asz,
          round(nullif(p->>'kcal', '')::numeric, 1), round(nullif(p->>'protein', '')::numeric, 1),
          round(nullif(p->>'carbs', '')::numeric, 1), round(nullif(p->>'fat', '')::numeric, 1));
      end loop;
      done := done + 1;
    end loop;
  exception
    when raise_exception then raise;                      -- not_member / invalid_range tal cual
    when others then raise exception 'invalid_range';     -- fecha, enum, CHECK (away_size, macros), FK
  end;
  return jsonb_build_object('resolved', done, 'already', already);
end;
$$;

revoke execute on function public.resolve_meals(uuid, jsonb) from public, anon;
grant execute on function public.resolve_meals(uuid, jsonb) to authenticated;
