-- Fase 50: comer fuera, estimado con IA. Cada persona puede escribir qué comió en una comida fuera o libre y recibir
-- kcal y macros (Gemini, la app de Gemini o a mano). Se guardan el texto y el origen con el registro.

alter table public.meal_logs
  add column estimate_text text check (estimate_text is null or char_length(estimate_text) between 1 and 500),
  add column estimate_source text check (estimate_source is null or estimate_source in ('google', 'gemini_app', 'manual', 'sizes'));

-- Solo las comidas fuera o libres tienen estimación.
alter table public.meal_logs add constraint meal_logs_estimate_status
  check ((estimate_source is null and estimate_text is null) or status::text in ('away', 'free'));

-- private.confirm_meal_core: la de 20261215120000_freezer_last.sql; solo cambia que guarda el texto y el origen de la
-- estimación de una comida fuera o libre (fase 50).
create or replace function private.confirm_meal_core(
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
  mode_p public.food_stock_mode; -- 35b C
  pack_id uuid; -- 35b C
  pack_qty numeric; -- 35b C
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
        kcal, protein_g, carbs_g, fat_g, from_pot, detail, estimate_text, estimate_source)
      values (hid, on_date, which_meal, pid, st, asz, k, pr, ca, fa,
        eats and coalesce((p->>'from_pot')::boolean, true),
        case when jsonb_typeof(p->'detail') = 'object' then p->'detail' end,
        nullif(p->>'estimate_text', ''), nullif(p->>'estimate_source', ''));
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

  -- «Se acabó» de lo «a ojo»: presencia pasa a «no hay» y se guarda cómo estaba, en el registro de quien come
  -- primero, para que deshacer o editar lo devuelva a «hay». 35b C: un alimento por envase vacía un envase (el
  -- abierto más antiguo; si no hay abierto, el más antiguo con cantidad) con un 'consume' manual y guarda
  -- {food_id, item_id, quantity} para devolverlo. Un alimento pesado se ignora (sale por «Sale del stock»).
  for fid_p in select distinct x::uuid from jsonb_array_elements_text(finished) as t(x) loop
    select f.stock_mode into mode_p from public.foods f where f.id = fid_p and f.household_id = hid;
    if not found then
      raise exception 'invalid_presence';
    end if;
    if mode_p = 'by_pack' then -- 35b C
      select l.id, l.quantity into pack_id, pack_qty
      from public.stock_levels l
      where l.household_id = hid and l.food_id = fid_p and l.quantity > 0
      order by (l.location = 'freezer'), (l.opened_on is null), l.opened_on, l.created_at
      limit 1;
      continue when pack_id is null;
      perform private.locked_stock_item(hid, pack_id);
      pack_qty := private.stock_quantity(hid, pack_id);
      continue when pack_qty <= 0;
      insert into public.stock_movements (household_id, item_id, kind, delta, user_id)
      values (hid, pack_id, 'consume', -pack_qty, actor);
      fin := fin || jsonb_build_array(jsonb_build_object('food_id', fid_p, 'item_id', pack_id, 'quantity', pack_qty));
      pack_id := null;
      continue;
    end if;
    continue when mode_p <> 'presence'; -- 35b C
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


-- Contador de llamadas a Gemini de la estimación (patrón de gemini_calls): solo lo toca la Edge Function.
create table public.meal_estimate_calls (
  id bigint generated always as identity primary key,
  household_id uuid not null references public.households on delete cascade,
  model text not null check (char_length(model) between 1 and 60),
  called_at timestamptz not null default now(),
  outcome text check (outcome in ('ok', 'next'))
);
create index meal_estimate_calls_idx on public.meal_estimate_calls (household_id, model, called_at);
alter table public.meal_estimate_calls enable row level security;
revoke all on public.meal_estimate_calls from anon, authenticated;
grant all on public.meal_estimate_calls to service_role;
grant usage, select on sequence public.meal_estimate_calls_id_seq to service_role;

-- Apunta una llamada si la casa no ha gastado ya p_daily de ese modelo hoy (el día de Google: America/Los_Angeles).
create function public.claim_meal_estimate(p_household uuid, p_model text, p_daily int)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz := clock_timestamp();
  v_day_start timestamptz := (date_trunc('day', clock_timestamp() at time zone 'America/Los_Angeles')) at time zone 'America/Los_Angeles';
  v_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext('meal_estimate:' || p_household::text || ':' || p_model));
  delete from public.meal_estimate_calls where called_at < v_now - interval '30 days';
  if (select count(*) from public.meal_estimate_calls
      where household_id = p_household and model = p_model and called_at >= v_day_start) >= p_daily then
    return jsonb_build_object('ok', false, 'reason', 'daily');
  end if;
  insert into public.meal_estimate_calls (household_id, model, called_at)
  values (p_household, p_model, v_now) returning id into v_id;
  return jsonb_build_object('ok', true, 'call_id', v_id);
end;
$$;

create function public.finish_meal_estimate(p_call bigint, p_outcome text)
returns void
language sql security definer set search_path = '' as $$
  update public.meal_estimate_calls set outcome = p_outcome where id = p_call;
$$;

revoke execute on function public.claim_meal_estimate(uuid, text, int) from public, anon, authenticated;
grant execute on function public.claim_meal_estimate(uuid, text, int) to service_role;
revoke execute on function public.finish_meal_estimate(bigint, text) from public, anon, authenticated;
grant execute on function public.finish_meal_estimate(bigint, text) to service_role;
