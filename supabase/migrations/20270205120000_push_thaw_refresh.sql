-- Issue 360: el aviso fijado de descongelar se vuelve a mandar, sin sonar, cuando cambia lo que queda por sacar
-- (se saca una parte, cambia el plan, algo vuelve al congelador). Aditivo: la Edge Function anterior lo manda igual,
-- solo que sonando.

-- Lo que enseña hoy el aviso, para saber si ha cambiado. null = avisos anteriores a esta migración.
alter table public.notification_log add column content jsonb;

-- La consulta del aviso de descongelar, sacada de private.claim_core para calcularla también al revisar el fijado.
create function private.thaw_items(hid uuid, uid uuid, target date, local_today date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(t.item order by t.meal_order, t.name), '[]'::jsonb)
  from (
    select f.name, need.meal_order,
      jsonb_build_object('type', 'food', 'name', f.name, 'quantity', s.frz, 'meal', need.meal_order::text,
        'grams', least(need.grams, need.grams + need.earlier - s.oth),
        'pack_grams', (pk.pack->>'grams')::numeric, -- 35b
        'pack_name', pk.pack->>'name', -- 35b
        'cuts', cuts.list, -- 34A
        'packs', packs.list, -- 83
        'thaw_yield', private.frozen_yield(hid, need.fid, least(need.grams, need.grams + need.earlier - s.oth), coalesce(f.thaw_yield, -- 83: la misma regla que thawYieldOf (src/lib/thawYield.ts)
          case when mp.display_name ~* 'congelad' and mp.drained_weight > 0
            and mp.drained_weight < mp.unit_size then mp.drained_weight / mp.unit_size end))) as item
    from (
      select fid,
        min(n2.meal) filter (where n2.need_date = target and uid = any (n2.diner_ids)) as meal_order,
        nullif(sum(coalesce((n2.food_grams->>fid::text)::numeric, 0)) filter (where n2.need_date = target), 0) as grams,
        coalesce(sum((n2.food_grams->>fid::text)::numeric) filter (where n2.need_date < target), 0) as earlier
      from public.meal_needs n2
      cross join lateral unnest(n2.food_ids) as fid
      where n2.household_id = hid
        and (n2.need_date = target
          or (n2.need_date = local_today and local_today < target and private.meal_pending(n2)))
      group by fid
    ) need
    join public.foods f on f.household_id = hid and f.id = need.fid
    cross join lateral (
      select coalesce(sum(l.quantity) filter (where l.location = 'freezer'), 0) as frz,
        coalesce(sum(l.quantity) filter (where l.location <> 'freezer'), 0) as oth
      from public.stock_levels l where l.household_id = hid and l.food_id = need.fid
    ) s
    cross join lateral (select private.food_pack(hid, need.fid) as pack) pk -- 35b
    -- 34A. El corte («en filetes») es del plato y el alimento: una entrada por corte y comida de ese día.
    cross join lateral (
      select coalesce(jsonb_agg(jsonb_build_object('prep', c.prep, 'grams', nullif(c.grams, 0), 'meal', c.meal::text)
        order by c.meal, c.prep), '[]'::jsonb) as list
      from (
        select di.prep, m.meal, sum(coalesce((m.food_grams->>need.fid::text)::numeric, 0)) as grams
        from public.meal_needs m
        join public.dish_ingredients di on di.household_id = m.household_id and di.food_id = need.fid
          and di.dish_id = any (m.dish_ids) and di.prep is not null
        where m.household_id = hid and m.need_date = target
        group by di.prep, m.meal
      ) c
    ) cuts -- 34A
    -- 83. Paquetes numerados del congelador etiquetados para ese día (fase 54), por número.
    cross join lateral (
      select coalesce(jsonb_agg(jsonb_build_object('no', l.pack_no, 'grams', l.quantity,
          'meal', l.pack_meal::text, 'cut', l.pack_cut) order by l.pack_no), '[]'::jsonb) as list
      from public.stock_levels l
      where l.household_id = hid and l.food_id = need.fid and l.location = 'freezer'
        and l.pack_no is not null and l.pack_meal_date = target
    ) packs -- 83
    left join public.mercadona_products mp on mp.id = f.mercadona_product_id -- 83
    where need.meal_order is not null and s.frz > 0
      and not private.covered_outside_freezer(s.oth, need.grams + need.earlier, 0.5)
      and f.thaw_needed -- 35b
      and f.stock_mode <> 'presence' -- 39
    union all
    select d.name, need.meal_order,
      jsonb_build_object('type', 'dish', 'name', d.name, 'quantity', s.frz, 'meal', need.meal_order::text)
    from (
      select did,
        min(n2.meal) filter (where n2.need_date = target and uid = any (n2.diner_ids)) as meal_order,
        nullif(sum(cardinality(n2.diner_ids)) filter (where n2.need_date = target), 0) as servings,
        coalesce(sum(cardinality(n2.diner_ids)) filter (where n2.need_date < target), 0) as earlier
      from public.meal_needs n2
      cross join lateral unnest(n2.dish_ids) as did
      where n2.household_id = hid
        and (n2.need_date = target
          or (n2.need_date = local_today and local_today < target and private.meal_pending(n2)))
      group by did
    ) need
    join public.dishes d on d.household_id = hid and d.id = need.did
    cross join lateral (
      select coalesce(sum(l.quantity) filter (where l.location = 'freezer'), 0) as frz,
        coalesce(sum(l.quantity) filter (where l.location <> 'freezer'), 0) as oth
      from public.stock_levels l where l.household_id = hid and l.dish_id = need.did
    ) s
    where need.meal_order is not null and s.frz > 0
      and not private.covered_outside_freezer(s.oth, need.servings + need.earlier, 0)
  ) t;
