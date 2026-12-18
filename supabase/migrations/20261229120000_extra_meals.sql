-- Fase 48 (bloque 1, datos): comida puntual desde «Hoy». Un hueco nuevo, con su hora, que no sustituye a ninguna comida
-- del plan: cuenta en macros y, si lleva alimentos de casa, sale del stock. `meal_type` es un enum fijo de 5 y
-- `meal_confirmations` se identifica por (casa, fecha, comida), así que no sirve para varias puntuales: tienen registro propio.
--
-- Compatible hacia atrás: tablas y columna nuevas (nula) y RPC nuevas. Lo único que se reemplaza es
-- `private.consume_food` (gana un 8.º argumento con valor por defecto, así que las llamadas de 7 argumentos siguen
-- valiendo) y la comprobación `stock_movements_meal_link`, que ahora admite también fecha sin comida cuando la salida es
-- de una puntual. Las RPC de consumo existentes (confirm_meal, undo_meal_confirmation…) no cambian.
--
-- Escritura: solo por las RPC de abajo (security definer, cualquier miembro). Las tablas solo tienen `select` para
-- authenticated, como meal_logs: con escritura directa se podría marcar a alguien como confirmado sin que salga stock.

-- ---------------------------------------------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------------------------------------------

create table public.extra_meals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  plan_date date not null,
  -- Hora local (la de la casa) a la que se coloca entre las comidas fijas.
  meal_time time not null,
  name text check (name is null or char_length(name) between 1 and 80),
  -- Fuera de casa: solo admite estimación y no gasta stock.
  away boolean not null default false,
  -- Sin FK a auth.users, como stock_movements.user_id: quien se va de la casa no rompe el historial.
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint extra_meals_household_id_key unique (household_id, id)
);
create index extra_meals_date_idx on public.extra_meals (household_id, plan_date);

-- Una fila por persona. Sin FK directa a households (como meal_logs): con ella PostgREST vería la tabla como puente
-- entre households y household_members y `households(name)` pasaría a ser ambiguo (PGRST201). La casa queda garantizada
-- por las FK compuestas y el borrado de la casa llega en cascada.
create table public.extra_meal_people (
  household_id uuid not null,
  extra_meal_id uuid not null,
  user_id uuid not null,
  source text not null check (source in ('foods', 'estimate')),
  -- Macros guardados (los de alimentos los calcula el cliente); null = no calculables.
  kcal numeric(7,1),
  protein_g numeric(6,1),
  carbs_g numeric(6,1),
  fat_g numeric(6,1),
  estimate_text text check (estimate_text is null or char_length(estimate_text) between 1 and 500),
  estimate_source text check (estimate_source is null or estimate_source in ('google', 'gemini_app', 'manual', 'sizes')),
  -- Lo que no había en casa al confirmar: [{food_id, quantity, user_id}] (como meal_confirmations.missing).
  missing jsonb not null default '[]' check (jsonb_typeof(missing) = 'array'),
  -- null = pendiente.
  confirmed_at timestamptz,
  primary key (household_id, extra_meal_id, user_id),
  constraint extra_meal_people_extra_fkey foreign key (household_id, extra_meal_id)
    references public.extra_meals (household_id, id) on delete cascade,
  constraint extra_meal_people_member_fkey foreign key (household_id, user_id)
    references public.household_members (household_id, user_id) on delete cascade,
  constraint extra_meal_people_macros_range check (
    (kcal is null or kcal between 0 and 20000) and (protein_g is null or protein_g between 0 and 20000)
    and (carbs_g is null or carbs_g between 0 and 20000) and (fat_g is null or fat_g between 0 and 20000)
  ),
  constraint extra_meal_people_macros_together check (
    (kcal is null) = (protein_g is null) and (kcal is null) = (carbs_g is null) and (kcal is null) = (fat_g is null)
  ),
  -- Lo escrito solo existe con una estimación, y una estimación siempre dice de dónde sale. Que `away` implique
  -- `source = 'estimate'` lo valida save_extra_meal (lee extra_meals.away).
  constraint extra_meal_people_estimate_only check (
    (source = 'estimate' and estimate_source is not null)
    or (source = 'foods' and estimate_text is null and estimate_source is null)
  )
);
create index extra_meal_people_member_idx on public.extra_meal_people (household_id, user_id);

-- Líneas de alimentos de casa por persona. A diferencia de extra_meal_people, esta SÍ lleva FK directa a households
-- (no la hace puente entre households y household_members, así que PostgREST no se confunde): al borrar la casa, la
-- cascada tiene que vaciar las líneas al mismo nivel que `foods`; si solo cayeran en cadena (casa → puntual → persona →
-- línea), el NO ACTION de `extra_meal_items_food_fkey` se comprobaría antes de que llegaran a borrarse y la casa no
-- se podría borrar.
create table public.extra_meal_items (
  household_id uuid not null references public.households (id) on delete cascade,
  extra_meal_id uuid not null,
  user_id uuid not null,
  food_id uuid not null,
  grams numeric(8,2) not null check (grams > 0 and grams <= 20000),
  primary key (household_id, extra_meal_id, user_id, food_id),
  constraint extra_meal_items_person_fkey foreign key (household_id, extra_meal_id, user_id)
    references public.extra_meal_people (household_id, extra_meal_id, user_id) on delete cascade,
  -- Acción por defecto NO ACTION: un alimento usado en una puntual no se puede borrar.
  constraint extra_meal_items_food_fkey foreign key (household_id, food_id)
    references public.foods (household_id, id)
);
create index extra_meal_items_food_idx on public.extra_meal_items (household_id, food_id);

alter table public.extra_meals enable row level security;
alter table public.extra_meal_people enable row level security;
alter table public.extra_meal_items enable row level security;

create policy "Miembros ven las comidas puntuales" on public.extra_meals
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros ven las personas de las puntuales" on public.extra_meal_people
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros ven los alimentos de las puntuales" on public.extra_meal_items
  for select to authenticated using ((select private.is_household_member(household_id)));

revoke all on public.extra_meals, public.extra_meal_people, public.extra_meal_items from anon, authenticated;
grant select on public.extra_meals, public.extra_meal_people, public.extra_meal_items to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- stock_movements.extra_meal_id: las salidas de una puntual llevan plan_date = su fecha y meal = null.
-- ---------------------------------------------------------------------------------------------------------------

alter table public.stock_movements
  add column extra_meal_id uuid,
  -- NO ACTION (no RESTRICT): el borrado en cascada de la casa borra a la vez la puntual y sus salidas.
  add constraint stock_movements_extra_fkey foreign key (household_id, extra_meal_id)
    references public.extra_meals (household_id, id);
create index stock_movements_extra_idx on public.stock_movements (household_id, extra_meal_id)
  where extra_meal_id is not null;

-- Antes: (plan_date is null) = (meal is null). Ahora una salida de puntual lleva fecha sin comida.
alter table public.stock_movements drop constraint stock_movements_meal_link;
alter table public.stock_movements add constraint stock_movements_meal_link check (
  (plan_date is null and meal is null and extra_meal_id is null)
  or (plan_date is not null and meal is not null and extra_meal_id is null)
  or (plan_date is not null and meal is null and extra_meal_id is not null)
);

-- ---------------------------------------------------------------------------------------------------------------
-- private.consume_food: la última versión (20261224130000_food_open_unit.sql) con un 8.º argumento `extra` y
-- `extra_meal_id` en sus dos inserts. Lo demás, igual: si cambias el orden de consumo, cambia también
-- src/lib/mealAllocation.ts.
-- ---------------------------------------------------------------------------------------------------------------

drop function private.consume_food(uuid, uuid, numeric, date, public.meal_type, uuid, uuid);

create function private.consume_food(
  hid uuid, food uuid, grams numeric, d date, m public.meal_type, uid uuid, owner uuid,
  extra uuid default null
) returns numeric
language plpgsql set search_path = '' as $$
declare
  r public.stock_items;
  remaining numeric := round(grams, 2);
  taken numeric := 0;
  qty numeric;
  take numeric;
  whole numeric;
  pack numeric;
  target uuid;