$$;
revoke execute on function private.thaw_items(uuid, uuid, date, date) from public, anon, authenticated;

-- claim_core pasa a usarla (se recorta su consulta sin copiar la función entera; si no está, la migración falla).
do $migration$
declare
  definition text := pg_get_functiondef('private.claim_core(timestamptz)'::regprocedure);
  head constant text := 'select coalesce(jsonb_agg(t.item order by t.meal_order, t.name)';
  tail constant text := ') t;';
  first_at int;
  length_to_tail int;
begin
  first_at := strpos(definition, head);
  if first_at = 0 then
    raise exception 'no se encuentra la consulta de descongelar en claim_core';
  end if;
  length_to_tail := strpos(substr(definition, first_at), tail);
  if length_to_tail = 0 then
    raise exception 'no se encuentra el final de la consulta de descongelar';
  end if;
  execute overlay(definition placing 'items := private.thaw_items(p.household_id, p.user_id, target, local_today);'
    from first_at for length_to_tail - 1 + length(tail));
end;
$migration$;

-- Lo que se ve del aviso: los gramos que hay en el congelador de un alimento no salen en el texto.
create function private.thaw_shown(items jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(case when t.item->>'type' = 'food' then t.item - 'quantity' else t.item end order by t.n), '[]'::jsonb)
  from jsonb_array_elements(items) with ordinality t(item, n);
$$;
revoke execute on function private.thaw_shown(jsonb) from public, anon, authenticated;

-- El reclamo de 20270115120000_push_progress_review.sql pasa a private.claim_progress y el público le añade la
-- puesta al día del fijado.
alter function public.claim_due_notifications(timestamptz) set schema private;
alter function private.claim_due_notifications(timestamptz) rename to claim_progress;
revoke execute on function private.claim_progress(timestamptz) from public, anon, authenticated, service_role;

create function public.claim_due_notifications(at_time timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  result jsonb;
  entry public.notification_log;
  p record;
  items jsonb;
  shown jsonb;
  expires timestamptz;
  targets jsonb;
begin
  result := private.claim_progress(at_time);

  update public.notification_log l set content = private.thaw_shown(e.value->'items')
  from jsonb_array_elements(result) e
  where e.value->>'kind' = 'thaw' and l.id = (e.value->>'log_id')::bigint;

  for entry in
    select * from public.notification_log l
    where l.kind = 'thaw' and l.sent > 0 and l.meal_date >= (at_time at time zone 'Europe/Madrid')::date - 1
  loop
    select coalesce(s.thaw_enabled, true) as enabled, coalesce(s.time_zone, 'Europe/Madrid') as tz into p
    from (select 1) one
    left join public.notification_settings s on s.household_id = entry.household_id and s.user_id = entry.user_id;
    continue when not p.enabled or entry.meal_date < (at_time at time zone p.tz)::date;

    items := private.thaw_items(entry.household_id, entry.user_id, entry.meal_date, (at_time at time zone p.tz)::date);
    shown := private.thaw_shown(items);
    continue when entry.content = shown;
    update public.notification_log l set content = shown where l.id = entry.id;
    -- Sin referencia previa no se sabe qué se enseñó. Sin nada que sacar, ya lo retira thaw_clear.
    continue when entry.content is null or jsonb_array_length(items) = 0;

    expires := (
      select max((entry.meal_date + private.person_meal_time(entry.household_id, entry.user_id, entry.meal_date,
        (i->>'meal')::public.meal_type)) at time zone p.tz)
      from jsonb_array_elements(items) i
    );
    continue when expires <= at_time;
    targets := private.push_targets(entry.household_id, entry.user_id);
    continue when jsonb_array_length(targets) = 0;

    update public.notification_log l set cleared_at = null where l.id = entry.id;
    result := result || jsonb_build_array(jsonb_build_object(
      'log_id', entry.id, 'user_id', entry.user_id, 'household_id', entry.household_id, 'kind', 'thaw',
      'silent', true, 'meal_date', entry.meal_date, 'meal', null, 'today', (at_time at time zone p.tz)::date,
      'items', items, 'expires_at', expires, 'subscriptions', targets));
  end loop;

  return result;
end;
$$;
revoke execute on function public.claim_due_notifications(timestamptz) from public, anon, authenticated;
grant execute on function public.claim_due_notifications(timestamptz) to service_role;