begin
  -- 49 B: lo que se abre es la unidad suelta (una lata del pack de 6) si el alimento la tiene; si no, el envase de compra.
  select coalesce(ou.grams, fu.grams) into pack
  from public.foods f
  left join public.food_units fu on fu.id = f.purchase_unit_id and fu.food_id = f.id
  left join public.food_units ou on ou.id = f.open_unit_id and ou.food_id = f.id
  where f.id = food and f.household_id = hid;

  for r in
    select s.* from public.stock_items s
    where s.household_id = hid and s.food_id = food
    order by (s.location = 'freezer'), (s.opened_on is null), s.opened_on,
      case s.location when 'fridge' then 0 when 'pantry' then 1 else 2 end, s.created_at, s.id
    for update
  loop
    exit when remaining <= 0.005;
    qty := private.stock_quantity(hid, r.id);
    continue when qty <= 0;
    take := round(least(qty, remaining), 2);
    -- De un cerrado casi entero se saca todo: no queda un envase de 0,4 g.
    if r.opened_on is null and qty - take <= 0.5 then
      take := qty;
    end if;
    target := r.id;

    if r.opened_on is null and take < qty - 0.5 then
      if pack is not null and take >= pack - 0.5 then
        whole := floor((take + 0.5) / pack) * pack;
        insert into public.stock_movements (household_id, item_id, kind, delta, user_id, plan_date, meal, for_user, extra_meal_id)
        values (hid, r.id, 'consume', -whole, uid, d, m, owner, extra);
        take := round(take - whole, 2);
        remaining := round(remaining - whole, 2);
        taken := taken + whole;
      end if;
      if take <= 0.5 then
        -- Resto despreciable (o nada): no se abre un envase por medio gramo.
        remaining := round(remaining - take, 2);
        taken := taken + take;
        continue;
      end if;
      target := private.open_stock_item(hid, r);
    end if;

    insert into public.stock_movements (household_id, item_id, kind, delta, user_id, plan_date, meal, for_user, extra_meal_id)
    values (hid, target, 'consume', -take, uid, d, m, owner, extra);
    remaining := round(remaining - take, 2);
    taken := taken + take;
  end loop;
  return taken;
end;
$$;
revoke execute on function private.consume_food(uuid, uuid, numeric, date, public.meal_type, uuid, uuid, uuid)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- save_extra_meal: crea (extra_id null) o edita una puntual PENDIENTE (una confirmada se deshace antes).
--
-- people = [{
--   user_id, source: 'foods' | 'estimate',
--   -- source 'foods': items (1–50, sin alimento repetido) y, si el cliente los ha calculado, los macros de la persona
--   items: [{food_id, grams}], kcal, protein_g, carbs_g, fat_g,
--   -- source 'estimate': sin items y con los macros dentro de estimate
--   estimate: {text, source: 'google' | 'gemini_app' | 'manual' | 'sizes', kcal, protein_g, carbs_g, fat_g}
-- }]
-- Los cuatro macros van juntos o ninguno (null = no calculables), entre 0 y 20 000; gramos entre 0 (exclusivo) y 20 000.
-- Errores: not_member, not_found (puntual o alimento), already_confirmed (alguien ya confirmó), invalid_extra.
-- ---------------------------------------------------------------------------------------------------------------

create function public.save_extra_meal(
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
        if esrc is null or esrc not in ('google', 'gemini_app', 'manual', 'sizes')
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
-- confirm_extra_meal: confirma a una persona (o a todas las pendientes si person es null). Cada línea de alimentos sale
-- por private.consume_food (mismo orden de consumo que confirm_meal) con extra_meal_id; lo que no había en casa se
-- apunta en extra_meal_people.missing y se devuelve ([{food_id, quantity, user_id}], como confirm_meal). Fija
-- confirmed_at; los macros ya están guardados (los validó save_extra_meal). Solo a mano: nada de esto lo toca el cron.
-- Errores: not_member, not_found, future (fecha posterior a hoy en Europe/Madrid), already_confirmed. Fecha pasada:
-- sin límite de días.
-- ---------------------------------------------------------------------------------------------------------------

create function public.confirm_extra_meal(hid uuid, extra_id uuid, person uuid default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  e public.extra_meals;
  r public.extra_meal_people;
  i public.extra_meal_items;
  today date := (now() at time zone 'Europe/Madrid')::date;
  actor uuid := (select auth.uid());
  gaps jsonb := '[]';
  mine jsonb;
  got numeric;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  select * into e from public.extra_meals x where x.household_id = hid and x.id = extra_id for update;
  if not found then
    raise exception 'not_found';
  end if;
  if e.plan_date > today then
    raise exception 'future';
  end if;
  if person is not null and not exists (
    select 1 from public.extra_meal_people x where x.household_id = hid and x.extra_meal_id = e.id and x.user_id = person
  ) then
    raise exception 'not_found';
  end if;
  if not exists (
    select 1 from public.extra_meal_people x
    where x.household_id = hid and x.extra_meal_id = e.id and x.confirmed_at is null
      and (person is null or x.user_id = person)
  ) then
    raise exception 'already_confirmed';
  end if;

  for r in
    select * from public.extra_meal_people x
    where x.household_id = hid and x.extra_meal_id = e.id and x.confirmed_at is null
      and (person is null or x.user_id = person)
    order by x.user_id
  loop
    mine := '[]';
    if r.source = 'foods' then
      for i in
        select * from public.extra_meal_items y
        where y.household_id = hid and y.extra_meal_id = e.id and y.user_id = r.user_id
        order by y.food_id
      loop
        got := private.consume_food(hid, i.food_id, i.grams, e.plan_date, null::public.meal_type, actor, r.user_id, e.id);
        if got < i.grams - 0.005 then
          mine := mine || jsonb_build_array(jsonb_build_object(
            'food_id', i.food_id, 'quantity', round(i.grams - got, 2), 'user_id', r.user_id));
        end if;
      end loop;
    end if;
    update public.extra_meal_people x set confirmed_at = now(), missing = mine
    where x.household_id = hid and x.extra_meal_id = e.id and x.user_id = r.user_id;
    gaps := gaps || mine;
  end loop;

  return gaps;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Deshacer a una persona (sin comprobar miembro: la comprueban los envoltorios públicos): borra sus salidas y devuelve
-- confirmed_at a null. confirmation_changed si lo que habría que devolver ya se ajustó, tiró o gastó a mano después
-- (la misma regla que private.undo_person). Los envases que se abrieron siguen abiertos.
-- ---------------------------------------------------------------------------------------------------------------

create function private.undo_extra_person(hid uuid, extra_id uuid, person uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.extra_meal_people x
    where x.household_id = hid and x.extra_meal_id = extra_id and x.user_id = person and x.confirmed_at is not null
  ) then
    raise exception 'not_found';
  end if;

  if exists (
    with back as (
      select c.item_id, min(c.created_at) as since from public.stock_movements c
      where c.household_id = hid and c.extra_meal_id = extra_id and c.for_user = person and c.kind = 'consume'
      group by c.item_id
    )
    select 1 from back b
    join public.stock_movements m on m.household_id = hid and m.item_id = b.item_id and m.created_at >= b.since
    where m.kind in ('adjust', 'discard') or (m.kind = 'consume' and m.plan_date is null)
  ) then
    raise exception 'confirmation_changed';
  end if;

  delete from public.stock_movements m
  where m.household_id = hid and m.extra_meal_id = extra_id and m.for_user = person;
  update public.extra_meal_people x set confirmed_at = null, missing = '[]'
  where x.household_id = hid and x.extra_meal_id = extra_id and x.user_id = person;
end;
$$;

-- undo_extra_meal(hid, extra_id, person): errores not_member, not_found (puntual o persona no confirmada),
-- confirmation_changed.
create function public.undo_extra_meal(hid uuid, extra_id uuid, person uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  perform 1 from public.extra_meals x where x.household_id = hid and x.id = extra_id for update;
  if not found then
    raise exception 'not_found';
  end if;
  perform private.undo_extra_person(hid, extra_id, person);
end;
$$;

-- delete_extra_meal(hid, extra_id): si alguien está confirmado, lo deshace antes con la misma regla (todo o nada:
-- confirmation_changed aborta el borrado entero); después borra la puntual y, en cascada, sus personas y líneas.
create function public.delete_extra_meal(hid uuid, extra_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  who uuid;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  perform 1 from public.extra_meals x where x.household_id = hid and x.id = extra_id for update;
  if not found then
    raise exception 'not_found';
  end if;
  for who in
    select x.user_id from public.extra_meal_people x
    where x.household_id = hid and x.extra_meal_id = extra_id and x.confirmed_at is not null
  loop
    perform private.undo_extra_person(hid, extra_id, who);
  end loop;
  delete from public.extra_meals x where x.household_id = hid and x.id = extra_id;
end;
$$;

revoke execute on function private.undo_extra_person(uuid, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.save_extra_meal(uuid, uuid, date, time, text, boolean, jsonb) from public, anon;
revoke execute on function public.confirm_extra_meal(uuid, uuid, uuid) from public, anon;
revoke execute on function public.undo_extra_meal(uuid, uuid, uuid) from public, anon;
revoke execute on function public.delete_extra_meal(uuid, uuid) from public, anon;
grant execute on function public.save_extra_meal(uuid, uuid, date, time, text, boolean, jsonb) to authenticated;
grant execute on function public.confirm_extra_meal(uuid, uuid, uuid) to authenticated;
grant execute on function public.undo_extra_meal(uuid, uuid, uuid) to authenticated;
grant execute on function public.delete_extra_meal(uuid, uuid) to authenticated;
